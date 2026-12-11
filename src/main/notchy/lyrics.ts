// Lyrics from LRCLIB for Notchy (2026-11-13, the owner's pick; docs/engineering/notchy-lyrics.md, LEGAL L88). Up to
// four requests per song (2026-11-14: the exact get missed whenever album or artist was spelled differently), to
// lrclib.net only, each with only title, artist, album and length; kept in memory for this run, never logged or
// written. The reading is shared/notchy-lyrics.ts, the matching shared/notchy-lyrics-match.ts (both tested).
import { nativeImage, net } from 'electron'
import { logInfo } from '../log'
import { colorsFromPixels, parseLrc } from '../../shared/notchy-lyrics'
import { findLyrics, findNetease, MISS_TTL_MS, type LrclibAnswer } from '../../shared/notchy-lyrics-match'
import type { LyricLine, LyricsEvent, Track } from '../../shared/notchy-events'

/** LRCLIB asks apps to say who they are. */
const USER_AGENT = 'Notchy'
const TIMEOUT_MS = 8_000
const CACHE_MAX = 100

export type LyricsResult = { state: LyricsEvent['state']; lines: LyricLine[] }

/**
 * NetEase Cloud Music as the last fallback (2026-11-15, owner-approved; LEGAL L88). OFF: measured on 42 Spotify songs
 * it found lyrics for 0 of LRCLIB's misses (the owner's bar was 10 %) — docs/engineering/notchy-lyrics.md,
 * "Hit rate (2026-11-15)". Turning it on is this line plus the /privacy entry LEGAL L88 holds ready.
 */
export const NETEASE_ENABLED = false

const cache = new Map<string, { result: LyricsResult; at: number }>()

/** The lookup now running; an older one stops before its next request (quick skips fired four requests per song at
 * once and LRCLIB answered 429 — the owner's log, 2026-11-15 00:38:16). */
let current = 0

async function ask(url: string, gen: number): Promise<LrclibAnswer> {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (gen !== current) return 'failed'
    try {
      const r = await net.fetch(url, { headers: { 'user-agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (r.status === 404) return 'missing'
      if (r.ok) return await r.json()
      logInfo('Notchy lyrics: answered', { host: new URL(url).host, status: r.status })
      if (r.status !== 429 || attempt) return 'failed'
      // One retry after LRCLIB's own wait, at most 2 s.
      const wait = Math.min(2_000, Math.max(300, Number(r.headers.get('retry-after')) * 1000 || 1_000))
      await new Promise((res) => setTimeout(res, wait))
    } catch (err) {
      logInfo('Notchy lyrics: could not reach', { host: new URL(url).host, error: (err as Error)?.name ?? 'error' })
      return 'failed'
    }
  }
  return 'failed'
}

export async function lookUpLyrics(key: string, t: Track): Promise<LyricsResult> {
  const hit = cache.get(key)
  // Lyrics found are kept for the run; a miss only for a day (LRCLIB grows, and a miss was once kept for good).
  if (hit && (hit.result.state === 'ready' || Date.now() - hit.at < MISS_TTL_MS)) return hit.result
  const gen = ++current
  const steps: string[] = []
  const note = (s: string): void => { steps.push(s) }
  const started = Date.now()
  let found = await findLyrics(t, (u) => ask(u, gen), note)
  if (NETEASE_ENABLED && found !== 'failed' && found?.kind !== 'synced' && gen === current) {
    const ne = await findNetease(t, (u) => ask(u, gen), note)
    found = ne === 'failed' ? 'failed' : ne ?? found
  }
  // One line per lookup: the song (title, artist, length) and each step's outcome. Nothing else about the user.
  logInfo('Notchy lyrics lookup', { title: t.title, artist: t.artist, duration: Math.round(t.duration * 10) / 10, steps: steps.join('; '), ms: Date.now() - started, cancelled: gen !== current })
  // A failure, a cancelled lookup or one without a length is not kept: the song is asked again next time.
  if (found === 'failed') return { state: 'error', lines: [] }
  // Plain (unsynced) lyrics are not shown yet: the card is timed line by line (docs/engineering/notchy-lyrics.md).
  const lines = found?.kind === 'synced' ? parseLrc(found.lrc) : []
  const result: LyricsResult = lines.some((l) => l.text) ? { state: 'ready', lines } : { state: 'none', lines: [] }
  if (gen !== current && result.state !== 'ready') return { state: 'error', lines: [] }
  if (result.state === 'ready' || t.duration > 0) cache.set(key, { result, at: Date.now() })
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string)
  return result
}

/** The song's colour, from its artwork (base64 + type), averaged on the Mac. */
export function artworkColors(data: string, mime: string): LyricsEvent['colors'] {
  try {
    const img = nativeImage.createFromDataURL(`data:${mime};base64,${data}`)
    if (img.isEmpty()) return null
    return colorsFromPixels(new Uint8Array(img.resize({ width: 16, height: 16 }).toBitmap()))
  } catch {
    return null
  }
}
