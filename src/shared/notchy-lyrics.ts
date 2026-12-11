// Lyrics for Notchy's music card (2026-11-13). Owner's pick on the notch the same day: LRCLIB, over Spotify's private
// web player API (which the coding assistant's safety check refused) and over no lyrics. docs/engineering/notchy-lyrics.md;
// privacy: docs/LEGAL.md L88. Pure: the request, the answer, LRC, the lit line, the song's colour. notchy-lyrics.test.ts.
//
// LRCLIB (lrclib.net) is a free, public, community lyrics database built for apps: no key, no sign-in. One request per
// track: GET /api/get?track_name&artist_name&album_name&duration (seconds; it matches within ±2 s) → 200
// { id, trackName, artistName, albumName, duration, instrumental, plainLyrics, syncedLyrics } or 404. syncedLyrics is
// LRC: "[mm:ss.xx] words" per line, several stamps on one line for a repeated chorus.
//
// Only Music and Spotify tracks are looked up — never a video playing in a browser (its title is not a song's, and
// it would send what someone watches). The song's colour is the artwork's own, averaged on the Mac.

import type { LyricLine, LyricsEvent, Track } from './notchy-events'
import type { LyricsWindow } from './notchy-view'

export const LRCLIB_BASE = 'https://lrclib.net/api/get'

/** May this track be looked up at all: a song in Music or Spotify, with a title and an artist. */
export function lyricsEligible(t: Track | null): t is Track {
  return !!t && (t.app === 'spotify' || t.app === 'music') && !!t.title && !!t.artist
}

/** The one request for a track. */
export function lrclibUrl(t: Pick<Track, 'title' | 'artist' | 'album' | 'duration'>): string {
  const q = new URLSearchParams({ track_name: t.title, artist_name: t.artist })
  if (t.album) q.set('album_name', t.album)
  if (t.duration > 0) q.set('duration', String(Math.round(t.duration)))
  return `${LRCLIB_BASE}?${q.toString()}`
}

/** LRC text → lines in time order. [offset:…] shifts every line; other tags ([ar:…]) are skipped; an empty line is kept (a pause). */
export function parseLrc(lrc: string): LyricLine[] {
  const out: LyricLine[] = []
  // [offset:+500] (ms): positive shows the words sooner (the LRC convention). Was ignored until 2026-11-15.
  const off = /^\s*\[offset:\s*([+-]?\d+)\s*\]/im.exec(lrc)
  const shift = off ? Number(off[1]) : 0
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps: number[] = []
    let rest = raw
    for (;;) {
      const m = /^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/.exec(rest)
      if (!m) break
      const frac = m[3] ? Number(m[3].padEnd(3, '0').slice(0, 3)) : 0
      stamps.push((Number(m[1]) * 60 + Number(m[2])) * 1000 + frac)
      rest = rest.slice(m[0].length)
    }
    const text = rest.replace(/\s+/g, ' ').trim().slice(0, 300)
    for (const at of stamps) out.push({ at: Math.max(0, at - shift), text })
  }
  return out.sort((a, b) => a.at - b.at)
}

/** LRCLIB's answer → synced lines, or null when it has none (instrumental, plain only, or not JSON). */
export function linesFromAnswer(body: unknown): LyricLine[] | null {
  if (typeof body !== 'object' || body === null) return null
  const o = body as Record<string, unknown>
  if (o.instrumental === true || typeof o.syncedLyrics !== 'string') return null
  const lines = parseLrc(o.syncedLyrics)
  return lines.some(l => l.text) ? lines : null
}

/**
 * The song's colour from its artwork's pixels (BGRA bytes, as Electron's nativeImage gives a small resize): the
 * average of the pixels that are not near-black or near-white, darkened until white words read on it.
 */
export function colorsFromPixels(bgra: Uint8Array): LyricsEvent['colors'] {
  let r = 0, g = 0, b = 0, n = 0
  for (let i = 0; i + 3 < bgra.length; i += 4) {
    const pb = bgra[i], pg = bgra[i + 1], pr = bgra[i + 2], pa = bgra[i + 3]
    if (pa < 128) continue
    const max = Math.max(pr, pg, pb), min = Math.min(pr, pg, pb)
    if (max < 24 || min > 232) continue
    r += pr; g += pg; b += pb; n++
  }
  if (n === 0) return null
  let rgb = [r / n, g / n, b / n]
  // Relative luminance ≤ 0.18 keeps white words at 4.5:1 or better.
  const lum = (c: number[]) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255
  while (lum(rgb) > 0.18) rgb = rgb.map(v => v * 0.85)
  const hex = (c: number[]) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
  const dim = rgb.map(v => v + (255 - v) * 0.45)
  return { background: hex(rgb), text: hex(dim), highlight: '#ffffff' }
}

/** The track's position now, in ms, as the player last reported it. */
export function positionMs(t: Pick<Track, 'elapsed' | 'at' | 'playing' | 'duration'>, now: number): number {
  const sec = t.elapsed + (t.playing && t.at > 0 ? Math.max(0, now - t.at) / 1000 : 0)
  return Math.round((t.duration > 0 ? Math.min(t.duration, sec) : sec) * 1000)
}

/** The index of the lit line at `ms`, or -1 before the first. */
export function lineIndexAt(lines: readonly LyricLine[], ms: number): number {
  let lo = 0, hi = lines.length - 1, best = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (lines[mid].at <= ms) { best = mid; lo = mid + 1 } else hi = mid - 1
  }
  return best
}

/** What the card draws: [the lit line, the next one] ('' where there is none). */
export function currentAndNext(lines: readonly LyricLine[], ms: number): [string, string] {
  const i = lineIndexAt(lines, ms)
  return [i >= 0 ? lines[i].text : '', lines[i + 1]?.text ?? '']
}

/** The lyrics card's stack (home-v2 lyrics.html): the lines before the lit one that still fit above it, and the ones after. */
export const LYRICS_BEFORE = 3
export const LYRICS_AFTER = 3

/**
 * The lines around the one sung at `ms`: up to LYRICS_BEFORE before it, the line, up to LYRICS_AFTER after; `current`
 * indexes the window (-1 before the first line, when the window is the first lines to come). Rebuilt on main's one
 * timer per line (nextLineAt), so the card never ticks by itself.
 */
export function lyricsWindow(lines: readonly LyricLine[], ms: number): LyricsWindow {
  const i = lineIndexAt(lines, ms)
  const from = Math.max(0, i - LYRICS_BEFORE)
  const to = Math.min(lines.length, Math.max(0, i) + LYRICS_AFTER + 1)
  return { lines: lines.slice(from, to).map((l) => l.text), current: i < 0 ? -1 : i - from, from }
}

/** When the lit line changes next (ms into the track), for one timer instead of a ticking one; null after the last. */
export function nextLineAt(lines: readonly LyricLine[], ms: number): number | null {
  const i = lineIndexAt(lines, ms)
  return lines[i + 1]?.at ?? null
}
