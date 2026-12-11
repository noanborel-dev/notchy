// Notchy's main process. The notch toolkit (music, AirPods, charging, volume, meetings, timer, AirDrop) drawn in one
// transparent panel over the notch, fed by the native helper (src/main/notchy). The input watch (input-watch.ts) hears
// clicks off the notch and the volume keys. No account, no server, no analytics: the only thing that ever leaves the
// Mac is a song's title and artist to lrclib.net for lyrics, and only while "Online lyrics" is on.
import { app, BrowserWindow, ipcMain, nativeTheme, screen, shell } from 'electron'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { logError, logInfo } from './log'
import { getSettings, setSettings } from './settings-store'
import { applySettingsChange, readAppSettings, type SettingsChange } from '../shared/settings-schema'
import { MADE_BY_URL } from '../shared/made-by'
import { DEV_LOCK_LOST_MESSAGE, DEV_LOCK_WAIT, DEV_TAKEOVER, yieldsToDevBuild } from './single-instance'
import { keyServerPath } from './key-server-path'
import { onPointer, setKeyServerPath, startInputWatch, stopInputWatch } from './input-watch'
import { needsOnboarding, onOnboardingDone, openOnboarding, wireOnboardingIpc } from './onboarding'
import { nativeFrontmostBundleId, notchReadingFor, preventActivationOnClick } from './notch-window'
import { startNotchy, type NotchyBridge } from './notchy'
import { airDropMark, finderSelection } from './notchy/airdrop-mark'
import { measuredCutout } from '../shared/notch-geometry'
import { clampPillTop } from '../shared/notch-pill'
import { NOTCHY_EVENT_CHANNEL, type NotchyEvent } from '../shared/notchy-events'
import { actionIndex } from '../shared/notchy-position'
import { NOTCHY_PREFIX, TODO_MAX, TODO_TEXT_MAX, notchyFeatureOn, readNotchySettings, type HomeData, type NotchyView } from '../shared/notchy-view'
import { readHomeOrder } from '../shared/notchy-home'
import { lyricsLookupAllowed } from '../shared/lyrics-online'
import { createNotchyPainter } from '../shared/notchy-painter'
import { liveKey, NO_LIVE, notchyLiveOf, type NotchyLive } from '../shared/notchy-bubbles'
import { momentOfScreen, notchyMayShow as notchyMomentMayShow } from '../shared/notchy-moment'
import { createNotchyFeed, homeView, musicView, nextLyricsAt, refreshedView, restPill } from '../shared/notchy-moments'
import { detectedMusicApp, parsePlaylists, playAppScript, playlistsScript, playPlaylistScript, rememberedMusicApp } from '../shared/notchy-music-idle'
import { airDropStep, airDropTargetView, dropGoesToAirDrop, tileAction } from '../shared/notchy-airdrop-card'
import { PROCS_SCRIPT, parsePlayerExtras, playerExtrasScript, runningMusicApps } from '../shared/now-playing'

/** The panel's height: room for the tallest card and its shadow under the notch (source app, 2026-11-14: 840). */
const NOTCH_WINDOW_HEIGHT = 840

let notchWindow: BrowserWindow | null = null
let notchyBridge: NotchyBridge | null = null
/** The notch page says the pointer is over something it draws (the island, the band): clicks belong to it. */
let pointerOnNotch = false

const notchySettings = () => readNotchySettings(getSettings().notchy)

function send(channel: string, payload: unknown): void {
  if (notchWindow && !notchWindow.isDestroyed()) notchWindow.webContents.send(channel, payload)
}

// ── The painter: every Notchy paint goes through it (shared/notchy-painter.ts) ──────────────────────────────────────
const painter = createNotchyPainter({
  paint: (state) => { send('notch:state', state); followLyrics(); sendLive() },
  rest: () => { send('notch:state', 'idle'); setTimeout(restMusicPill, 0) },
  settings: () => notchySettings(),
  // Nothing on Notchy's notch is ever a dictation.
  dictating: () => false,
  dnd: () => getSettings().dnd === true,
  momentMayShow: (view, popup) => notchyMomentMayShow(momentOfScreen(view.screen), {
    currentState: 'idle',
    shownState: 'idle',
    dnd: getSettings().dnd === true,
    popUps: popup ? notchySettings().popups : true,
    panelOpen: false,
  }),
  home: () => notchyHome(),
  // Meeting mode turns on Notchy's Do Not Disturb, and off when it ends.
  setDnd: (on) => { if ((getSettings().dnd === true) !== on) setSettings({ dnd: on }) },
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  log: (msg, data) => logInfo(msg, data ?? {}),
})

const feed = createNotchyFeed({
  show: (view, o) => { painter.show(view, o) },
  now: () => Date.now(),
  restGone: () => { const v = painter.shown(); if (v?.screen === 'music' && v.state === 'compact') painter.clear() },
})

// The side bubbles: what is live (a running focus or timer, the song), sent only when it changes.
function notchyLive(): NotchyLive {
  try {
    const c = painter.clocks()
    const st = feed.state()
    const imgs = feed.images()
    const mv = musicView(st, { now: Date.now(), images: imgs })
    const o = st.nowPlaying?.other ?? null
    const other = o ? (o.artwork && imgs.get(o.artwork) ? { art: imgs.get(o.artwork) } : {}) : null
    return notchyLiveOf({ settings: notchySettings(), focus: c.focus, timer: c.timer, music: mv?.screen === 'music' ? mv.data : null, other })
  } catch { return NO_LIVE }
}
let liveSent = ''
function sendLive(): void {
  const l = notchyLive()
  const k = liveKey(l)
  if (k === liveSent) return
  liveSent = k
  send('notch:live', l)
}

const musicNow = (): NotchyView | null => musicView(feed.state(), { now: Date.now(), images: feed.images() })
function repaintOpen(): void {
  const next = refreshedView(painter.shown(), { home: () => notchyHome(), music: musicNow })
  if (next) painter.show(next)
}
function repaintHome(): void { if (painter.shown()?.screen === 'home') painter.show(notchyHome()) }

// ── Home ────────────────────────────────────────────────────────────────────────────────────────────────────────────
let airdropEveryone = false
let playlists: string[] | null = null
let playlistsLoading = false
const spotifyInstalled = (): boolean => ['/Applications/Spotify.app', join(app.getPath('home'), 'Applications/Spotify.app')].some((p) => existsSync(p))

function idleMusic(): NonNullable<HomeData['musicIdle']> {
  const which = detectedMusicApp({ playing: feed.state().nowPlaying?.track?.app, last: notchySettings().lastMusicApp, spotifyInstalled: spotifyInstalled() })
  if (which !== 'music') return { app: which }
  return { app: which, ...(playlistsLoading ? { loading: true as const } : playlists ? { playlists } : {}) }
}

function notchyHome(): NotchyView {
  const clock = (ms: number): string => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const n = notchySettings()
  void readAirdropMode()
  const v = homeView(feed.state(), {
    now: Date.now(), images: feed.images(), clock, timer: painter.timerNow(), focus: painter.focusNow(),
    musicOnly: n.homeShows === 'music', layout: n.homeLayout, widgets: n.homeWidgets, todos: n.todos,
    toggles: { airdrop: airdropEveryone, dark: nativeTheme.shouldUseDarkColors }, musicIdle: idleMusic(),
  })
  const mark = airDropMark()
  return mark && v.screen === 'home' ? { ...v, data: { ...v.data, airdropMark: mark } } : v
}

/** AirDrop's mode as sharingd last said ("Everyone" lights the button). */
function readAirdropMode(): Promise<void> {
  return new Promise((res) => execFile('/usr/bin/defaults', ['read', 'com.apple.sharingd', 'DiscoverableMode'], { timeout: 3_000 }, (_e, out) => {
    const was = airdropEveryone
    airdropEveryone = /^\s*Everyone\s*$/m.test(String(out ?? ''))
    if (was !== airdropEveryone) repaintHome()
    res()
  }))
}
nativeTheme.on('updated', () => repaintHome())

function noteMusicApp(): void {
  const heard = rememberedMusicApp(feed.state().nowPlaying?.track?.app)
  if (!heard) return
  const n = notchySettings()
  if (n.lastMusicApp !== heard) setSettings({ notchy: { ...n, lastMusicApp: heard } })
}

/** After a card closes: the music pill back while a song plays. */
function restMusicPill(): void {
  if (painter.shown()) return
  const v = restPill(feed.state(), { now: Date.now(), images: feed.images() })
  if (v) painter.show(v, { auto: true })
}

// The lyrics view follows the song: one timer to the next line while it is up.
let lyricsTimer: ReturnType<typeof setTimeout> | null = null
let lyricsRefreshing = false
function followLyrics(): void {
  if (lyricsTimer) { clearTimeout(lyricsTimer); lyricsTimer = null }
  const v = painter.shown()
  if (!v || v.screen !== 'music' || v.state !== 'lyrics' || lyricsRefreshing) return
  const schedule = (): void => {
    if (lyricsTimer) clearTimeout(lyricsTimer)
    lyricsTimer = null
    const at = nextLyricsAt(feed.state(), Date.now())
    if (at !== null) lyricsTimer = setTimeout(refresh, at - Date.now())
  }
  const refresh = (): void => {
    const cur = painter.shown()
    if (!cur || cur.screen !== 'music' || cur.state !== 'lyrics') return
    const mv = musicNow()
    if (!mv || mv.screen !== 'music') return
    lyricsRefreshing = true
    painter.show({ ...mv, state: 'lyrics', ...(cur.home ? { home: true as const } : {}) })
    lyricsRefreshing = false
    schedule()
  }
  lyricsTimer = setTimeout(refresh, 0)
}

// ── AirDrop (only AirDrop: macOS's own sharing window, its answers come back as events) ─────────────────────────────
let airdropTargetSince: number | null = null
function airdropEvent(e: Extract<NotchyEvent, { type: 'airdrop' }>): void {
  const step = airDropStep(e, airDropMark())
  if (!step) return
  if (step.kind === 'close') {
    const up = painter.shown()
    if (up?.screen === 'airdrop' && up.state === 'sending') painter.clear()
    return
  }
  airdropTargetSince = null
  if (step.kind === 'hold') painter.show(step.view)
  else painter.show(step.view, { popup: true, holdMs: step.holdMs })
}
function airdropSend(paths: string[]): void {
  notchyBridge?.airdrop(paths)
  if (!getSettings().notchyAirDropUsed) { setSettings({ notchyAirDropUsed: true }); notchyBridge?.settingsChanged() }
}
/** Files dropped while the drop card is up go to AirDrop. */
function takeDropForAirDrop(paths: string[]): boolean {
  if (!paths.length || !dropGoesToAirDrop(painter.shown(), airdropTargetSince, Date.now())) return false
  airdropTargetSince = null
  airdropSend(paths)
  return true
}

// ── What a card's click does on the Mac (the painter answers expand/close/tabs/timer itself) ────────────────────────
painter.onAction((a, view, index, text) => {
  if (a === 'toggle-dark') {
    execFile('osascript', ['-e', 'tell application "System Events" to tell appearance preferences to set dark mode to not dark mode'], { timeout: 4_000 }, (err) => {
      if (err) logError('Notchy: dark mode', { message: String(err.message).slice(0, 120) })
      repaintHome()
    })
    return
  }
  if (a === 'open-airdrop') {
    void (async () => {
      const front = nativeFrontmostBundleId() ?? null
      const finderFront = front === 'com.apple.finder'
      const selection = finderFront ? await finderSelection() : []
      const next = tileAction({ finderFront, selection })
      if ('send' in next) { airdropSend(next.send); return }
      airdropTargetSince = Date.now()
      painter.show(airDropTargetView(airDropMark()))
    })()
    return
  }
  if (a === 'toggle-mute') {
    const muted = !feed.state().volume?.muted
    if (notchyBridge) notchyBridge.command({ cmd: 'setMuted', muted })
    else execFile('osascript', ['-e', `set volume ${muted ? 'with' : 'without'} output muted`], { timeout: 4_000 }, () => undefined)
    return
  }
  if (a === 'music-play') {
    const which = idleMusic().app
    execFile('osascript', ['-e', playAppScript(which)], { timeout: 12_000 }, (err) => { if (err) logError('Notchy: play from Home', { app: which, message: String(err.message).slice(0, 120) }) })
    return
  }
  if (a === 'music-playlists') {
    if (idleMusic().app !== 'music' || playlistsLoading) return
    playlistsLoading = true
    repaintHome()
    execFile('osascript', ['-e', playlistsScript()], { timeout: 12_000 }, (err, out) => {
      playlistsLoading = false
      playlists = err ? [] : parsePlaylists(String(out))
      // How many, never their names.
      logInfo('Notchy: playlists', { count: playlists.length })
      repaintHome()
    })
    return
  }
  if (a === 'music-playlist') {
    const name = index !== undefined ? playlists?.[index] : undefined
    if (!name) return
    execFile('osascript', ['-e', playPlaylistScript(name)], { timeout: 6_000 }, () => undefined)
    return
  }
  if (a === 'home-edit') return
  if (a === 'todo-add' || a === 'todo-toggle' || a === 'todo-remove' || a === 'home-order' || a === 'home-layout') {
    const n = notchySettings()
    if (a === 'todo-add') {
      const words = (text ?? '').replace(/\s+/g, ' ').trim().slice(0, TODO_TEXT_MAX)
      if (!words || n.todos.length >= TODO_MAX) return
      setSettings({ notchy: { ...n, todos: [...n.todos, { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, text: words, done: false }] } })
    } else if (a === 'todo-toggle' && index !== undefined && n.todos[index]) {
      setSettings({ notchy: { ...n, todos: n.todos.map((t, i) => (i === index ? { ...t, done: !t.done } : t)) } })
    } else if (a === 'todo-remove' && index !== undefined && n.todos[index]) {
      setSettings({ notchy: { ...n, todos: n.todos.filter((_t, i) => i !== index) } })
    } else if (a === 'home-order') {
      const order = readHomeOrder(text)
      if (!order) return
      setSettings({ notchy: { ...n, homeWidgets: order } })
    } else if (a === 'home-layout') {
      if (text !== 'all' && text !== 'pages') return
      setSettings({ notchy: { ...n, homeLayout: text } })
    } else return
    repaintHome()
    return
  }
  if (a === 'open-player') {
    const m = view.screen === 'music' ? view.data : view.screen === 'home' ? view.data.music : undefined
    if (!m) return
    execFile('open', ['-b', m.source === 'spotify' ? 'com.spotify.client' : 'com.apple.Music'], { timeout: 4000 }, () => undefined)
    painter.clear()
    return
  }
  if (a === 'calendar-allow') { notchyBridge?.command({ cmd: 'requestCalendar' }); return }
  if (a === 'seek' && typeof index === 'number' && Number.isFinite(index)) {
    feed.seek(index, Date.now())
    repaintOpen()
    notchyBridge?.command({ cmd: 'seek', seconds: index })
    return
  }
  if (a === 'shuffle' || a === 'music-queue') {
    const t = feed.state().nowPlaying?.track
    if (!t) return
    const toggle = a === 'shuffle'
    if (toggle) { feed.setPlayer({ shuffle: !(feed.state().player?.shuffle ?? false) }); repaintOpen() }
    const player = t.app === 'spotify' ? 'Spotify' : 'Music'
    // Only a RUNNING player: the process list first, so nothing is launched.
    execFile('osascript', ['-e', PROCS_SCRIPT], { timeout: 2_000 }, (err, procs) => {
      if (err || !runningMusicApps(String(procs)).includes(player)) return
      execFile('osascript', ['-e', playerExtrasScript(player, toggle)], { timeout: 4_000 }, (e2, out) => {
        if (e2) return
        feed.setPlayer(parsePlayerExtras(player, String(out)))
        repaintOpen()
      })
    })
    return
  }
  if (a === 'play-pause' || a === 'next' || a === 'previous') {
    notchyBridge?.media(a)
    if (a === 'play-pause') { feed.flipPlaying(Date.now()); repaintOpen() }
    return
  }
  if (a === 'join') {
    const url = view.screen === 'meetings' ? view.data.url : view.screen === 'home' ? view.data.meeting?.url : undefined
    if (url && /^https?:\/\//i.test(url)) void shell.openExternal(url)
    return
  }
  logInfo('Notchy action not wired yet', { action: a, screen: view.screen })
})

// ── The native helper ───────────────────────────────────────────────────────────────────────────────────────────────
function startBridge(): void {
  try {
    notchyBridge = startNotchy({
      where: { packaged: app.isPackaged, resourcesPath: process.resourcesPath, mainDir: __dirname },
      send: (channel, e) => {
        if (channel === NOTCHY_EVENT_CHANNEL) {
          try {
            feed.feed(e as NotchyEvent)
            sendLive()
            const kind = (e as NotchyEvent).type
            if (kind === 'nowPlaying') noteMusicApp()
            if (kind === 'nowPlaying' || kind === 'lyrics') repaintOpen()
            if (kind === 'battery' || kind === 'volume' || kind === 'airpods') repaintHome()
            if (kind === 'airdrop') airdropEvent(e as Extract<NotchyEvent, { type: 'airdrop' }>)
          } catch (err) { logError('Notchy: feed', err) }
        }
      },
      hudOn: () => notchyFeatureOn(notchySettings(), 'volume') || (!app.isPackaged && process.env.NOTCHY_HUD === '1'),
      calendarOn: () => notchyFeatureOn(notchySettings(), 'meetings'),
      lyricsOn: () => lyricsLookupAllowed({ lyricsOnline: getSettings().lyricsOnline, musicOn: notchyFeatureOn(notchySettings(), 'music') }),
      airdropReceiveOn: () => getSettings().notchyAirDropUsed === true && notchyFeatureOn(notchySettings(), 'airdrop'),
    })
  } catch (err) {
    logError('Notchy: could not start the helper', err)
  }
}

// ── The notch window ────────────────────────────────────────────────────────────────────────────────────────────────
function notchGeometry(): { notch: { width: number; height: number }; pillTop: number | null } {
  const d = screen.getPrimaryDisplay()
  const reading = notchReadingFor(d.id)
  const cut = reading ? measuredCutout(reading) : null
  if (cut) return { notch: { width: cut.width, height: cut.height }, pillTop: null }
  // No notch on this display: the island floats under the menu bar (shared/notch-pill.ts).
  const menuBar = Math.max(24, d.workArea.y - d.bounds.y)
  return { notch: { width: 185, height: menuBar }, pillTop: clampPillTop(null) + menuBar }
}

function createNotchWindow(): BrowserWindow {
  const { x, y, width } = screen.getPrimaryDisplay().bounds
  const win = new BrowserWindow({
    width, height: NOTCH_WINDOW_HEIGHT, x, y,
    // A non-activating panel: a click on it never takes focus from the app the user is in.
    type: 'panel', frame: false, transparent: true, hasShadow: false, alwaysOnTop: true, skipTaskbar: true,
    resizable: false, fullscreenable: false, focusable: false, acceptFirstMouse: true, movable: false,
    enableLargerThanScreen: true, show: false,
    webPreferences: { preload: join(__dirname, '../preload/notch.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  })
  win.setIgnoreMouseEvents(true, { forward: true })
  win.setBounds({ x, y, width, height: NOTCH_WINDOW_HEIGHT })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  const guard = preventActivationOnClick(win)
  if (!guard.ok) logInfo('Notch: never-activate add-on missing', { why: guard.why ?? null })
  win.webContents.on('did-finish-load', () => {
    send('notch:geometry', notchGeometry())
    send('notch:prefs', { tabsPill: notchySettings().tabsPill })
  })
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/notch/index.html`)
  else void win.loadFile(join(__dirname, '../renderer/notch/index.html'))
  win.once('ready-to-show', () => win.showInactive())
  return win
}

function wireIpc(): void {
  ipcMain.on('notch:action', (_e, a: { action?: unknown; index?: unknown; text?: unknown }) => {
    if (!a || typeof a !== 'object') return
    painter.act(a.action, actionIndex(a.action, a.index), typeof a.text === 'string' && a.text.length <= 400 ? a.text : undefined)
  })
  // The pointer is over something the page draws: it takes clicks there, and lets every other click through.
  ipcMain.on('notch:pointer', (_e, on: unknown) => {
    pointerOnNotch = on === true
    notchWindow?.setIgnoreMouseEvents(!pointerOnNotch, { forward: true })
  })
  // A click on the bare notch opens Home; a second one closes it.
  ipcMain.on('notch:band-click', () => {
    if (painter.shown()?.screen === 'home') painter.clear()
    else painter.show(notchyHome())
  })
  ipcMain.on('notch:keys', (_e, on: unknown) => {
    if (!notchWindow || notchWindow.isDestroyed()) return
    notchWindow.setFocusable(on === true)
    if (on === true) notchWindow.focus()
  })
  ipcMain.on('notch:drop', (_e, paths: unknown) => {
    if (Array.isArray(paths)) takeDropForAirDrop(paths.filter((p): p is string => typeof p === 'string'))
  })
  // Settings in the notch (shared/settings-schema.ts): read, and one click at a time written back.
  ipcMain.handle('settings:get', () => readAppSettings(getSettings()))
  ipcMain.handle('settings:set', (_e, change: unknown) => {
    if (!change || typeof change !== 'object') return readAppSettings(getSettings())
    const c = change as SettingsChange
    const patch = applySettingsChange(getSettings(), c)
    if (Object.keys(patch).length) {
      setSettings(patch)
      notchyBridge?.settingsChanged()
    }
    return readAppSettings(getSettings())
  })
  // The source code's page, from the bottom of Settings: a fixed address, never one the page supplies.
  ipcMain.on('settings:made-by', () => { void shell.openExternal(MADE_BY_URL) })
  // Notchy has no Dock icon or menu bar item: Open at login and Quit live in the notch's Settings.
  ipcMain.handle('app:open-at-login', () => app.getLoginItemSettings().openAtLogin)
  ipcMain.handle('app:set-open-at-login', (_e, on: unknown) => {
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: on === true })
    return app.getLoginItemSettings().openAtLogin
  })
  ipcMain.on('app:quit', () => app.quit())
}

// ── Start ───────────────────────────────────────────────────────────────────────────────────────────────────────────
async function lockSettled(): Promise<boolean> {
  if (app.isPackaged) return app.requestSingleInstanceLock()
  const until = Date.now() + DEV_LOCK_WAIT.timeoutMs
  while (Date.now() < until) {
    if (app.requestSingleInstanceLock(DEV_TAKEOVER)) return true
    await new Promise((r) => setTimeout(r, DEV_LOCK_WAIT.stepMs))
  }
  return false
}

app.on('second-instance', (_e, _argv, _cwd, additionalData) => {
  if (yieldsToDevBuild(additionalData, app.isPackaged)) { logInfo('Single instance: a dev build took over'); app.quit() }
})

void app.whenReady().then(async () => {
  if (!(await lockSettled())) { console.error(DEV_LOCK_LOST_MESSAGE); app.quit(); return }
  if (process.platform === 'darwin') app.dock?.hide()
  wireIpc()
  wireOnboardingIpc()
  notchWindow = createNotchWindow()
  // The key helper: Notchy's own universal build (scripts/build-native.sh). It hears clicks and the volume keys.
  setKeyServerPath(keyServerPath({ packaged: app.isPackaged, resourcesPath: process.resourcesPath, mainDir: __dirname }))
  // A click anywhere the page does not draw closes a card the user opened (unless it is locked).
  onPointer(() => { if (!pointerOnNotch && painter.shown()) painter.closeFrom('outside') })
  startInputWatch()
  startBridge()
  void readAirdropMode()
  // After the first-launch walk, Home opens on the notch: the app shows itself where it lives.
  onOnboardingDone(() => { startInputWatch(); setTimeout(() => painter.show(notchyHome()), 400) })
  if (needsOnboarding()) openOnboarding()
  logInfo('Notchy started', { version: app.getVersion(), prefix: NOTCHY_PREFIX })
})

app.on('window-all-closed', () => { /* the notch panel is the app: it stays */ })
app.on('before-quit', () => { stopInputWatch(); notchyBridge?.stop() })
