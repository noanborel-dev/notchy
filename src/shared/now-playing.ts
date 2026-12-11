// What is playing, for Notchy's setup screen ("Press play.", 2026-11-12), read over AppleScript from Spotify or Music.
//
// A FALLBACK, and only asked while that screen is up (once every 1.5 s, then never again): the real source is the
// native helper's event stream (docs/superpowers/specs/2026-11-11-notchy-design.md §3A, mediaremote-adapter), which
// calls main's noteNotchyMoment as songs change. Until it lands, and wherever it is closed, this works alone — the
// spec asks for exactly that ("the fallback must work alone").
//
// Checks the System Events process list before addressing an app (CLAUDE.md: `tell application "Music"` LAUNCHES it).
// Only PLAY may launch Music, because the person pressed play.

import type { NotchyMoment } from './notchy-wow'

const SEP = '\u001f'

// One script per app, run only for an app that is RUNNING (so installed): osascript compiles a whole script before it
// runs, and `tell application "Spotify"` with Spotify's own words does not compile on a Mac without Spotify — one
// combined script failed there for Music too (review, 2026-11-12).
export const PROCS_SCRIPT = 'tell application "System Events" to return name of every process whose name is "Spotify" or name is "Music"'

export type MusicApp = 'Spotify' | 'Music'

/** The apps from PROCS_SCRIPT's answer ("Spotify, Music"), Spotify first. */
export function runningMusicApps(stdout: string): MusicApp[] {
  const names = stdout.split(',').map((n) => n.trim())
  return (['Spotify', 'Music'] as const).filter((a) => names.includes(a))
}

/** What one RUNNING app is playing. Never launches it: only asked after PROCS_SCRIPT named it. */
export function nowPlayingScript(app: MusicApp): string {
  return `set sep to (ASCII character 31)
tell application "${app}"
  if player state is playing then return "${app}" & sep & (name of current track) & sep & (artist of current track)
end tell
return ""`
}

/** Null when nothing plays or the read is not a track. */
export function parseNowPlaying(stdout: string): Extract<NotchyMoment, { kind: 'nowPlaying' }> | null {
  const [app, title, artist] = stdout.replace(/\r?\n$/, '').split(SEP)
  if ((app !== 'Spotify' && app !== 'Music') || !title || !title.trim()) return null
  return { kind: 'nowPlaying', app, title: title.trim(), ...(artist && artist.trim() ? { artist: artist.trim() } : {}), playing: true }
}

/**
 * Press play: Spotify when it is open, else Music (which this may open — the person asked for music, and Music is on
 * every Mac). The music-app choice in Settings → Notchy (the screens session) will pick it instead once it exists.
 */
export function playScript(running: readonly MusicApp[]): string {
  return `tell application "${running.includes('Spotify') ? 'Spotify' : 'Music'}" to play`
}

/** The player buttons Notchy's music card and Home send (notchy-painter.ts NOTCHY_ACTIONS). */
export type MediaAction = 'play-pause' | 'next' | 'previous'

/**
 * mediaremote-adapter's `send <n>` (its MRCommand numbers: 2 toggle play/pause, 4 next, 5 previous). The first route:
 * it reaches whatever app is playing, Spotify, Music, a browser tab. Owner's live try, 2026-11-13: the card's buttons
 * logged "Notchy action" and did nothing — nothing was wired to them.
 */
export const MEDIA_REMOTE_COMMAND: Record<MediaAction, number> = { 'play-pause': 2, next: 4, previous: 5 }

/** The fallback when MediaRemote is closed to us: AppleScript to a RUNNING Spotify or Music only (never launches it). */
export function mediaScript(running: readonly MusicApp[], a: MediaAction): string | null {
  if (!running.length) return null
  const app = running.includes('Spotify') ? 'Spotify' : 'Music'
  const verb = a === 'play-pause' ? 'playpause' : a === 'next' ? 'next track' : 'previous track'
  return `tell application "${app}" to ${verb}`
}

/** Seek in a RUNNING Spotify or Music (the last fallback for the music card's bar); null when neither runs. */
export function seekScript(running: readonly MusicApp[], seconds: number): string | null {
  if (!running.length || !Number.isFinite(seconds) || seconds < 0) return null
  const app = running.includes('Spotify') ? 'Spotify' : 'Music'
  return `tell application "${app}" to set player position to ${Math.round(seconds * 10) / 10}`
}

/**
 * At launch, the song a RUNNING Spotify or Music holds, paused or playing (owner, 2026-11-13: it showed a Chrome video
 * because nothing had played since the app started). Never launches the app: only asked of one PROCS_SCRIPT named.
 * Spotify reports duration in ms, Music in seconds; both report the position in seconds.
 */
export function seedScript(app: MusicApp): string {
  return `set sep to (ASCII character 31)
tell application "${app}"
  if player state is stopped then return ""
  set t to current track
  return (player state as text) & sep & (name of t) & sep & (artist of t) & sep & (album of t) & sep & (duration of t) & sep & (player position)
end tell`
}

/** The seed's answer as a track's fields, or null. PURE. */
export function parseSeed(app: MusicApp, out: string): { title: string; artist: string; album: string; duration: number; elapsed: number; playing: boolean } | null {
  const p = out.replace(/\n$/, '').split('\u001f')
  if (p.length < 6 || !p[1].trim()) return null
  const dur = Number(p[4].replace(',', '.')) || 0
  return {
    playing: p[0].trim() === 'playing',
    title: p[1].trim(),
    artist: p[2].trim(),
    album: p[3].trim(),
    duration: app === 'Spotify' ? dur / 1000 : dur,
    elapsed: Number(p[5].replace(',', '.')) || 0,
  }
}

/**
 * A player button for the app the card SHOWS, by name, so the press can never reach a browser or a video (owner,
 * 2026-11-13: "when you press play on Spotify… it would also play other random videos"). MediaRemote's commands go to
 * whatever macOS last saw playing, a browser tab included; Notchy is Spotify/Music only, so the button is too. Only a
 * RUNNING app (checked with PROCS_SCRIPT first): null when it is not running. PURE.
 */
export function mediaScriptFor(running: readonly MusicApp[], shown: 'spotify' | 'music', a: MediaAction): string | null {
  const app: MusicApp = shown === 'spotify' ? 'Spotify' : 'Music'
  if (!running.includes(app)) return null
  const verb = a === 'play-pause' ? 'playpause' : a === 'next' ? 'next track' : 'previous track'
  return `tell application "${app}" to ${verb}`
}

/** What the music card can read of the player beyond the song (owner, 2026-11-14): shuffle and the songs up next. */
export interface PlayerExtras {
  /** Null when the app did not say. */
  shuffle: boolean | null
  /** The songs after this one, in order; null when the app does not share them (Spotify's AppleScript has no queue). */
  queue: { title: string; artist: string }[] | null
}

/** Up to this many songs up next are read (the queue view shows them all; more would not fit the card). */
export const QUEUE_READ = 5

/**
 * Shuffle and, for Music, the next songs of the playlist playing — read from a RUNNING app only (asked after
 * PROCS_SCRIPT named it, so it never launches). Spotify's dictionary has \`shuffling\` but no queue. Music's up-next
 * list is not scriptable either; its playlist after the current track IS what plays next when shuffle is off, so only
 * then is it read. `toggle` flips shuffle first (the card's Shuffle button). First line: the shuffle state; then one
 * line per song, title and artist split by the unit separator.
 */
export function playerExtrasScript(app: MusicApp, toggle = false): string {
  if (app === 'Spotify') {
    return `tell application "Spotify"
${toggle ? '  set shuffling to not shuffling\n' : ''}  return (shuffling as text)
end tell`
  }
  return `set sep to (ASCII character 31)
set nl to (ASCII character 10)
tell application "Music"
${toggle ? '  set shuffle enabled to not shuffle enabled\n' : ''}  set out to (shuffle enabled as text)
  try
    if not shuffle enabled then
      set p to current playlist
      set i to index of current track
      set n to count of tracks of p
      set e to i + ${QUEUE_READ}
      if e > n then set e to n
      repeat with k from (i + 1) to e
        set t to track k of p
        set out to out & nl & (name of t) & sep & (artist of t)
      end repeat
    end if
  end try
  return out
end tell`
}

/** playerExtrasScript's answer. Spotify never has a queue; Music's is null while shuffle is on (not knowable). PURE. */
export function parsePlayerExtras(app: MusicApp, out: string): PlayerExtras {
  const lines = out.replace(/\r/g, '').replace(/\n+$/, '').split('\n')
  const first = (lines[0] ?? '').trim()
  const shuffle = first === 'true' ? true : first === 'false' ? false : null
  if (app === 'Spotify' || shuffle !== false) return { shuffle, queue: null }
  const queue = lines.slice(1).map((l) => l.split(SEP)).filter((p) => p[0] && p[0].trim()).slice(0, QUEUE_READ).map((p) => ({ title: p[0].trim(), artist: (p[1] ?? '').trim() }))
  return { shuffle, queue }
}

/** One running app's player state (ask only after PROCS_SCRIPT lists it — `tell application` launches an app). */
export function playerStateScript(app: MusicApp): string {
  return `tell application "${app}" to return (player state as text)`
}
/** PlayerStateScript's answer → playing? ("playing", "paused", "stopped"; "kPSP" from an old Spotify). */
export function isPlayingState(stdout: string): boolean {
  const s = stdout.trim().toLowerCase()
  return s === 'playing' || s === 'kpsp'
}

/**
 * A player button for a RUNNING app in ONE osascript (2026-11-15, owner: "when you click next or the previous song, it
 * takes a couple of seconds"). The old path spawned two in a row — the System Events check, then the command — and one
 * osascript costs 0.24–1.16 s to spawn here (measured, `osascript -e 'return 1'`), the check alone 0.60–0.71 s. Still
 * never launches the app: the app's own words are compiled by `run script` only after System Events says it runs (a
 * `tell application` compiled up front can start an app to read its dictionary).
 */
export function guardedMediaScript(shown: 'spotify' | 'music', a: MediaAction): string {
  const app: MusicApp = shown === 'spotify' ? 'Spotify' : 'Music'
  const verb = a === 'play-pause' ? 'playpause' : a === 'next' ? 'next track' : 'previous track'
  return `tell application "System Events" to set running_ to (exists process "${app}")
if running_ then run script "tell application \\"${app}\\" to ${verb}"
return running_ as text`
}
