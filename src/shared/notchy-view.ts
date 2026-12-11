// What the notch paints for Notchy (the free notch, docs/superpowers/specs/2026-11-11-notchy-design.md §3D),
// sent over the ordinary state channel with its own prefix, the way agent views are (agent-notch.ts AGENT_PREFIX).
//
// One view = one passed mockup in one of its states (docs/design/notchy/mockups/<screen>.html?state=<state>). The renderer
// draws it with the mockup's own geometry (src/renderer/notch/notchy/); main decides WHEN one may show
// (notchyMayShow below: never over a dictation, never under Do Not Disturb except focus and meeting mode themselves).
//
// The event schema the native helper publishes is `shared/notchy-events.ts` (piece 1). This file is only what is DRAWN:
// the helper's events become these views in main, and the dev fake source (notchy-fake.ts) builds them directly.
// Every example here and in the fake source is invented (CLAUDE.md, "Every example that ships is invented").
// PURE; notchy-view.test.ts.

export type NotchyScreen = 'home' | 'music' | 'airpods' | 'charging' | 'volume' | 'meetings' | 'airdrop' | 'timer' | 'focus' | 'meetingmode'

/** The screens Settings → Notchy can switch off. Home is not a feature: always on, like the notch itself. */
export type NotchyFeature = Exclude<NotchyScreen, 'home'>

/** Every screen's states, exactly as its mockup names them (?state=…). The first is the screen's default. */
export const NOTCHY_STATES = {
  // Home v2 (the owner's approved home-v2 board, 2026-11-13): widgets on a 600-wide grid — `everything` is every row,
  // `pages` one row per page with dots (Settings notchy.homeLayout), `music` the player alone (Settings, "Music only").
  home: ['everything', 'pages', 'music'],
  music: ['expanded', 'compact', 'spotify', 'lyrics'],
  airpods: ['pro', 'max', 'compact'],
  charging: ['plug', 'ring', 'compact', 'low', 'full'],
  volume: ['volume', 'brightness', 'brightmax', 'airpods', 'mute', 'max', 'zero'],
  meetings: ['soon', 'card', 'now'],
  airdrop: ['drop', 'shelf', 'pick', 'send', 'send-done', 'receive', 'done',
    // The real flow (2026-11-15, shared/notchy-airdrop-card.ts): the drop card, macOS's window up, a failure line.
    'target', 'sending', 'failed'],
  // Timer v2 (the owner's approved design, 2026-11-13, docs/design/notchy/mockups/timer-v2/): `set` is the drag ruler,
  // `expanded` the running pill whose border is the progress; `running` (the compact) and `done` are the older passed ones.
  timer: ['running', 'expanded', 'set', 'done'],
  // Focus v2: `set` the ruler with Focus | Pomodoro and the picks, `set-pomodoro` the same with Pomodoro chosen,
  // `expanded` the running pill, `break` that pill in a Pomodoro break (white stroke, "Break").
  focus: ['focus', 'hover', 'broken', 'set', 'set-pomodoro', 'expanded', 'break', 'ended', 'more'],
  meetingmode: ['joining', 'in', 'hover', 'broken', 'after', 'more'],
} as const satisfies Record<NotchyScreen, readonly string[]>

export type NotchyState<S extends NotchyScreen> = (typeof NOTCHY_STATES)[S][number]

/** A picture the helper loaded from the Mac at runtime (product renders, SF Symbols, album art): a data: or file: URL. Never committed. */
export type RuntimeImage = string

export interface MusicData {
  title: string
  artist: string
  /** Seconds into the track, and its length. */
  elapsed: number
  duration: number
  playing: boolean
  /** Next/previous clicked, the player has not answered yet (notchy-skip.ts): the card shows the song changing. */
  changing?: boolean
  /** Which app plays: its look in the glass (owner, 2026-11-12: Spotify or Apple Music, the source unmistakable). */
  source: 'apple' | 'spotify'
  /** Album art. Absent: the screen draws its own invented cover (fake source and headless renders). */
  art?: RuntimeImage
  /** The line being sung and the next (Spotify's lyrics view, music-home-lyrics.html v6). Absent: no lyrics button. */
  lyrics?: [string, string]
  /**
   * The lines around the one being sung for the lyrics card (home-v2 lyrics.html: the neighbours dimmer and more blurred
   * with distance): up to LYRICS_BEFORE before and LYRICS_AFTER after (notchy-lyrics.ts lyricsWindow). Absent with no lyrics.
   */
  lyricsWindow?: LyricsWindow
  /** The song's own colours for the lyrics view (the native helper's, from the artwork, darkened for white words). */
  lyricsColors?: { background: string; text: string; highlight: string }
  /** The player's shuffle, as the app reports it (shared/now-playing.ts playerExtrasScript). Absent: not read yet. */
  shuffle?: boolean
  /** The songs up next, when the app shares them (Music with shuffle off). Absent: not known — the queue view says so. */
  queue?: { title: string; artist: string }[]
}

/** A short window of lyric lines; `current` indexes `lines` (-1 before the first line is sung). */
export interface LyricsWindow {
  lines: string[]
  current: number
  /** The song's line number of `lines[0]`: the card keys each line by it, so a line keeps its element as the window slides. */
  from?: number
}

export interface AirPodsData {
  /** "Ava's AirPods Pro" — the device's own name. */
  name: string
  model: 'pro' | 'max'
  /** Battery 0–100, or null when that part is not reporting (a bud in the case, Max has one). */
  left: number | null
  right: number | null
  case: number | null
  /** The bolt in a ring: that part is charging (in the case, or the case on a charger). */
  charging?: { buds?: boolean; case?: boolean }
  /** Product renders from HeadphoneAssets.framework, loaded by the helper. Absent: a drawn stand-in. */
  images?: { left?: RuntimeImage; right?: RuntimeImage; case?: RuntimeImage; max?: RuntimeImage; glyph?: RuntimeImage }
}

export interface ChargingData {
  /** 0–100. */
  level: number
  /** The Watch/MagSafe ring drop plays first (plug, ring, full). */
  drop: boolean
}

export interface VolumeData {
  kind: 'volume' | 'brightness' | 'airpods'
  /** 0–16 steps, Apple's own count. */
  level: number
  muted: boolean
  /** Music playing: the lit slots dance (stylised, never real audio — spec §2 anti-goals). */
  playing: boolean
  /** When the key was pressed (ms): two presses at the limit are two views even when nothing else changed, so the
   *  stretch plays for each (the volume port's note, 2026-11-12). */
  press?: number
  /** SF Symbols exported by the helper (speaker.wave.0–3, speaker.slash, airpods). Absent: drawn stand-ins. */
  glyphs?: Partial<Record<'spk0' | 'spk1' | 'spk2' | 'spk3' | 'spkslash' | 'airpods', RuntimeImage>>
}

export interface MeetingData {
  title: string
  /** "9:45", "10:15 AM" — as the Mac's clock writes them. */
  start: string
  end: string
  /** "Google Meet", "Zoom", "Teams". */
  app: string
  /** Minutes until it starts; 0 or less is "Now". */
  mins: number
  /** The link Join opens, parsed on the Mac. */
  url?: string
  /** When it ends (ms since 1970): meeting mode ends with it. */
  endsAt?: number
}

export interface AirDropPerson { initials: string; tint: 'blue' | 'lavender' | 'pink' | 'green' | 'orange'; name: string; device: string }
export interface AirDropData {
  /** The file being dropped, sent or received. */
  file: { name: string; kind: 'pdf' | 'image' | 'doc' }
  /** Files on the shelf (shelf state). */
  shelf?: { name: string; kind: 'pdf' | 'image' | 'doc' }[]
  people?: AirDropPerson[]
  /** The person sending or picked. */
  from?: string
  /** Which person is being sent to (send, send-done), and progress 0–1. */
  to?: number
  progress?: number
  /** Which ear the file is held over in `drop`. */
  ear?: 'shelf' | 'airdrop'
  /** How many files are going (sending, done): "Site Plan.pdf and 2 more". */
  count?: number
  /** done: the file arrived (the Downloads watch), not sent. */
  received?: true
  /** failed: the one line. */
  line?: string
  /**
   * Apple's AirDrop symbol as a PNG mask (data URL), rendered by the notch add-on at launch (main/notchy/airdrop-mark.ts).
   * Absent (no add-on, a test copy): the traced SVG in AirDropIcons.tsx.
   */
  mark?: string
}

export interface TimerData {
  /** "Tea" — the timer's label. */
  label: string
  /** Seconds in all, and left. */
  total: number
  remaining: number
  paused?: boolean
}

export interface FocusData {
  /** Seconds in all, and left: the compact ALWAYS shows the moon and this countdown (focus.html v6, F3). */
  total: number
  remaining: number
  paused?: boolean
  /** Focus v2 (timer-v2, 2026-11-13): a plain focus, or a Pomodoro (work, then a 5-minute break, round again until ✕). */
  mode?: 'focus' | 'pomodoro'
  /** Which leg of a Pomodoro is running: the running pill says "Break" with a white stroke in a break. */
  phase?: 'focus' | 'break'
  /** Pings held, and when it ends ("11:30"): the hover line "8 held · ends 11:30". */
  held: number
  ends: string
  /** The one thing that breaks through, as a red line. */
  broken?: MissedBroken
  /** The end card: the same "what you missed" card as meeting mode. */
  ended?: MissedCard
}

/**
 * The source an item came from, drawn as its app tile at the head of the row (owner, 2026-11-12: logos "so people
 * understand"; docs/design/notchy/mockups/missed/missed.html v3). The known marks are drawn by the card; anything else
 * gets a neutral tile with its first letter.
 */
export type MissedApp = 'vercel' | 'claude' | 'codex' | 'stripe' | 'gmail' | 'backup' | (string & {})

/**
 * One row of the shared "what you missed" end card (meeting mode and the focus timer; the owner's rules from the
 * 2026-11-10/11, in the agents' C2 · Lifted look since 2026-11-12): only what needs you,
 * ranked site down → money → an agent asking → the rest, each with its answer on the row. `answers[0]` is the main one
 * (the white primary on the top row only), a second is plain. `broken`: the red badge on the tile (site down, a failed
 * payout), never on a question.
 */
export interface MissedItem { kind: 'down' | 'money' | 'ask' | 'other'; app: MissedApp; title: string; detail?: string; answers: string[]; broken?: boolean; /** What answering it acts on (an agents session id); opaque to the screen. */ ref?: string }
/** A folded row: something that finished fine, green "Done". */
export interface MissedDone { app: MissedApp; title: string; detail?: string }
/** The one thing that breaks through Do Not Disturb (a site down): its app, and the one answer worth acting on now. */
export interface MissedBroken { title: string; detail: string; app?: MissedApp; answer?: string }
export interface MissedCard {
  /** "30 min". */
  length: string
  needYou: MissedItem[]
  /** Everything else, folded into "N more, nothing urgent", each with its tile. */
  rest: MissedDone[]
}

export interface MeetingModeData {
  meeting: string
  /** Pings held while it runs: the moon and this number, nothing else. */
  held: number
  /** When they come back ("11:30"): the hover line "8 held until 11:30". */
  until: string
  /** The one thing that breaks through: something truly broken, as a red line. */
  broken?: MissedBroken
  /** The end card. */
  ended?: MissedCard
}

/**
 * Home's widgets (the owner's approved home-v2 board, 2026-11-13; owner: "people should be able to customize what they
 * have… show you the batteries of your different things… you should definitely be able to have a to-do list"): the
 * vinyl player, the batteries (the Mac, AirPods, their case), the quick toggles (AirDrop, Mute, Dark), the
 * Timer & Focus starts, and a Today list. No weather (owner, 2026-11-13: Home holds only widgets that need nothing sent
 * off the Mac). `music` and `todo` are 2 columns wide, the rest 1 (notchy-home.ts).
 */
// The date tile (day + next meeting) left Home on 2026-11-14 (owner); a saved order that still names 'date' drops it.
export type HomeWidget = 'music' | 'battery' | 'toggles' | 'starts' | 'todo'
export const HOME_WIDGETS: readonly HomeWidget[] = ['music', 'battery', 'toggles', 'starts', 'todo']
export const isHomeWidget = (v: unknown): v is HomeWidget => typeof v === 'string' && (HOME_WIDGETS as readonly string[]).includes(v)

/** One line of the Today list (Settings notchy.todos, saved on the Mac; nothing leaves it). */
export interface Todo { id: string; text: string; done: boolean }
export const TODO_TEXT_MAX = 200
export const TODO_MAX = 50

/**
 * Home, the open notch, as the widget dashboard: each tile from its real source (notchy-moments.ts homeView). A part
 * whose data is absent is not drawn (the music tile with nothing playing, the batteries on a desktop with no AirPods).
 * Each part opens its own card on a click (the player, the meeting, a running timer or focus).
 */
export interface HomeData {
  music?: MusicData
  meeting?: MeetingData
  /** The shelf's files (only dragged files reach it, owner's rule). Empty or absent: no tile. */
  shelf?: AirDropData['shelf']
  /** The Mac's battery (the `battery` event); absent on a desktop. */
  battery?: { level: number; charging: boolean }
  timer?: TimerData
  focus?: FocusData
  /** The connected AirPods' batteries (the last reading of each part, notchy-moments.ts), for the batteries tile. */
  airpods?: { left: number | null; right: number | null; case: number | null; charging?: { buds?: boolean; case?: boolean } }
  /**
   * The quick toggles, each from its real source: AirDrop lit
   * when sharingd's DiscoverableMode is Everyone, Mute from the `volume` event, Dark from the system appearance. Absent where the Mac has not said (no helper yet).
   */
  toggles?: { airdrop?: boolean; mute?: boolean; dark?: boolean }
  /** Apple's AirDrop symbol for the AirDrop toggle (AirDropData.mark). */
  airdropMark?: string
  /** The Today list (Settings notchy.todos). */
  todos?: Todo[]
  /** The widgets in the user's order (Settings notchy.homeWidgets); absent: HOME_WIDGETS. */
  widgets?: HomeWidget[]
  /**
   * Nothing playing (owner, 2026-11-13: "it should always be there so you can always play music whenever"): the music
   * tile at rest with Play for this app (shared/notchy-music-idle.ts). Apple Music only: its playlists once asked for
   * (`loading` while main reads them). Absent while a song is on the card.
   */
  musicIdle?: { app: 'spotify' | 'music'; playlists?: string[]; loading?: true }
}

interface Base<S extends NotchyScreen, D> { screen: S; state: NotchyState<S>; data: D }

/** One Notchy screen in one state. `home`: the open notch's Home tab, with Agents beside it (spec §3D). */
export type NotchyView = (
  | Base<'home', HomeData>
  | Base<'music', MusicData>
  | Base<'airpods', AirPodsData>
  | Base<'charging', ChargingData>
  | Base<'volume', VolumeData>
  | Base<'meetings', MeetingData>
  | Base<'airdrop', AirDropData>
  | Base<'timer', TimerData>
  | Base<'focus', FocusData>
  | Base<'meetingmode', MeetingModeData>
) & { home?: true; /** Settings → Notchy, "Reduce animation" (the system's Reduce Motion counts too). */ reduce?: true; /** The lock on the open notch (shared/notch-hold.ts): nothing closes it. */ locked?: true }

export const NOTCHY_PREFIX = 'notchy:'
export const encodeNotchyView = (v: NotchyView): string => NOTCHY_PREFIX + JSON.stringify(v)
export function decodeNotchyView(state: string): NotchyView | null {
  if (!state.startsWith(NOTCHY_PREFIX)) return null
  try {
    const v = JSON.parse(state.slice(NOTCHY_PREFIX.length)) as { screen?: unknown; state?: unknown; data?: unknown }
    if (!v || typeof v !== 'object' || typeof v.screen !== 'string' || typeof v.state !== 'string' || !v.data || typeof v.data !== 'object') return null
    const states = (NOTCHY_STATES as Record<string, readonly string[]>)[v.screen]
    return states && states.includes(v.state) ? (v as NotchyView) : null
  } catch { return null }
}

/** The pipeline states that own the notch: a Notchy view never paints over them (spec §2 anti-goals, "Covering a dictation"). */
export const DICTATION_STATES: ReadonlySet<string> = new Set(['recording', 'handsfree', 'processing', 'pasting', 'clipboard', 'done', 'error', 'noVoice'])

/**
 * May a Notchy view show now? Never during a dictation; never under Do Not Disturb, except focus and meeting mode, which
 * ARE the Do Not Disturb (spec §2 #13: they turn on Notchy's one DND, `agentDnd`); never a pop-up when Settings → Notchy
 * "Pop-ups" is off — a view the user opened (a click, the Home tab) is not a pop-up. PURE.
 */
export function notchyMayShow(o: { screen: NotchyScreen; dictating: boolean; dnd: boolean; popup: boolean; popupsOn: boolean; opened?: boolean }): boolean {
  if (o.dictating) return false
  // Do Not Disturb holds what comes to him, never what he opens (owner, 2026-11-13: "when you're in focus mode… it won't
  // let you click on home until you disable focus mode" — a click on the notch was "held back" like a pop-up).
  // The volume / brightness HUD is the answer to a key he just pressed, not a ping (2026-11-15: in focus the keys showed
  // nothing at all — Notchy holds Apple's HUD back, and Do Not Disturb then held Notchy's: "held back {screen:volume,
  // dnd:true, popup:true}"). It shows over the focus pill and gives the notch back to it (the painter's `under`).
  if (o.dnd && !o.opened && o.screen !== 'focus' && o.screen !== 'meetingmode' && o.screen !== 'volume') return false
  if (o.popup && !o.popupsOn) return false
  return true
}

/** Settings → Notchy: one switch per feature, plus the three the spec names (§3F). Defaults: all on. */
export interface NotchySettings {
  /** The whole of Notchy. */
  enabled: boolean
  /** 'user' once the Settings switch was used. Without it a stored `enabled` is not a choice and the default (on) stands:
   *  0.1.6x–0.1.73 saved `enabled: false` for everyone (the off default, written back by every lastTab/lastMusicApp save). */
  enabledBy: 'user' | null
  features: Record<NotchyFeature, boolean>
  /** "Replace Apple's volume pop-up": the key helper swallows the volume/brightness keys only while this is on. */
  replaceVolumeHud: boolean
  /** "Reduce animation": fades instead of springs, a still meter. */
  reduceAnimation: boolean
  /** "Pop-ups": AirPods, charging and volume come down by themselves (~2 s, never over a dictation). */
  popups: boolean
  /** UNUSED since 2026-11-15: the music app is detected (notchy-music-idle.ts detectedMusicApp); kept so old settings read. */
  musicApp: 'apple' | 'spotify'
  /** What Home shows (spec §16): everything at once (default) or the player alone. */
  homeShows: 'everything' | 'music'
  /** Where the open notch was left, Home or Agents: the next click on the notch opens there (owner, 2026-11-13). */
  lastTab: 'home' | 'agents'
  /** The Home | Agents pill under the open notch (owner, 2026-11-13: "you can toggle the home and agents UI pill off if you
   *  just want to swipe"). Off, a two-finger swipe still switches (shared/notch-swipe.ts); the lock stays. */
  tabsPill: boolean
  /** The Spotify or Music last heard playing: the app Home's idle music tile plays (shared/notchy-music-idle.ts). */
  lastMusicApp: 'spotify' | 'music' | null
  /** Home v2: "Everything" (every row at once) or "Pages" (one row per page, dots), picked in Home's edit mode. */
  homeLayout: 'all' | 'pages'
  /** Home v2: the widgets on Home, in order (edit mode: remove, add back, drag to reorder). */
  homeWidgets: HomeWidget[]
  /** Home v2: the Today list. Saved on the Mac with the other settings; nothing leaves it. */
  todos: Todo[]
}

export const NOTCHY_FEATURES: readonly NotchyFeature[] = ['music', 'airpods', 'charging', 'volume', 'airdrop', 'meetings', 'timer', 'focus', 'meetingmode']

/** The names Settings shows, one per switch (Keep it stupid simple: a word or two each). */
export const NOTCHY_FEATURE_NAMES: Record<NotchyFeature, string> = {
  music: 'Music',
  airpods: 'AirPods',
  charging: 'Charging',
  volume: 'Volume and brightness',
  airdrop: 'Shelf and AirDrop',
  meetings: 'Next meeting',
  timer: 'Timer',
  focus: 'Focus timer',
  meetingmode: 'Meeting mode',
}

export const DEFAULT_NOTCHY_SETTINGS: NotchySettings = {
  // On by default again in 0.1.74 (owner, 2026-11-15: "On for everyone in 0.1.74."). It was off from 2026-11-14 ("I don't
  // want people to have it on by default"), and those builds wrote that off into every install's settings, so a stored
  // `enabled` counts only with enabledBy 'user' (readNotchySettings): a user who switched it off keeps it off.
  enabled: true,
  enabledBy: null,
  features: { music: true, airpods: true, charging: true, volume: true, airdrop: true, meetings: true, timer: true, focus: true, meetingmode: true },
  // Off until the owner's hand test with real keys passes (native session, 2026-11-12: holding the volume keys back has
  // not been tried on hardware). Off, Apple's own HUD shows, as today.
  replaceVolumeHud: false,
  reduceAnimation: false,
  popups: true,
  musicApp: 'apple',
  homeShows: 'everything',
  lastTab: 'agents',
  tabsPill: true,
  lastMusicApp: null,
  homeLayout: 'all',
  homeWidgets: [...HOME_WIDGETS],
  todos: [],
}

/** Whatever is stored, read safely: unknown keys dropped, missing ones defaulted. PURE. */
export function readNotchySettings(raw: unknown): NotchySettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof NotchySettings, unknown>>
  const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d)
  const f = (r.features && typeof r.features === 'object' ? r.features : {}) as Record<string, unknown>
  const features = Object.fromEntries(NOTCHY_FEATURES.map((k) => [k, bool(f[k], true)])) as Record<NotchyFeature, boolean>
  return {
    enabled: r.enabledBy === 'user' ? bool(r.enabled, DEFAULT_NOTCHY_SETTINGS.enabled) : DEFAULT_NOTCHY_SETTINGS.enabled,
    enabledBy: r.enabledBy === 'user' ? 'user' : null,
    features,
    replaceVolumeHud: bool(r.replaceVolumeHud, DEFAULT_NOTCHY_SETTINGS.replaceVolumeHud),
    reduceAnimation: bool(r.reduceAnimation, DEFAULT_NOTCHY_SETTINGS.reduceAnimation),
    popups: bool(r.popups, DEFAULT_NOTCHY_SETTINGS.popups),
    musicApp: r.musicApp === 'spotify' ? 'spotify' : 'apple',
    homeShows: r.homeShows === 'music' ? 'music' : 'everything',
    lastTab: r.lastTab === 'home' ? 'home' : 'agents',
    tabsPill: bool(r.tabsPill, DEFAULT_NOTCHY_SETTINGS.tabsPill),
    lastMusicApp: r.lastMusicApp === 'spotify' || r.lastMusicApp === 'music' ? r.lastMusicApp : null,
    homeLayout: r.homeLayout === 'pages' ? 'pages' : 'all',
    homeWidgets: readHomeWidgets(r.homeWidgets) ?? [...HOME_WIDGETS],
    todos: readTodos(r.todos),
  }
}

/** A stored widget order: known ids only, each once; null when it is not a list (the default then stands). An empty list is a choice. PURE. */
export function readHomeWidgets(raw: unknown): HomeWidget[] | null {
  if (!Array.isArray(raw)) return null
  const out: HomeWidget[] = []
  for (const v of raw) if (isHomeWidget(v) && !out.includes(v)) out.push(v)
  return out
}

/** The stored Today list, read safely: an id and non-empty text each (text cut at TODO_TEXT_MAX), at most TODO_MAX. PURE. */
export function readTodos(raw: unknown): Todo[] {
  if (!Array.isArray(raw)) return []
  const out: Todo[] = []
  for (const v of raw) {
    if (!v || typeof v !== 'object') continue
    const t = v as { id?: unknown; text?: unknown; done?: unknown }
    if (typeof t.id !== 'string' || !t.id || t.id.length > 40 || typeof t.text !== 'string') continue
    const text = t.text.replace(/\s+/g, ' ').trim().slice(0, TODO_TEXT_MAX)
    if (!text || out.some((o) => o.id === t.id)) continue
    out.push({ id: t.id, text, done: t.done === true })
    if (out.length >= TODO_MAX) break
  }
  return out
}

/**
 * Is this screen switched on? Volume also needs "Replace Apple's volume pop-up" — off, Apple's own HUD shows. Home has no switch. PURE.
 */
export function notchyFeatureOn(s: NotchySettings, screen: NotchyScreen): boolean {
  if (!s.enabled) return false
  if (screen === 'home') return true
  if (!s.features[screen]) return false
  if (screen === 'volume' && !s.replaceVolumeHud) return false
  return true
}

/** "2:35", "-1:31", "12:04", "1:02:03". Tabular figures are the renderer's. PURE. */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/**
 * Apple's island spring as a CSS `linear()` easing (every mockup's springLinear: response ≈0.42–0.5 s, damping 0.75,
 * sampled over `duration` seconds in `n` steps). PURE.
 */
export function springLinear(response: number, damping: number, duration = 1, n = 90): string {
  const w0 = (2 * Math.PI) / response
  const z = damping
  const wd = w0 * Math.sqrt(1 - z * z)
  const f = (t: number): number => 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t))
  const pts: string[] = []
  for (let i = 0; i <= n; i++) pts.push(f((duration * i) / n).toFixed(4))
  pts[n] = '1'
  return `linear(${pts.join(',')})`
}
