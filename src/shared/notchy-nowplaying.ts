// What is playing, for Notchy's music card (2026-11-12). Spec §3A ("Now playing").
//
// TWO ROUTES. macOS 15.4 closed the MediaRemote framework to ordinary apps; /usr/bin/perl is still entitled to it, and
// mediaremote-adapter (BSD-3, vendored in native/notchy-kit/vendor, credited in THIRD_PARTY_LICENSES.md) loads a small
// framework into perl that prints every change. main/notchy/now-playing.ts runs its `test` at start and, when that
// passes, `stream --debounce=200 --no-artwork --micros`; artwork is fetched with one `get` per track change, never
// streamed. Apple may close the perl route one day, so the fallback must work alone: Music's and Spotify's own
// distributed notifications, which native/notchy-kit forwards as `player` lines (no Automation prompt, no polling;
// only those two players, and nothing until the next track change after Notchy starts).
//
// THE STREAM (README of mediaremote-adapter at 14eed938, "stream"): one JSON object per line,
//   {"type":"data","diff":false,"payload":{…every key…}}  — the whole state; an empty payload means nothing plays
//   {"type":"data","diff":true,"payload":{…changed keys…}} — merged into the last state; a key set to null is gone
// With --micros: durationMicros, elapsedTimeMicros, timestampEpochMicros replace duration, elapsedTime, timestamp.
//
// PURE: notchy-nowplaying.test.ts.

import { musicAppOf, type PlayerLine, type Track } from './notchy-events'

export type AdapterPayload = Record<string, unknown>

/** One stream line folded into the last payload. Returns the payload unchanged for a line that is not data. */
export function mergeStreamLine(prev: AdapterPayload, line: string): AdapterPayload {
  const s = line.trim()
  if (!s.startsWith('{')) return prev
  let raw: unknown
  try { raw = JSON.parse(s) } catch { return prev }
  if (typeof raw !== 'object' || raw === null) return prev
  const o = raw as Record<string, unknown>
  if (o.type !== 'data' || typeof o.payload !== 'object' || o.payload === null || Array.isArray(o.payload)) return prev
  const payload = o.payload as Record<string, unknown>
  if (o.diff !== true) return { ...payload }
  const next: AdapterPayload = { ...prev }
  for (const [k, v] of Object.entries(payload)) {
    if (v === null) delete next[k]
    else next[k] = v
  }
  return next
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim().slice(0, 300) : ''
}
function n(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** The adapter's state → a Track, or null when nothing plays (empty payload, or no title). */
export function trackFromPayload(p: AdapterPayload, artwork: string | null = null): Track | null {
  const title = str(p.title)
  if (!title) return null
  // A web page playing in a browser reports the browser as its parent; the browser is what the user sees.
  const bundleId = str(p.parentApplicationBundleIdentifier) || str(p.bundleIdentifier)
  const durationMicros = n(p.durationMicros)
  const elapsedMicros = n(p.elapsedTimeMicros)
  const atMicros = n(p.timestampEpochMicros)
  return {
    title,
    artist: str(p.artist),
    album: str(p.album),
    duration: durationMicros !== null ? Math.max(0, durationMicros / 1e6) : Math.max(0, n(p.duration) ?? 0),
    elapsed: elapsedMicros !== null ? Math.max(0, elapsedMicros / 1e6) : Math.max(0, n(p.elapsedTime) ?? 0),
    at: atMicros !== null ? Math.round(atMicros / 1000) : 0,
    playing: p.playing === true,
    bundleId,
    app: musicAppOf(bundleId),
    artwork,
  }
}

/** The fallback's line → a Track (null once the player stopped). */
export function trackFromPlayer(l: PlayerLine): Track | null {
  if (!l.title || /^stopped$/i.test(l.state)) return null
  return {
    title: l.title,
    artist: l.artist,
    album: l.album,
    duration: l.duration,
    elapsed: l.elapsed,
    at: l.at,
    playing: /^playing$/i.test(l.state),
    bundleId: l.bundleId,
    app: musicAppOf(l.bundleId),
    artwork: null,
  }
}

/** What makes a track "another track" (new artwork, a new card): never the position or play state. */
export function trackKey(t: Track | null): string {
  return t ? `${t.bundleId}\u0000${t.title}\u0000${t.artist}\u0000${t.album}` : ''
}

/** A change worth an event: another track, play/pause, or a jump in position (not the clock moving on). */
export function trackChanged(a: Track | null, b: Track | null): boolean {
  if (!a || !b) return a !== b
  if (trackKey(a) !== trackKey(b) || !!a.changing !== !!b.changing || a.playing !== b.playing || a.duration !== b.duration || a.artwork !== b.artwork) return true
  // Where the track would be now if it kept playing from a, against where b says it is. A second of slack covers
  // rounding in the player's own timestamps.
  const expected = a.playing ? a.elapsed + (b.at - a.at) / 1000 : a.elapsed
  return Math.abs(expected - b.elapsed) > 1.5
}

/** The artwork from one `get` (with artwork) — base64 and its type — or null. */
export function artworkFrom(getOutput: string): { data: string; mime: string } | null {
  let raw: unknown
  try { raw = JSON.parse(getOutput.trim()) } catch { return null }
  if (typeof raw !== 'object' || raw === null) return null
  const o = raw as Record<string, unknown>
  const data = typeof o.artworkData === 'string' ? o.artworkData.replace(/\s+/g, '') : ''
  if (!data || data.length > 4_000_000 || !/^[A-Za-z0-9+/=]+$/.test(data)) return null
  const mime = typeof o.artworkMimeType === 'string' && /^image\/[a-z0-9.+-]+$/i.test(o.artworkMimeType) ? o.artworkMimeType.toLowerCase() : 'image/jpeg'
  return { data, mime }
}

/**
 * Music only (owner, 2026-11-13: "when a video on YouTube or something plays it shows that rather than just still
 * showing Spotify, it should always put Spotify", then "It should always prioritize Spotify, always keep Spotify only").
 * MediaRemote reports whatever played last, a browser tab included; Notchy shows Spotify or Music and nothing else. A
 * browser or video ('other') never takes the card: the last music-app song stays, shown paused, so Play brings it back;
 * with no music-app song yet, there is no player at all. Nothing playing likewise keeps the last song, paused. PURE.
 */
export function musicFirst(prev: Track | null, next: Track | null): Track | null {
  const prevIsMusic = !!prev && prev.app !== 'other'
  if (next && next.app !== 'other') return next
  if (!prevIsMusic) return null
  return prev!.playing ? { ...prev!, playing: false } : prev
}

/** A browser or video playing (MediaRemote's 'other' app): the side bubble shows it, the card never does. */
export interface OtherPlaying { /** Its `image` key, when MediaRemote gave artwork; null → the bubble draws a play glyph. */ artwork: string | null }

/**
 * What the notch keeps when MediaRemote's now-playing changes (2026-11-15, owner: the music bubble vanished while YouTube
 * played). MediaRemote reports whatever played LAST, so a YouTube tab starting hides Spotify even while Spotify still
 * plays; musicFirst then showed the song paused and the bubble (shown only while playing) went. Now:
 * - a music-app track: it, as before;
 * - a browser/video: the last music-app song stays on the card, still PLAYING when `musicAppPlaying` (main asked that
 *   app, AppleScript after the System Events check) says so, paused when it says not, unchanged while unknown (null —
 *   the check is in flight; no flicker). The browser itself is `other` while it plays, for the bubble alone;
 * - nothing: musicFirst's rule (the song stays, paused).
 * PURE.
 */
export function pickNowPlaying(prev: Track | null, next: Track | null, musicAppPlaying: boolean | null): { track: Track | null; other: OtherPlaying | null } {
  if (!next || next.app !== 'other') return { track: musicFirst(prev, next), other: null }
  const other = next.playing ? { artwork: next.artwork } : null
  if (!prev || prev.app === 'other') return { track: null, other }
  if (musicAppPlaying === null) return { track: prev, other }
  return { track: prev.playing === musicAppPlaying ? prev : { ...prev, playing: musicAppPlaying }, other }
}
