// What Notchy hears from the keyboard and mouse, and nothing more: a click (so a card closes when you click elsewhere)
// and the volume / brightness keys while the volume card replaces Apple's (shared/notchy-hud.ts). It is told THAT a
// click happened, never where, and the code of a media key, never any other key.
//
// The listener is node-global-key-listener with Notchy's own universal key helper (native/key-server, built by
// scripts/build-native.sh): the library's own helper is Intel-only and fails with -86 on an Apple chip without Rosetta.
// The helper needs Accessibility for its event tap; without it it exits, and this module tries again later.
import { GlobalKeyboardListener, type IGlobalKeyEvent } from 'node-global-key-listener'

/** The key helper reports a brightness / volume / mute key as 0x10000 + its key type, with no name. */
const MEDIA_KEY_BASE = 0x10000
/** How long to wait before starting a helper that exited (no Accessibility yet, usually). */
const RESTART_MS = 5_000

let listener: GlobalKeyboardListener | null = null
let keyServerPath: string | undefined
let stopped = true
let restartTimer: ReturnType<typeof setTimeout> | null = null

let shiftDown = false
let optionDown = false
let pointerObserver: (() => void) | null = null
let hudObserver: ((code: number, fine: boolean) => void) | null = null

// The media key types the helper holds back from macOS ("HUD,<types>"; empty = none, Apple's HUD as before).
let hudTypes: readonly number[] = []
const HUD_NONE = 'HUD,\n'
let lastHudLine = HUD_NONE

/** The helper to spawn. Undefined only in tests, where the library falls back to its own. */
export function setKeyServerPath(path: string | undefined): void { keyServerPath = path }

/** Told on every mouse click anywhere. */
export function onPointer(fn: (() => void) | null): void { pointerObserver = fn }

/** Told on each held-back media key: its helper code and whether Shift+Option were down (a quarter step). */
export function onHudKey(fn: ((code: number, fine: boolean) => void) | null): void { hudObserver = fn }

/** Which media key types to hold back from macOS. Only volume, mute and brightness can be named (the helper refuses the rest). */
export function setHudKeys(types: readonly number[]): void {
  hudTypes = [...types]
  syncHud()
}

function helperStdin(): { write(line: string): unknown } | undefined {
  return (listener as unknown as { keyServer?: { proc?: { stdin?: { write(line: string): unknown } } } } | null)?.keyServer?.proc?.stdin
}

function syncHud(): void {
  const stdin = helperStdin()
  if (!stdin) return
  const line = `HUD,${hudTypes.join(',')}\n`
  if (line === lastHudLine) return
  lastHudLine = line
  stdin.write(line)
}

/** Exported for the test: what one event from the helper does. */
export function handleEvent(e: IGlobalKeyEvent): void {
  if (e.name === 'LEFT SHIFT' || e.name === 'RIGHT SHIFT') shiftDown = e.state === 'DOWN'
  if (e.name === 'LEFT ALT' || e.name === 'RIGHT ALT') optionDown = e.state === 'DOWN'
  if (e.state !== 'DOWN') return
  if (!e.name && typeof e.vKey === 'number' && hudTypes.includes(e.vKey - MEDIA_KEY_BASE)) {
    hudObserver?.(e.vKey, shiftDown && optionDown)
    return
  }
  if (e.name && /^MOUSE /.test(e.name)) pointerObserver?.()
}

function scheduleRestart(): void {
  if (stopped || restartTimer) return
  restartTimer = setTimeout(() => { restartTimer = null; start() }, RESTART_MS)
}

/** Start listening. Safe to call again: a running helper is replaced. */
export function startInputWatch(): void {
  stopped = false
  start()
}

function start(): void {
  if (listener) { listener.kill(); listener = null }
  lastHudLine = HUD_NONE
  const mine: GlobalKeyboardListener = new GlobalKeyboardListener({
    mac: {
      serverPath: keyServerPath,
      onError: () => {
        if (listener !== mine) return
        listener = null
        scheduleRestart()
      },
    },
  })
  listener = mine
  // Nothing is ever swallowed here: the helper itself holds back only the HUD keys main named.
  void Promise.resolve(listener.addListener((e) => { handleEvent(e); return false })).catch(() => {
    if (listener !== mine) return
    listener = null
    scheduleRestart()
  })
  syncHud()
}

export function stopInputWatch(): void {
  stopped = true
  if (restartTimer) { clearTimeout(restartTimer); restartTimer = null }
  if (listener) { listener.kill(); listener = null }
}
