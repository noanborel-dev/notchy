// The notch never activates Notchy when clicked (2026-10-19). Owner: "when the actual app window is open and you
// click on the notch it brings you the app window… it's really annoying." On Electron 29 every click on the notch
// made macOS activate Notchy and raise its other windows (Settings, the Dashboard) — measured with a bare Electron
// app, whatever the window options. native/notch-window sets AppKit's "prevents activation" on the notch window; this
// file loads it. Packaged: Contents/Resources/native/notch_window.node (electron-builder.yml extraResources). Dev:
// native/notch-window/build/Release, built by scripts/build-native.sh at `npm run dev`. Missing or refused (another
// OS, a failed build, a macOS that dropped the method): false, and index.ts's hand-back after a notch click covers it.

import { app, type BrowserWindow } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readingFor, type ScreenNotchReading } from '../shared/notch-geometry'

type NotchNative = {
  preventActivation(handle: Buffer): boolean
  frontmostBundleId?(): string | null
  symbolMask?(name: string, px: number): string | null
  airDropSend?(paths: string[], done: (outcome: 'sent' | 'cancelled' | 'failed') => void): 'opened' | 'no-files' | 'unavailable'
  quarantine?(path: string): string | null
  /** Every screen's safe-area top and auxiliary areas (shared/notch-geometry.ts measuredCutout). */
  notchScreens?(): ScreenNotchReading[]
}

function addonPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'native', 'notch_window.node')
    // out/main/index.js → the repo root, however the app was started (electron-vite dev runs ".", the e2e run
    // the built file, so app.getAppPath() differs between them).
    : join(__dirname, '..', '..', 'native', 'notch-window', 'build', 'Release', 'notch_window.node')
}

let loaded: NotchNative | null | undefined
function loadAddon(): NotchNative | null {
  if (loaded !== undefined) return loaded
  try { loaded = loadAddonOnce() } catch { loaded = null }
  return loaded
}
function loadAddonOnce(): NotchNative | null {
  if (process.platform !== 'darwin') return null
  const path = addonPath()
  if (!existsSync(path)) return null
  const mod = { exports: {} as NotchNative }
  process.dlopen(mod, path)
  return typeof mod.exports.preventActivation === 'function' ? mod.exports : null
}

/** Ask macOS never to activate Notchy for a click on this window. True when it took. */
export function preventActivationOnClick(win: BrowserWindow): { ok: boolean; why?: string } {
  try {
    const addon = loadAddon()
    if (!addon) return { ok: false, why: 'no-addon' }
    return addon.preventActivation(win.getNativeWindowHandle()) ? { ok: true } : { ok: false, why: 'refused' }
  } catch (e) {
    return { ok: false, why: String(e).slice(0, 160) }
  }
}

/** The app in front, from NSWorkspace; undefined without the add-on (the caller then asks System Events). */
export function nativeFrontmostBundleId(): string | null | undefined {
  const f = loadAddon()?.frontmostBundleId
  if (typeof f !== 'function') return undefined
  try { return f() } catch { return undefined }
}

/**
 * Notchy AirDrop (2026-11-13): macOS's own AirDrop sheet with these files. Returns 'opened' (the outcome then comes to
 * `done` once: 'sent', 'cancelled', 'failed'), 'no-files', or 'unavailable' (no add-on, AirDrop off, no Wi-Fi).
 */
export function airDropSend(paths: string[], done: (outcome: 'sent' | 'cancelled' | 'failed') => void): 'opened' | 'no-files' | 'unavailable' {
  const f = loadAddon()?.airDropSend
  if (typeof f !== 'function') return 'unavailable'
  try { return f(paths, done) } catch { return 'unavailable' }
}

/** Apple's symbol `name` as a black PNG mask, base64, `px` square (notch_window.mm SymbolMask), or null. */
export function symbolMask(name: string, px: number): string | null {
  const f = loadAddon()?.symbolMask
  if (typeof f !== 'function') return null
  try { return f(name, px) } catch { return null }
}

/** A file's com.apple.quarantine tag ("flags;time;agent;uuid"), or null. */
export function quarantineTag(path: string): string | null {
  const f = loadAddon()?.quarantine
  if (typeof f !== 'function') return null
  try { return f(path) } catch { return null }
}

/**
 * What macOS says about this display's camera housing (2026-11-28): safeAreaInsets.top and the auxiliary areas,
 * matched by CGDirectDisplayID (Electron's `Display.id`). Null without the add-on, with one built before
 * 2026-11-28, on macOS 11, or when the display is not found — the caller's estimate then stands. Read on every call:
 * a display-mode change ("More Space") changes every value, and the read is a loop over NSScreen.screens.
 */
export function notchReadingFor(displayId: number): ScreenNotchReading | null {
  // The e2e harness (scripts/e2e-notch/entry.cjs) draws every flow on the old estimate, so its baselines do not move
  // with the Mac it runs on; NOTCHY_E2E_MEASURE=1 there turns the reading back on. Never in a packaged app: an
  // environment variable must not be able to switch a user's notch back to the guess (Publishing review, round 1).
  if (!app.isPackaged && process.env.NOTCHY_E2E_NOTCH_UNMEASURED === '1') return null
  const f = loadAddon()?.notchScreens
  if (typeof f !== 'function') return null
  try { return readingFor(f(), displayId) } catch { return null }
}
