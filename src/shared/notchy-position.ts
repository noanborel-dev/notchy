// Where the song really is, for Notchy's lyrics and bar (2026-11-15). Owner: "sometimes the lyrics were way too early or
// way too late, completely off."
//
// CAUSE, measured on his Mac 2026-11-15 (Spotify, MediaRemote through mediaremote-adapter `get --micros`, against
// Spotify's own AppleScript `player position` read in the same second):
//   new track "Missing - Todd Terry Club Mix": MediaRemote elapsed 0.0 at a timestamp 9.38 s old → 9.38 s; Spotify 3.83 s
//   3 s later:                                  MediaRemote → 17.68 s;                                 Spotify 11.72 s
//   next track "Saving Up", ~30 s in:            MediaRemote 49.23 s;                                   Spotify 45.07 s
// MediaRemote's Spotify timestamp is stale by 4–6 s for the whole song (and is only refreshed on a pause or seek), so
// every line lit 4–6 s late; on another song the stale value can run the other way. Spotify's and Music's own
// `player position` is exact to the millisecond. So main reads it (a RUNNING app only, System Events first — CLAUDE.md)
// after each new song, play, seek or jump, and keeps the difference as an offset for that song (MediaRemote's later
// reports of the same song are corrected by it, so they cannot drag the clock back).
//
// PURE. notchy-position.test.ts.

import type { Track } from './notchy-events'
import type { MusicApp } from './now-playing'
import { positionMs } from './notchy-lyrics'
import { trackKey } from './notchy-nowplaying'

const SEP = '\u001f'

/** The song's name and the exact position, from a RUNNING app (asked only after PROCS_SCRIPT named it). */
export function positionScript(app: MusicApp): string {
  return `set sep to (ASCII character 31)
tell application "${app}"
  return (name of current track) & sep & ((player position) as text) & sep & ((player state) as text)
end tell`
}

export interface PositionRead { title: string; seconds: number; playing: boolean }

/** positionScript's answer, or null. A comma decimal (some locales print "12,5") is read too. */
export function parsePositionRead(stdout: string): PositionRead | null {
  const [title, pos, state] = stdout.replace(/\r?\n$/, '').split(SEP)
  const seconds = Number(String(pos ?? '').trim().replace(',', '.'))
  if (!title || !title.trim() || !Number.isFinite(seconds) || seconds < 0) return null
  return { title: title.trim(), seconds, playing: /playing/i.test(state ?? '') }
}

/** The correction for one song: seconds to add to what MediaRemote says. */
export interface PositionSync { key: string; offsetS: number }

/** Under this the two clocks agree (osascript's own run time is ~0.1–0.2 s). */
export const SYNC_NOISE_S = 0.25

/**
 * The offset from a read of the player, against the track as MediaRemote reported it (uncorrected), or null when the
 * read is of another song. `readAt`: ms since 1970 when the read was true (the middle of the osascript call).
 */
export function syncFromRead(raw: Track, read: PositionRead, readAt: number): PositionSync | null {
  if (read.title !== raw.title.trim()) return null
  const predicted = positionMs({ ...raw, playing: raw.playing || read.playing }, readAt) / 1000
  const off = read.seconds - predicted
  return { key: trackKey(raw), offsetS: Math.abs(off) < SYNC_NOISE_S ? 0 : off }
}

/** MediaRemote's track with the song's correction applied (same song only). */
export function withSync(raw: Track, s: PositionSync | null): Track {
  if (!s || !s.offsetS || s.key !== trackKey(raw)) return raw
  // Playing: move the moment the reading was true (MediaRemote's stale timestamp is the error), so a song that just
  // started (elapsed 0) is corrected too. Paused: the position itself.
  if (raw.playing && raw.at > 0) return { ...raw, at: Math.round(raw.at - s.offsetS * 1000) }
  const elapsed = Math.max(0, raw.elapsed + s.offsetS)
  return { ...raw, elapsed: raw.duration > 0 ? Math.min(raw.duration, elapsed) : elapsed }
}

/** Is a new read worth asking for: another song, play started, or the position jumped (a seek, a skip back). */
export function wantsResync(prev: Track | null, next: Track | null): boolean {
  if (!next || (next.app !== 'spotify' && next.app !== 'music')) return false
  // A pause is read too (2026-11-15): MediaRemote's paused report is fresh, and the read settles the paused place.
  if (!next.playing) return !!prev && prev.playing && trackKey(prev) === trackKey(next)
  if (!prev || trackKey(prev) !== trackKey(next) || !prev.playing) return true
  const expected = prev.elapsed + (next.at - prev.at) / 1000
  return Math.abs(expected - next.elapsed) > 1.5
}

/**
 * A correction this big is checked by a second read before it is applied (2026-11-15, owner: a song "off by literally
 * like 15 seconds"): a read taken across a skip or a buffering stall must not shift a whole song. Returns the offset to
 * apply: the second read's when the two agree within CONFIRM_AGREE_S, else null (keep the old one, read again later).
 */
export const CONFIRM_ABOVE_S = 3
export const CONFIRM_AGREE_S = 1
export function needsConfirm(s: PositionSync): boolean { return Math.abs(s.offsetS) > CONFIRM_ABOVE_S }
export function confirmed(first: PositionSync, second: PositionSync | null): PositionSync | null {
  if (!second || second.key !== first.key) return null
  return Math.abs(second.offsetS - first.offsetS) <= CONFIRM_AGREE_S ? second : null
}

/**
 * The self-check while lyrics show (2026-11-15): no line within LYRICS_RANGE_MS of where the clock says the song is.
 * Main re-reads the player's position when this holds for more than OUT_OF_RANGE_MS while playing.
 */
export const LYRICS_RANGE_MS = 10_000
export const OUT_OF_RANGE_MS = 5_000
export function lyricsOutOfRange(lines: readonly { at: number }[], ms: number): boolean {
  if (!lines.length) return false
  let lo = 0, hi = lines.length - 1
  while (lo < hi) { const mid = (lo + hi) >> 1; if (lines[mid].at < ms) lo = mid + 1; else hi = mid }
  const near = Math.min(Math.abs(lines[lo].at - ms), lo > 0 ? Math.abs(lines[lo - 1].at - ms) : Infinity)
  return near > LYRICS_RANGE_MS
}

/**
 * Does the song's correction still hold for this report (2026-11-15, owner: on pause the lyrics went to the right line
 * "then shoot back to whatever line it decided", and stayed wrong after play; the bar's seek "doesn't really work")?
 * MediaRemote refreshes its Spotify reading on a pause, a play and a seek, so after any of those the old offset is
 * stale: applied to a now-correct reading it moved the song by the old error (a paused 60 s with a -5 s offset drew 55 s).
 * Only an ordinary report of the same song, same play state, no jump keeps it; anything else drops it and reads again.
 */
export function keepsSync(prev: Track | null, next: Track): boolean {
  if (!prev || trackKey(prev) !== trackKey(next) || prev.playing !== next.playing) return false
  if (!next.playing) return Math.abs(prev.elapsed - next.elapsed) <= 0.5
  const expected = prev.elapsed + (next.at - prev.at) / 1000
  return Math.abs(expected - next.elapsed) <= 1.5
}

/** A seek sent from the bar: until the player confirms it (or SEEK_HOLD_MS passes), the song stays where it was put. */
export interface SeekHold { key: string; seconds: number; at: number }
export const SEEK_HOLD_MS = 2_500
/** Within this of the target, a report confirms the seek and the hold ends. */
export const SEEK_CONFIRM_S = 2

/**
 * A report while a seek is held: the held position (a stale report from before the seek must not pull the knob back),
 * or the report itself once it confirms or the hold has run out (then `done`). PURE.
 */
export function heldSeek(t: Track, hold: SeekHold | null, now: number): { track: Track; done: boolean } {
  if (!hold || hold.key !== trackKey(t) || now - hold.at > SEEK_HOLD_MS) return { track: t, done: !!hold }
  if (Math.abs(positionMs(t, now) / 1000 - (hold.seconds + (t.playing ? (now - hold.at) / 1000 : 0))) <= SEEK_CONFIRM_S) return { track: t, done: true }
  return { track: { ...t, elapsed: hold.seconds, at: hold.at }, done: false }
}

/**
 * The index an action from the notch may carry (2026-11-16, owner: "the tab to address the song still doesn't work").
 * Main capped every index at 120 (list rows), and the bar's `seek` sends SECONDS: any drag past 2:00 arrived with no
 * index and was logged "Notchy action not wired yet". A seek may carry any second up to MAX_SEEK_S; the rest keep 120.
 */
export const MAX_ACTION_INDEX = 120
export const MAX_SEEK_S = 6 * 60 * 60
export function actionIndex(action: unknown, index: unknown): number | undefined {
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) return undefined
  return index <= (action === 'seek' ? MAX_SEEK_S : MAX_ACTION_INDEX) ? index : undefined
}

/**
 * While lyrics show and the song plays, the player's own position is read again this often (2026-11-16, owner: "some
 * of the songs are off by a couple seconds. Try and keep it as accurate as possible"). Until then a song was read only
 * at a new song, a play, a seek or a jump of more than 1.5 s, so MediaRemote's clock could wander up to 1.5 s (and
 * ±10 s before the out-of-range check) unseen; his log shows corrections of 1.2 s and 2.7 s mid-song. One osascript
 * read (~0.1–0.2 s, its midpoint taken as the moment) every 8 s keeps the lit line within the read's own noise
 * (SYNC_NOISE_S, 0.25 s).
 */
export const PERIODIC_READ_MS = 8_000
export function periodicReadDue(now: number, lastRead: number): boolean {
  return now - lastRead >= PERIODIC_READ_MS
}
