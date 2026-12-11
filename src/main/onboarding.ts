// The first-launch window: the avatar's show (what Notchy does), then Accessibility on its own screen, so the volume
// card can take the volume keys and a click elsewhere closes a card. Shown once; `onboarded` in settings.json ends it.
// Both screens can be skipped and closing the window counts as done. Uses the notch's preload, so the page gets the
// same `window.notch` plus the onboarding calls below.
import { app, BrowserWindow, ipcMain, shell, systemPreferences, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { getSettings, setSettings } from './settings-store'
import { logInfo } from './log'
import { PROCS_SCRIPT, runningMusicApps } from '../shared/now-playing'
import { ACCESSIBILITY_PANE, playPlan, SPOTIFY_STATE_SCRIPT, spotifyScript } from '../shared/onboarding-steps'

let win: BrowserWindow | null = null

export const needsOnboarding = (): boolean => getSettings().onboarded !== true

function permissions(): { ax: boolean } {
  return { ax: systemPreferences.isTrustedAccessibilityClient(false) }
}

function osa(args: string[]): Promise<string | null> {
  return new Promise((res) => execFile('osascript', args, { timeout: 4_000 }, (err, out) => res(err ? null : String(out))))
}

/** Spotify in System Events' process list, asked without launching anything. */
async function runningApps(): Promise<string[]> {
  const out = await osa(['-e', PROCS_SCRIPT])
  return out === null ? [] : runningMusicApps(out)
}

/** True while the show's own play is what is playing: only that is paused, and a closed show pauses it too. */
let startedPlay = false

/** Play and pause run one after another on one queue: a pause sent right after play waits for it, so it always sees
 *  startedPlay and stops our play (review round 2). */
let spotifyQueue: Promise<unknown> = Promise.resolve()
function spotify(op: unknown): Promise<boolean> {
  const turn = spotifyQueue.then(() => spotifyNow(op))
  spotifyQueue = turn.catch(() => undefined)
  return turn
}

async function spotifyNow(op: unknown): Promise<boolean> {
  const running = await runningApps()
  if (op === 'running') return running.includes('Spotify')
  if (op === 'play') {
    if (!running.includes('Spotify')) return false
    const state = (await osa(['-e', SPOTIFY_STATE_SCRIPT])) ?? 'playing'
    if (!playPlan(running, state).play) return false
    const script = spotifyScript('play', running)
    startedPlay = script !== null && (await osa(['-e', script])) !== null
    return startedPlay
  }
  if (op === 'pause') {
    if (!startedPlay) return false
    startedPlay = false
    const script = spotifyScript('pause', running)
    return script !== null && (await osa(['-e', script])) !== null
  }
  return false
}

/** Only the onboarding window may call these. */
const fromOnboarding = (e: IpcMainInvokeEvent | IpcMainEvent): boolean => !!win && !win.isDestroyed() && e.sender === win.webContents

function markDone(): void {
  if (getSettings().onboarded === true) return
  setSettings({ onboarded: true })
  logInfo('Onboarding finished')
  finished?.()
}

let finished: (() => void) | null = null
/** Told once when the walk ends (Done, Skip or the window closed): main opens Home on the notch so it shows itself. */
export function onOnboardingDone(fn: () => void): void { finished = fn }

export function wireOnboardingIpc(): void {
  ipcMain.handle('onb:permissions', (e) => (fromOnboarding(e) ? permissions() : null))
  // Shows macOS's own Accessibility prompt; the page polls onb:permissions until it is given.
  ipcMain.handle('onb:ask-ax', (e) => { if (!fromOnboarding(e)) return null; systemPreferences.isTrustedAccessibilityClient(true); return permissions() })
  // Accessibility's own Privacy pane, a fixed link.
  ipcMain.handle('onb:open-settings', (e) => {
    if (!fromOnboarding(e)) return
    void shell.openExternal(ACCESSIBILITY_PANE)
  })
  ipcMain.handle('onb:spotify', (e, op: unknown) => (fromOnboarding(e) ? spotify(op) : false))
  ipcMain.on('onb:finish', (e) => {
    if (!fromOnboarding(e)) return
    markDone()
    if (win && !win.isDestroyed()) win.close()
  })
}

export function openOnboarding(): void {
  if (win && !win.isDestroyed()) { win.focus(); return }
  win = new BrowserWindow({
    width: 760, height: 560, show: false, resizable: false, fullscreenable: false, maximizable: false,
    titleBarStyle: 'hiddenInset', backgroundColor: '#0b0b0e', title: 'Notchy',
    webPreferences: { preload: join(__dirname, '../preload/notch.js'), contextIsolation: true, nodeIntegration: false },
  })
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/onboarding/index.html`)
  else void win.loadFile(join(__dirname, '../renderer/onboarding/index.html'))
  win.once('ready-to-show', () => { win?.show(); app.focus({ steal: true }) })
  // Closed by the user counts as done too; a play the show started is paused.
  win.on('closed', () => { win = null; markDone(); if (startedPlay) void spotify('pause') })
}
