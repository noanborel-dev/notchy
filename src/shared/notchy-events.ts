// Notchy's event schema (2026-11-12): what the native helper (native/notchy-kit) tells main, and what main forwards to
// the notch renderer. Spec: docs/superpowers/specs/2026-11-11-notchy-design.md §3A/§3C.
//
// The helper prints one JSON object per line on stdout (a HelperLine). Main parses every line with parseHelperLine —
// anything it cannot read whole is dropped, never half-applied. Battery, volume, brightness, calendar access and
// pictures are already screen events; the raw kinds (accessories, calendar, player) become AirPods, meeting and
// now-playing events in main. Main folds each screen event into a NotchyState with reduceNotchy and sends it to the
// renderer on NOTCHY_EVENT_CHANNEL. A window that opens late asks for the whole state on NOTCHY_SNAPSHOT_CHANNEL.
// The screens session builds against these types with a fake source (NOTCHY_SAMPLE_EVENTS) before the helper runs.
//
// Nothing here leaves the Mac. Calendar titles and links, the track playing, AirPods names: read locally, drawn
// locally, never logged in full and never sent (docs/LEGAL.md, Notchy; /privacy).
//
// PURE: imported by main, the renderer and notchy-events.test.ts.

/** The version of the line protocol. The helper says it in its `hello`; a mismatch is logged and the helper is not used. */
export const NOTCHY_PROTOCOL = 1

/** main → renderer: one NotchyEvent per message. */
export const NOTCHY_EVENT_CHANNEL = 'notchy:event'
/** renderer → main (invoke): the whole NotchyState, for a window that opened after the events. */
export const NOTCHY_SNAPSHOT_CHANNEL = 'notchy:snapshot'
/** renderer → main (invoke): one picture by key (an ImageEvent, or null), for a window that missed its event. */
export const NOTCHY_IMAGE_CHANNEL = 'notchy:image'
/** renderer → main (invoke): one NotchyCommand (set the volume from the HUD, Join, play/pause…). */
export const NOTCHY_COMMAND_CHANNEL = 'notchy:command'

// ── EVENTS ────────────────────────────────────────────────────────────────

/** The helper started and every source is attached. `sources` names the ones that could not start (and why). */
export interface HelloEvent {
  type: 'hello'
  protocol: number
  /** e.g. { brightness: 'no built-in display' }. Empty when everything started. */
  unavailable: Record<string, string>
}

/** The Mac's own battery (IOPS). `present: false` on a desktop: every other field is then meaningless. */
export interface BatteryEvent {
  type: 'battery'
  present: boolean
  /** 0–100. */
  percent: number
  /** On a charger and taking charge. */
  charging: boolean
  /** On a charger at all (a full battery on a charger is plugged in and not charging). */
  pluggedIn: boolean
  /** macOS says charged (or 100% on a charger). */
  full: boolean
  /** Low Power Mode (NSProcessInfoPowerStateDidChange). */
  lowPower: boolean
  /** Minutes, or null while macOS is still estimating. */
  minutesToFull: number | null
  minutesToEmpty: number | null
}

export type AudioTransport = 'builtin' | 'bluetooth' | 'usb' | 'hdmi' | 'displayport' | 'airplay' | 'virtual' | 'other'

/** The default output's volume (CoreAudio listener). Sent on every change, ours or anybody's. */
export interface VolumeEvent {
  type: 'volume'
  /** 0–1. */
  level: number
  muted: boolean
  /** The output's name ("MacBook Pro Speakers", "AirPods Pro"). */
  device: string
  transport: AudioTransport
  /** False for an output macOS cannot set (HDMI without volume): the keys then go to Apple and no HUD shows. */
  settable: boolean
}

/** The built-in display's brightness (DisplayServices). `available: false` with the lid shut or on a desktop. */
export interface BrightnessEvent {
  type: 'brightness'
  available: boolean
  /** 0–1. */
  level: number
}

export type AirPodsModel = 'airpods' | 'airpods-pro' | 'airpods-max' | 'beats' | 'other'

/** One battery reading; null where the device does not report that part (Max has one, Pro three). */
export interface AirPodsBattery {
  left: number | null
  right: number | null
  case: number | null
  /** A single-battery device (Max, most Beats). */
  single: number | null
}

/** Which parts are charging now: the card draws Apple's bolt in that part's ring only. */
export interface AirPodsCharging {
  left: boolean
  right: boolean
  case: boolean
  single: boolean
}

/** AirPods (or Beats) connected or gone. Battery is read once per event, so a later reading comes as a new event. */
export interface AirPodsEvent {
  type: 'airpods'
  state: 'connected' | 'disconnected'
  /** The name the user gave them ("Sam's AirPods Pro"): drawn, never logged or sent. */
  name: string
  /** A stable key for this device within the session (not its Bluetooth address). */
  id: string
  model: AirPodsModel
  /** Apple's product id (0x2014 is AirPods Pro 2), for picking the picture; 0 when unknown. */
  productId: number
  battery: AirPodsBattery
  charging: AirPodsCharging
  /**
   * The card comes down for this event (notchy-airpods.ts shouldPop: a reconnect, or the sound moving to them when
   * they go in the ears). Absent or false: a battery tick or a disconnect, never a card.
   */
  pop?: boolean
  /**
   * Keys of the pictures this device uses, each ending in its role (":left", ":right", ":case", ":max", ":glyph");
   * each arrives once as an `image` event. A picture this Mac lacks never arrives: draw the stand-in.
   */
  images: string[]
}

/**
 * A picture, sent once per key, then cached by the renderer: an AirPods render loaded from the Mac's own catalogues
 * (never shipped with Notchy; key "HeadphoneAssets/B788_airpod_left") or a track's artwork (key "art:…").
 */
export interface ImageEvent {
  type: 'image'
  key: string
  /** base64. */
  data: string
  /** 'image/png' for product renders; artwork is whatever the player gave ('image/jpeg' mostly). */
  mime: string
  /** Pixels, 0 when unknown (artwork). */
  width: number
  height: number
}

export type MeetingProvider = 'meet' | 'zoom' | 'teams' | 'webex' | 'facetime' | 'other'

export interface Meeting {
  /** EventKit's identifier for this occurrence (stable for its start). */
  id: string
  title: string
  /** ms since 1970. */
  start: number
  end: number
  /** The call link found in the event's URL, location or notes; null when there is none (the card shows no Join). */
  link: string | null
  provider: MeetingProvider | null
  /** The calendar's colour as #rrggbb, or null. */
  color: string | null
  /**
   * The other people invited, from the Mac's calendar (2026-11-13, owner: "Guests from calendar"): who "tell them I'm
   * 5 minutes late" goes to. On the Mac only; they leave it when he presses Send on the draft. Absent: none known.
   */
  guests?: Guest[]
}

/** One invited person: the name the calendar has (may be empty) and the address. */
export interface Guest { name: string; email: string }

/** Guests as the helper sends them: a real address each, at most 30, the name capped. */
export function readGuests(raw: unknown): Guest[] {
  if (!Array.isArray(raw)) return []
  const out: Guest[] = []
  for (const g of raw.slice(0, 30)) {
    if (!g || typeof g !== 'object') continue
    const email = typeof (g as { email?: unknown }).email === 'string' ? (g as { email: string }).email.trim().toLowerCase() : ''
    if (!/^[^\s@<>",;]{1,64}@[^\s@<>",;]{1,190}\.[a-z]{2,}$/i.test(email)) continue
    const name = typeof (g as { name?: unknown }).name === 'string' ? (g as { name: string }).name.trim().slice(0, 120) : ''
    if (!out.some((o) => o.email === email)) out.push({ name, email })
  }
  return out
}

/** The next meeting starting within 30 minutes (or under way), or null. Sent when it changes, never on a timer tick. */
export interface MeetingEvent {
  type: 'meeting'
  next: Meeting | null
}

export type CalendarAccess = 'granted' | 'denied' | 'not-asked' | 'restricted' | 'write-only'

/** Calendar permission as macOS has it. The helper never asks on its own; main sends `requestCalendar` when the user turns meetings on. */
export interface CalendarAccessEvent {
  type: 'calendarAccess'
  access: CalendarAccess
}

export type NowPlayingSource = 'mediaremote' | 'applescript'
export type MusicApp = 'spotify' | 'music' | 'other'

export interface Track {
  title: string
  artist: string
  album: string
  /** Seconds, 0 when unknown (a live stream). */
  duration: number
  /** Seconds into the track at `at`. */
  elapsed: number
  /** ms since 1970 when `elapsed` was true; a renderer adds (now - at) while playing. */
  at: number
  playing: boolean
  /** The player's bundle id ("com.spotify.client"), '' when unknown. */
  bundleId: string
  app: MusicApp
  /** Key of an `image` event with the artwork, or null (fetched once per track change). */
  artwork: string | null
  /** Main's own mark between a next/previous click and the player's answer (notchy-skip.ts); never from a player. */
  changing?: boolean
}

/** What is playing now, or null when nothing is. `source` says which route read it (the AppleScript one sees only Music and Spotify). */
export interface NowPlayingEvent {
  type: 'nowPlaying'
  source: NowPlayingSource
  track: Track | null
  /** A browser or video playing beside (or instead of) the music app — the side bubble only (pickNowPlaying, 2026-11-15). */
  other?: { artwork: string | null } | null
}

/** A volume or brightness key the key helper held back for Notchy's HUD (main makes the change; see notchy-hud.ts). */
export interface HudKeyEvent {
  type: 'hudKey'
  key: HudKey
  /** Shift+Option held: a quarter step, as macOS does. */
  fine: boolean
}

export type HudKey = 'volumeUp' | 'volumeDown' | 'mute' | 'brightnessUp' | 'brightnessDown'

/**
 * AirDrop (2026-11-13; shared/notchy-airdrop.ts). Sending: 'sending' when macOS's AirDrop sheet opened with the shelf's
 * files, then exactly one of 'sent' / 'cancelled' / 'failed'; 'unavailable' when it could not open (AirDrop or Wi-Fi
 * off). Receiving: 'received' once per file AirDrop just wrote to Downloads. `name` is the file's name (drawn, never
 * logged); `path` its full path, for the shelf (main's renderer only; never sent anywhere).
 */
export interface AirDropEvent {
  type: 'airdrop'
  state: 'sending' | 'sent' | 'cancelled' | 'failed' | 'unavailable' | 'received'
  /** One name, or the first of several. */
  name: string
  count: number
  path?: string
}

/** One synced line: when it starts (ms into the track) and its words. */
export interface LyricLine { at: number; text: string }

/**
 * Lyrics for the song playing in Music or Spotify (2026-11-13, from LRCLIB; docs/engineering/notchy-lyrics.md).
 * `trackKey` is notchy-nowplaying.ts trackKey of the track they belong to: drop them when the track changes.
 * - 'ready': synced lines; `colors` the song's colour from its artwork (background), dimmed words, the lit line.
 * - 'none': no synced lyrics for this song (instrumental, not in LRCLIB): no lyrics button.
 * - 'error': it could not ask (offline): no button.
 */
export interface LyricsEvent {
  type: 'lyrics'
  trackKey: string
  state: 'ready' | 'none' | 'error'
  lines: LyricLine[]
  colors: { background: string; text: string; highlight: string } | null
}

export type NotchyEvent =
  | HelloEvent
  | BatteryEvent
  | VolumeEvent
  | BrightnessEvent
  | AirPodsEvent
  | ImageEvent
  | MeetingEvent
  | CalendarAccessEvent
  | NowPlayingEvent
  | HudKeyEvent
  | LyricsEvent
  | AirDropEvent

// ── RAW HELPER LINES (helper → main only) ─────────────────────────────────
// The helper is dumb on purpose (native/notchy-kit/NotchyKit.swift): these raw readings become screen events in main,
// through the tested modules notchy-airpods.ts, notchy-meeting.ts and notchy-nowplaying.ts.

/** One part of an Apple headphone in macOS's accessory power-source list (`pmset -g accps` reads the same list). */
export interface AccessoryPart {
  /** "Group Identifier": the parts of one pair share it. */
  group: string
  /** "Part Identifier": 'Left', 'Right', 'Case' or 'Single' (Max, Beats). */
  part: string
  name: string
  productId: number
  /** 0–100, or null when macOS has no reading. */
  percent: number | null
  charging: boolean
}

export interface AccessoriesLine { type: 'accessories'; parts: AccessoryPart[] }

/** One calendar event in the next 24 hours, as EventKit has it. */
export interface RawCalendarEvent {
  id: string
  title: string
  start: number
  end: number
  allDay: boolean
  /** The user said no. */
  declined: boolean
  canceled: boolean
  url: string
  location: string
  notes: string
  color: string | null
  /** The other people invited (readGuests). */
  guests?: Guest[]
}

export interface CalendarLine { type: 'calendar'; events: RawCalendarEvent[] }

/** Music's or Spotify's own track notification: the now-playing fallback when MediaRemote is closed off. */
export interface PlayerLine {
  type: 'player'
  bundleId: 'com.apple.Music' | 'com.spotify.client'
  /** 'Playing', 'Paused' or 'Stopped'. */
  state: string
  title: string
  artist: string
  album: string
  duration: number
  elapsed: number
  at: number
  /** Spotify's "spotify:track:<22 chars>", '' otherwise: what its lyrics are fetched by (docs/engineering/notchy-lyrics.md). */
  trackId: string
}

/** A picture main asked for that this Mac's catalogue does not have. */
export interface ImageMissingLine { type: 'imageMissing'; key: string }

/** The helper's answer to a `media` command: whether MediaRemote took it, and how long the call took (µs). */
export interface MediaSentLine { type: 'mediaSent'; id: number; action: string; ok: boolean; us: number }

export type HelperLine =
  | HelloEvent
  | BatteryEvent
  | VolumeEvent
  | BrightnessEvent
  | CalendarAccessEvent
  | ImageEvent
  | AccessoriesLine
  | CalendarLine
  | PlayerLine
  | ImageMissingLine
  | MediaSentLine

// ── COMMANDS (main → helper on stdin, renderer → main over NOTCHY_COMMAND_CHANNEL) ───────────────

export type NotchyCommand =
  | { cmd: 'setVolume'; level: number }
  | { cmd: 'setMuted'; muted: boolean }
  | { cmd: 'setBrightness'; level: number }
  /** Shows macOS's calendar prompt. Only on the user's own action (turning meetings on). */
  | { cmd: 'requestCalendar' }
  /** Re-read and re-send every source (a window that lost its state, after wake). */
  | { cmd: 'refresh' }
  /** Move the song playing to this many seconds in (the music card's bar, 2026-11-13). */
  | { cmd: 'seek'; seconds: number }


/** What main alone sends the helper (never the renderer). */
export type KitCommand =
  | NotchyCommand
  /** One one-shot timer in the helper, at the next moment the meeting card may change (ms since 1970; 0 cancels). */
  | { cmd: 'calendarWakeAt'; at: number }
  /** A product picture from /System/Library/PrivateFrameworks/<framework>.framework. */
  | { cmd: 'loadImage'; key: string; framework: string; name: string }
  /** A player button, sent by the helper itself through MediaRemote; answered by a `mediaSent` line with this id. */
  | { cmd: 'media'; action: 'play-pause' | 'next' | 'previous'; id: number }
  /** Seek, sent by the helper itself (MRMediaRemoteSetElapsedTime); answered by `mediaSent` with action 'seek'. */
  | { cmd: 'seekTo'; seconds: number; id: number }
  /** Read the calendar now and on every change; sent only while Settings → Notchy → "Next meeting" is on. */
  | { cmd: 'startCalendar' }
  /** Stop reading it: no observer, no timer, an empty list so the meeting card goes. */
  | { cmd: 'stopCalendar' }

/** One stdin line for the helper. Levels are clamped here so a bad caller can never ask CoreAudio for 7. */
export function encodeCommand(c: KitCommand): string {
  switch (c.cmd) {
    case 'calendarWakeAt': return JSON.stringify({ cmd: c.cmd, at: Number.isFinite(c.at) ? Math.max(0, c.at) : 0 }) + '\n'
    case 'loadImage': return JSON.stringify({ cmd: c.cmd, key: c.key, framework: c.framework, name: c.name }) + '\n'
    case 'media': return JSON.stringify({ cmd: c.cmd, action: c.action, id: Math.round(c.id) }) + '\n'
    case 'seekTo': return JSON.stringify({ cmd: 'seek', seconds: Number.isFinite(c.seconds) ? Math.max(0, c.seconds) : 0, id: Math.round(c.id) }) + '\n'
    case 'seek': return ''
    case 'setVolume': return JSON.stringify({ cmd: c.cmd, level: clamp01(c.level) }) + '\n'
    case 'setBrightness': return JSON.stringify({ cmd: c.cmd, level: clamp01(c.level) }) + '\n'
    case 'setMuted': return JSON.stringify({ cmd: c.cmd, muted: !!c.muted }) + '\n'
    default: return JSON.stringify({ cmd: c.cmd }) + '\n'
  }
}

/** A command from the renderer, checked before it reaches the helper (a renderer is never trusted with shapes). */
export function readCommand(raw: unknown): NotchyCommand | null {
  if (!isObj(raw)) return null
  switch (raw.cmd) {
    case 'setVolume':
    case 'setBrightness':
      return num(raw.level) === null ? null : { cmd: raw.cmd, level: clamp01(raw.level as number) }
    case 'setMuted':
      return typeof raw.muted === 'boolean' ? { cmd: 'setMuted', muted: raw.muted } : null
    case 'seek': {
      const v = num(raw.seconds)
      return v === null || v < 0 || v > 24 * 3600 ? null : { cmd: 'seek', seconds: v }
    }
    case 'requestCalendar':
    case 'refresh':
      return { cmd: raw.cmd }
    default:
      return null
  }
}

// ── PARSING ───────────────────────────────────────────────────────────────

const TRANSPORTS: readonly AudioTransport[] = ['builtin', 'bluetooth', 'usb', 'hdmi', 'displayport', 'airplay', 'virtual', 'other']
const MODELS: readonly AirPodsModel[] = ['airpods', 'airpods-pro', 'airpods-max', 'beats', 'other']
const PROVIDERS: readonly MeetingProvider[] = ['meet', 'zoom', 'teams', 'webex', 'facetime', 'other']
const ACCESS: readonly CalendarAccess[] = ['granted', 'denied', 'not-asked', 'restricted', 'write-only']
const HUD_KEYS: readonly HudKey[] = ['volumeUp', 'volumeDown', 'mute', 'brightnessUp', 'brightnessDown']
/** Longest string kept from the helper. A title longer than this is cut; nothing on the notch shows more. */
const MAX_TEXT = 300
/** An image line can be large (artwork can be 600 KB); anything over this is a fault, not a picture. */
const MAX_IMAGE_B64 = 4_000_000

/**
 * One stdout line from the helper → a HelperLine, or null. Never throws. A line that is not JSON (a crash report, a
 * stray print) or misses a required field is null, so a bad line costs one reading, never the stream.
 */
export function parseHelperLine(line: string): HelperLine | null {
  const s = line.trim()
  if (!s.startsWith('{')) return null
  let raw: unknown
  try { raw = JSON.parse(s) } catch { return null }
  return readHelperLine(raw)
}

/** A helper line already parsed. The raw kinds are read here; the rest are the screen events themselves. */
export function readHelperLine(raw: unknown): HelperLine | null {
  if (!isObj(raw)) return null
  switch (raw.type) {
    case 'accessories': {
      if (!Array.isArray(raw.parts)) return null
      const parts: AccessoryPart[] = []
      for (const p of raw.parts.slice(0, 32)) {
        if (!isObj(p) || typeof p.group !== 'string' || !p.group) continue
        parts.push({
          group: p.group.slice(0, 80),
          part: text(p.part) || 'Single',
          name: text(p.name),
          productId: Math.max(0, Math.round(num(p.productId) ?? 0)),
          percent: pct(p.percent),
          charging: p.charging === true,
        })
      }
      return { type: 'accessories', parts }
    }
    case 'calendar': {
      if (!Array.isArray(raw.events)) return null
      const events: RawCalendarEvent[] = []
      for (const e of raw.events.slice(0, 100)) {
        if (!isObj(e)) continue
        const start = num(e.start), end = num(e.end)
        if (typeof e.id !== 'string' || start === null || end === null) continue
        events.push({
          id: e.id.slice(0, 300),
          title: text(e.title),
          start,
          end: Math.max(start, end),
          allDay: e.allDay === true,
          declined: e.declined === true,
          canceled: e.canceled === true,
          url: typeof e.url === 'string' ? e.url.slice(0, 2000) : '',
          location: typeof e.location === 'string' ? e.location.slice(0, 1000) : '',
          notes: typeof e.notes === 'string' ? e.notes.slice(0, 8000) : '',
          color: typeof e.color === 'string' && /^#[0-9a-f]{6}$/i.test(e.color) ? e.color.toLowerCase() : null,
          ...(readGuests(e.guests).length ? { guests: readGuests(e.guests) } : {}),
        })
      }
      return { type: 'calendar', events }
    }
    case 'player': {
      const bundleId = text(raw.bundleId)
      if (bundleId !== 'com.apple.Music' && bundleId !== 'com.spotify.client') return null
      return {
        type: 'player',
        bundleId,
        state: text(raw.state),
        title: text(raw.title),
        artist: text(raw.artist),
        album: text(raw.album),
        duration: Math.max(0, num(raw.duration) ?? 0),
        elapsed: Math.max(0, num(raw.elapsed) ?? 0),
        at: num(raw.at) ?? 0,
        trackId: typeof raw.trackId === 'string' && /^spotify:track:[A-Za-z0-9]{22}$/.test(raw.trackId) ? raw.trackId : '',
      }
    }
    case 'imageMissing':
      return typeof raw.key === 'string' && raw.key ? { type: 'imageMissing', key: raw.key } : null
    case 'mediaSent': {
      const id = num(raw.id)
      if (id === null || typeof raw.ok !== 'boolean') return null
      return { type: 'mediaSent', id, action: text(raw.action), ok: raw.ok, us: Math.max(0, num(raw.us) ?? 0) }
    }
    case 'hello':
    case 'battery':
    case 'volume':
    case 'brightness':
    case 'calendarAccess':
    case 'image': {
      const e = readEvent(raw)
      return e as HelperLine | null
    }
    default:
      return null
  }
}

/** The same check for an object already parsed (the fake source, a test). */
export function readEvent(raw: unknown): NotchyEvent | null {
  if (!isObj(raw)) return null
  switch (raw.type) {
    case 'hello': {
      const protocol = num(raw.protocol)
      if (protocol === null) return null
      const unavailable: Record<string, string> = {}
      if (isObj(raw.unavailable)) for (const [k, v] of Object.entries(raw.unavailable)) if (typeof v === 'string') unavailable[k] = text(v)
      return { type: 'hello', protocol, unavailable }
    }
    case 'battery': {
      const percent = num(raw.percent)
      if (typeof raw.present !== 'boolean' || percent === null) return null
      return {
        type: 'battery',
        present: raw.present,
        percent: Math.round(clamp(percent, 0, 100)),
        charging: raw.charging === true,
        pluggedIn: raw.pluggedIn === true,
        full: raw.full === true,
        lowPower: raw.lowPower === true,
        minutesToFull: minutes(raw.minutesToFull),
        minutesToEmpty: minutes(raw.minutesToEmpty),
      }
    }
    case 'volume': {
      const level = num(raw.level)
      if (level === null || typeof raw.muted !== 'boolean') return null
      return {
        type: 'volume',
        level: clamp01(level),
        muted: raw.muted,
        device: text(raw.device),
        transport: oneOf(raw.transport, TRANSPORTS, 'other'),
        settable: raw.settable !== false,
      }
    }
    case 'brightness': {
      const level = num(raw.level)
      if (typeof raw.available !== 'boolean') return null
      return { type: 'brightness', available: raw.available, level: level === null ? 0 : clamp01(level) }
    }
    case 'airpods': {
      if (raw.state !== 'connected' && raw.state !== 'disconnected') return null
      if (typeof raw.id !== 'string' || !raw.id) return null
      const b = isObj(raw.battery) ? raw.battery : {}
      const c = isObj(raw.charging) ? raw.charging : {}
      return {
        type: 'airpods',
        state: raw.state,
        name: text(raw.name),
        id: text(raw.id),
        model: oneOf(raw.model, MODELS, 'other'),
        productId: Math.max(0, Math.round(num(raw.productId) ?? 0)),
        battery: { left: pct(b.left), right: pct(b.right), case: pct(b.case), single: pct(b.single) },
        charging: { left: c.left === true, right: c.right === true, case: c.case === true, single: c.single === true },
        ...(raw.pop === true ? { pop: true } : {}),
        images: Array.isArray(raw.images) ? raw.images.filter((k): k is string => typeof k === 'string' && k.length > 0).slice(0, 8) : [],
      }
    }
    case 'image': {
      // The helper sends `png`; artwork (and the fake source) send `data` with a `mime`.
      const data = typeof raw.data === 'string' ? raw.data : typeof raw.png === 'string' ? raw.png : ''
      if (typeof raw.key !== 'string' || !raw.key || !data) return null
      if (data.length > MAX_IMAGE_B64 || !/^[A-Za-z0-9+/=]+$/.test(data)) return null
      const mime = typeof raw.mime === 'string' && /^image\/(png|jpeg|gif|webp|heic|tiff)$/.test(raw.mime) ? raw.mime : 'image/png'
      return { type: 'image', key: raw.key, data, mime, width: Math.max(0, Math.round(num(raw.width) ?? 0)), height: Math.max(0, Math.round(num(raw.height) ?? 0)) }
    }
    case 'meeting': {
      if (raw.next === null) return { type: 'meeting', next: null }
      const m = readMeeting(raw.next)
      return m ? { type: 'meeting', next: m } : null
    }
    case 'calendarAccess':
      return ACCESS.includes(raw.access as CalendarAccess) ? { type: 'calendarAccess', access: raw.access as CalendarAccess } : null
    case 'nowPlaying': {
      const source: NowPlayingSource = raw.source === 'applescript' ? 'applescript' : 'mediaremote'
      if (raw.track === null) return { type: 'nowPlaying', source, track: null }
      const t = readTrack(raw.track)
      return t ? { type: 'nowPlaying', source, track: t } : null
    }
    case 'hudKey':
      return HUD_KEYS.includes(raw.key as HudKey) ? { type: 'hudKey', key: raw.key as HudKey, fine: raw.fine === true } : null
    case 'airdrop': {
      const states = ['sending', 'sent', 'cancelled', 'failed', 'unavailable', 'received']
      if (!states.includes(raw.state as string)) return null
      return {
        type: 'airdrop', state: raw.state as AirDropEvent['state'], name: text(raw.name), count: Math.max(0, Math.round(num(raw.count) ?? 0)),
        ...(typeof raw.path === 'string' && raw.path.startsWith('/') ? { path: raw.path.slice(0, 4096) } : {}),
      }
    }
    case 'lyrics': {
      if (typeof raw.trackKey !== 'string' || !['ready', 'none', 'error'].includes(raw.state as string)) return null
      const lines: LyricLine[] = Array.isArray(raw.lines)
        ? raw.lines.flatMap(l => (isObj(l) && num(l.at) !== null && typeof l.text === 'string' ? [{ at: Math.max(0, num(l.at)!), text: text(l.text) }] : [])).slice(0, 2000)
        : []
      const c = isObj(raw.colors) ? raw.colors : null
      const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null)
      const colors = c && hex(c.background) && hex(c.text) && hex(c.highlight) ? { background: hex(c.background)!, text: hex(c.text)!, highlight: hex(c.highlight)! } : null
      return { type: 'lyrics', trackKey: raw.trackKey, state: raw.state as LyricsEvent['state'], lines, colors }
    }
    default:
      return null
  }
}

function readMeeting(raw: unknown): Meeting | null {
  if (!isObj(raw)) return null
  const start = num(raw.start), end = num(raw.end)
  if (typeof raw.id !== 'string' || start === null || end === null) return null
  const link = typeof raw.link === 'string' && /^https:\/\//i.test(raw.link) ? raw.link.slice(0, 2000) : null
  return {
    id: raw.id,
    title: text(raw.title),
    start,
    end: Math.max(start, end),
    link,
    provider: link ? oneOf(raw.provider, PROVIDERS, 'other') : null,
    color: typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color.toLowerCase() : null,
    ...(readGuests(raw.guests).length ? { guests: readGuests(raw.guests) } : {}),
  }
}

function readTrack(raw: unknown): Track | null {
  if (!isObj(raw)) return null
  const title = text(raw.title)
  if (!title) return null
  const bundleId = text(raw.bundleId)
  return {
    title,
    artist: text(raw.artist),
    album: text(raw.album),
    duration: Math.max(0, num(raw.duration) ?? 0),
    elapsed: Math.max(0, num(raw.elapsed) ?? 0),
    at: num(raw.at) ?? 0,
    playing: raw.playing === true,
    bundleId,
    app: musicAppOf(bundleId, raw.app),
    artwork: typeof raw.artwork === 'string' && raw.artwork ? raw.artwork : null,
  }
}

/** Which look the player takes. The bundle id wins; the helper's own guess is used only when there is none. */
export function musicAppOf(bundleId: string, hint?: unknown): MusicApp {
  if (bundleId === 'com.spotify.client') return 'spotify'
  if (bundleId === 'com.apple.Music' || bundleId === 'com.apple.iTunes') return 'music'
  if (!bundleId && (hint === 'spotify' || hint === 'music')) return hint
  return 'other'
}

// ── STATE ─────────────────────────────────────────────────────────────────

/** The latest of each kind. What a late window draws from; what main logs as a one-line summary. */
export interface NotchyState {
  helper: 'starting' | 'running' | 'stopped'
  unavailable: Record<string, string>
  battery: BatteryEvent | null
  volume: VolumeEvent | null
  brightness: BrightnessEvent | null
  /** Connected devices only, by id. */
  airpods: Record<string, AirPodsEvent>
  meeting: Meeting | null
  calendarAccess: CalendarAccess | null
  nowPlaying: NowPlayingEvent | null
  /** Lyrics for the track playing (Spotify), or null. */
  lyrics: LyricsEvent | null
  /** Image keys already received (the pictures themselves live in the renderer's cache, not in every snapshot). */
  imageKeys: string[]
  /** Main's last read of the player (shuffle; the queue for `trackKey`'s song). Absent until read. */
  player?: { shuffle: boolean | null; queue: { title: string; artist: string }[] | null; trackKey: string }
}

export const EMPTY_NOTCHY_STATE: NotchyState = {
  helper: 'starting',
  unavailable: {},
  battery: null,
  volume: null,
  brightness: null,
  airpods: {},
  meeting: null,
  calendarAccess: null,
  nowPlaying: null,
  lyrics: null,
  imageKeys: [],
}

/** Fold one event into the state. Pure; returns the same object when nothing changed. */
export function reduceNotchy(s: NotchyState, e: NotchyEvent): NotchyState {
  switch (e.type) {
    case 'hello': return { ...s, helper: 'running', unavailable: e.unavailable }
    case 'battery': return { ...s, battery: e }
    case 'volume': return { ...s, volume: e }
    case 'brightness': return { ...s, brightness: e }
    case 'airpods': {
      const airpods = { ...s.airpods }
      if (e.state === 'connected') airpods[e.id] = e
      else delete airpods[e.id]
      return { ...s, airpods }
    }
    case 'image': return s.imageKeys.includes(e.key) ? s : { ...s, imageKeys: [...s.imageKeys, e.key] }
    case 'meeting': return { ...s, meeting: e.next }
    case 'calendarAccess': return { ...s, calendarAccess: e.access }
    case 'nowPlaying': return { ...s, nowPlaying: e }
    case 'hudKey': return s
    case 'lyrics': return { ...s, lyrics: e }
    case 'airdrop': return s
  }
}

/**
 * The line main logs for an event: what kind, and numbers only. Titles, names, artists and links stay out of
 * notchy.log (it travels in bug reports).
 */
export function describeForLog(e: NotchyEvent): Record<string, unknown> {
  switch (e.type) {
    case 'hello': return { type: e.type, protocol: e.protocol, unavailable: Object.keys(e.unavailable) }
    case 'battery': return { type: e.type, present: e.present, percent: e.percent, charging: e.charging, pluggedIn: e.pluggedIn, full: e.full, lowPower: e.lowPower }
    case 'volume': return { type: e.type, level: Math.round(e.level * 100) / 100, muted: e.muted, transport: e.transport, settable: e.settable }
    case 'brightness': return { type: e.type, available: e.available, level: Math.round(e.level * 100) / 100 }
    case 'airpods': return { type: e.type, state: e.state, pop: !!e.pop, model: e.model, productId: e.productId, battery: e.battery, charging: e.charging, images: e.images.length }
    case 'image': return { type: e.type, key: e.key.startsWith('art:') ? 'art' : e.key, mime: e.mime, width: e.width, height: e.height, bytes: Math.round(e.data.length * 0.75) }
    case 'meeting': return e.next
      ? { type: e.type, inMin: Math.round((e.next.start - Date.now()) / 60000), provider: e.next.provider, hasLink: !!e.next.link }
      : { type: e.type, next: null }
    case 'calendarAccess': return { type: e.type, access: e.access }
    case 'nowPlaying': return e.track
      ? { type: e.type, source: e.source, app: e.track.app, playing: e.track.playing, duration: Math.round(e.track.duration), artwork: !!e.track.artwork }
      : { type: e.type, source: e.source, track: null }
    case 'hudKey': return { type: e.type, key: e.key, fine: e.fine }
    case 'lyrics': return { type: e.type, state: e.state, lines: e.lines.length, colors: !!e.colors }
    case 'airdrop': return { type: e.type, state: e.state, count: e.count }
  }
}

// ── A FAKE SOURCE FOR THE SCREENS (dev only) ───────────────────────────────

/**
 * Invented sample events, one of each kind, for building the screens before the helper runs (and for the e2e
 * harness). Every name and title is invented (CLAUDE.md, "Every example that ships is invented").
 */
export function sampleNotchyEvents(now: number): NotchyEvent[] {
  return [
    { type: 'hello', protocol: NOTCHY_PROTOCOL, unavailable: {} },
    { type: 'battery', present: true, percent: 64, charging: true, pluggedIn: true, full: false, lowPower: false, minutesToFull: 48, minutesToEmpty: null },
    { type: 'volume', level: 0.5, muted: false, device: 'MacBook Pro Speakers', transport: 'builtin', settable: true },
    { type: 'brightness', available: true, level: 0.7 },
    {
      type: 'airpods', state: 'connected', name: 'AirPods Pro', id: 'sample-airpods', model: 'airpods-pro', productId: 0x2014,
      battery: { left: 88, right: 86, case: 54, single: null }, charging: { left: false, right: false, case: true, single: false }, images: [], pop: true,
    },
    { type: 'calendarAccess', access: 'granted' },
    {
      type: 'meeting',
      next: { id: 'sample-meeting', title: 'Design review', start: now + 4 * 60_000, end: now + 34 * 60_000, link: 'https://meet.google.com/abc-defg-hij', provider: 'meet', color: '#2e5697' },
    },
    {
      type: 'nowPlaying', source: 'mediaremote',
      track: { title: 'Paper Lanterns', artist: 'The Quiet Hours', album: 'Low Tide', duration: 214, elapsed: 61, at: now, playing: true, bundleId: 'com.spotify.client', app: 'spotify', artwork: null },
    },
  ]
}

// ── small readers ─────────────────────────────────────────────────────────

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}
function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}
function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}
export function clamp01(n: number): number {
  return Number.isFinite(n) ? clamp(n, 0, 1) : 0
}
function text(v: unknown): string {
  return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, MAX_TEXT) : ''
}
function pct(v: unknown): number | null {
  const n = num(v)
  return n === null || n < 0 ? null : Math.round(clamp(n, 0, 100))
}
function minutes(v: unknown): number | null {
  const n = num(v)
  return n === null || n < 0 ? null : Math.round(n)
}
function oneOf<T extends string>(v: unknown, list: readonly T[], fallback: T): T {
  return list.includes(v as T) ? (v as T) : fallback
}
