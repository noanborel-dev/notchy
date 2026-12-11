// Finding a song in LRCLIB when the player's title and artist are not LRCLIB's (2026-11-14). Owner: "A lot of songs I
// noticed don't actually have the lyrics." The one exact /api/get (title, artist, album, length) missed whenever the
// player's strings differ from the database's: Spotify's "James Hype, Miggy Dela Rosa" as the artist, "(Radio Edit)",
// " - Rivo Remix", "[feat. Cassandra]", " - Studio Recording From The Voice Performance", or an album name LRCLIB files
// differently. Measured on ten songs from his queue: docs/engineering/notchy-lyrics.md, "Coverage".
//
// Pure: the cleaning, the requests to try (in order) and the choice among LRCLIB's answers. src/main/notchy/lyrics.ts
// runs them. Every request carries only the song's title, artist, album and length (LEGAL L88): nothing new leaves.

import type { Track } from './notchy-events'

export const LRCLIB_API = 'https://lrclib.net/api'

/** Words that mark a version of a song, not a different one: "(Radio Edit)", " - 2011 Remaster", "[feat. X]". */
const VERSION_WORDS =
  /\b(feat|ft|featuring|with|radio|edit|extended|remaster(ed)?|remix|mix|version|recording|live|mono|stereo|acoustic|instrumental|original|single|album|explicit|clean|bonus|demo|performance|from|edition|deluxe|re-?recorded|session)\b/i

/** The song's own name: brackets and " - …" tails that only name a version or a guest are dropped. */
export function cleanTitle(title: string): string {
  let t = title
  // "(…)" and "[…]" holding a version word: "(Radio Edit)", "[feat. Cassandra]", "(2011 Remaster)".
  t = t.replace(/\s*[([]([^)\]]*)[)\]]/g, (m, inner: string) => (VERSION_WORDS.test(inner) ? '' : m))
  // " - Rivo Remix", " - Radio Edit", " - Studio Recording From The Voice Performance".
  // From the last dash back, so "9 PM - Till I Come - Radio Edit" keeps "Till I Come".
  for (let prev = ''; prev !== t; ) {
    prev = t
    t = t.replace(/\s+[-–—]\s+([^-–—]*)$/, (m, tail: string) => (VERSION_WORDS.test(tail) ? '' : m))
  }
  // A bare "feat. X" with no brackets.
  t = t.replace(/\s+(feat\.?|ft\.?|featuring)\s+.*$/i, '')
  return t.replace(/\s+/g, ' ').trim() || title.trim()
}

/** The first artist of "James Hype, Miggy Dela Rosa", "A feat. B", "A x B". "Simon & Garfunkel" stays whole. */
export function firstArtist(artist: string): string {
  const a = artist.split(/\s*[,;/]\s*|\s+(?:feat\.?|ft\.?|featuring|with|x|×|vs\.?)\s+/i)[0]?.trim()
  return a || artist.trim()
}

/** Lowercase letters and digits only, accents dropped, "&" read as "and": what two spellings are compared on. */
export function normalise(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** "The Rapture Pt.III" is filed as "Rapture Pt.III" too: articles do not count. */
const ARTICLES = new Set(['the', 'a', 'an'])

function words(s: string): string[] {
  return normalise(s).split(' ').filter((w) => w && !ARTICLES.has(w))
}

/** How much of `want`'s words `got` holds, 0–1 (order ignored). */
function coverage(want: string, got: string): number {
  const w = words(want)
  if (!w.length) return 0
  const g = new Set(words(got))
  return w.filter((x) => g.has(x)).length / w.length
}

/** The requests to try for a track, in order, each different from the one before. */
export function lrclibRequests(t: Pick<Track, 'title' | 'artist' | 'album' | 'duration'>): string[] {
  const title = cleanTitle(t.title)
  const artist = firstArtist(t.artist)
  const secs = t.duration > 0 ? String(Math.round(t.duration)) : ''
  const urls: string[] = []
  const add = (path: string, params: Record<string, string>) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v))
    const u = `${LRCLIB_API}/${path}?${q.toString()}`
    if (!urls.includes(u)) urls.push(u)
  }
  // 1. Exactly as the player names it (LRCLIB matches the length within ±2 s).
  add('get', { track_name: t.title, artist_name: t.artist, album_name: t.album ?? '', duration: secs })
  // 2. The cleaned title and first artist, no album or length: the answer is checked below like a search's.
  add('get', { track_name: title, artist_name: artist })
  // A remix is searched by its name first (2026-11-15, "Don't Be So Shy - Filatov & Karas Remix": the cleaned-title
  // searches return only the original, whose lines start at 0:01.9 against the remix's 0:15.6).
  const remix = remixOf(t.title)
  if (remix?.words.length) add('search', { q: `${title} ${remix.words.join(' ')} ${artist}` })
  // 3. Search by the cleaned title and artist, then 4. by the two as one query.
  add('search', { track_name: title, artist_name: artist })
  add('search', { q: `${title} ${artist}` })
  return urls
}

export interface LrclibRecord {
  trackName?: unknown
  artistName?: unknown
  duration?: unknown
  instrumental?: unknown
  syncedLyrics?: unknown
  albumName?: unknown
  plainLyrics?: unknown
}

/**
 * A length is "the same song" within this many seconds: ±max(3 s, 1.5 %) (2026-11-15). ±2 s fixed missed the owner's
 * Spotify: its lengths differ from LRCLIB's by 1–3 s on long songs (Skyfall 286.1 against 287 and 289), and the
 * closest-length pick below plus lrcFits keep another edit's timings out. Was ±3 until 2026-11-15, then ±2 for a day.
 */
export function durationWindow(durationS: number): number {
  return Math.max(3, durationS * 0.015)
}
/** The old fixed tolerance, kept for callers that have no length. */
export const DURATION_TOLERANCE_S = 3

/** Synced lyrics whose last line starts after the song has ended belong to a longer edit: never shown on this one. */
export function lrcFits(lrc: string, durationS: number): boolean {
  if (!(durationS > 0)) return true
  let last = 0
  let n = 0
  for (const m of lrc.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)) {
    n++
    last = Math.max(last, (Number(m[1]) * 60 + Number(m[2])) * 1000 + (m[3] ? Number(m[3].padEnd(3, '0').slice(0, 3)) : 0))
  }
  // And lyrics that stop far before the song ends belong to a SHORTER edit (2026-11-15, owner: "on Mirrors you were off
  // by literally like 15 seconds"): Spotify's Mirrors is 477.7 s; LRCLIB's record 3155289 "Mirrors (Radio Edit)" is
  // labelled 484 s but carries the 4:37 radio edit's lines (first line 0:11.97, not the album's 0:24.5), so it passed the
  // length window and lrcFits and every line ran ~12 s early, worse later. A real lyric (LRC_MIN_LINES stamps or more)
  // must reach LRC_MIN_COVER of the song; a handful of lines (a chant, an intro line) is not judged on it.
  return last <= durationS * 1000 + 1000 && (n < LRC_MIN_LINES || last >= durationS * 1000 * LRC_MIN_COVER)
}

/**
 * A run of sung lines stamped faster than anyone sings (2026-11-16, owner on Sade's "Smooth Operator - Single
 * Version": "In the beginning, it goes through like 20 lines of lyrics, and then … it plays correctly"). Most of
 * LRCLIB's records at the length Spotify agrees on carry the album's spoken intro, which the single does not have,
 * stamped 0.2-0.3 s apart at 0:01.6-0:02.6 (record 8178583: five lines in one second), so the card raced through
 * them while the music had not started. LRC_BURST_LINES lines in a row, each under LRC_BURST_GAP_MS after the last,
 * is not timing: such a record loses to a clean one, and if it is the only one its burst is dropped (burstFree).
 */
export const LRC_BURST_GAP_MS = 700
export const LRC_BURST_LINES = 3

/** The indexes (into parseable stamped, worded lines in time order) that sit in a burst. */
function burstStamps(lrc: string): Set<number> {
  const at: number[] = []
  for (const raw of lrc.split(/\r?\n/)) {
    const m = /^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]\s*(.*)$/.exec(raw)
    if (!m || !m[4].replace(/\[[^\]]*\]/g, '').trim()) continue
    at.push((Number(m[1]) * 60 + Number(m[2])) * 1000 + (m[3] ? Number(m[3].padEnd(3, '0').slice(0, 3)) : 0))
  }
  const out = new Set<number>()
  let start = 0
  for (let i = 1; i <= at.length; i++) {
    if (i < at.length && at[i] - at[i - 1] < LRC_BURST_GAP_MS) continue
    if (i - start >= LRC_BURST_LINES) for (let k = start; k < i; k++) out.add(k)
    start = i
  }
  return out
}

/** Whether every sung line is stamped at a pace a voice can keep. */
export function lrcPaced(lrc: string): boolean {
  return burstStamps(lrc).size === 0
}

/** The LRC with its burst lines removed (the last resort when every record has one): those lines show no words. */
export function burstFree(lrc: string): string {
  const burst = burstStamps(lrc)
  if (!burst.size) return lrc
  let k = -1
  return lrc
    .split(/\r?\n/)
    .filter((raw) => {
      const m = /^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]\s*(.*)$/.exec(raw)
      if (!m || !m[4].replace(/\[[^\]]*\]/g, '').trim()) return true
      k++
      return !burst.has(k)
    })
    .join('\n')
}

/** The share of the song the last lyric line must reach (a 4:37 edit on the 7:58 song reached 0.58). */
export const LRC_MIN_COVER = 0.65
export const LRC_MIN_LINES = 8

/** How well an LRCLIB record names this track: 0 (not it) to 1. */
export function matchScore(rec: LrclibRecord, t: Pick<Track, 'title' | 'artist'>): number {
  if (typeof rec.trackName !== 'string' || typeof rec.artistName !== 'string') return 0
  const want = cleanTitle(t.title)
  const got = cleanTitle(rec.trackName)
  // Title: the cleaned names agree, or one holds the other's every word ("James Hype, Miggy Dela Rosa - Ferrari").
  const titleScore = words(want).join(' ') === words(got).join(' ') ? 1 : coverage(want, got) === 1 ? 0.9 : 0
  if (!titleScore) return 0
  // Artist: the first artist's words are all in LRCLIB's artist, or in its title.
  const artist = firstArtist(t.artist)
  const artistScore = Math.max(coverage(artist, rec.artistName), coverage(artist, rec.trackName))
  if (artistScore < 1) return 0
  return titleScore
}

export type LyricsPick = { kind: 'synced'; lrc: string } | { kind: 'plain'; text: string } | { kind: 'instrumental' } | null

/**
 * Spotify's reported length is SHORTER than the recording's (2026-11-15, the owner's live log, 19 songs): every one of
 * them was 2–21 s under LRCLIB's consensus length (Pink + White 171.4 vs 185, Hug Me 120.5 vs 141, Relax 248.2 vs 271,
 * Lights 238 vs 246, Afterthought 237.3 vs 242), never longer, while the position stays on the recording's own clock
 * (the songs that did match were "literally spot on"). So on Spotify a record may be up to this much LONGER than the
 * reported length, and the picks that matched the short number were other, shorter edits: the "10 seconds off".
 */
export const SPOTIFY_TRIM_MAX_S = 25

type Pickable = Pick<Track, 'title' | 'artist' | 'duration'> & Partial<Pick<Track, 'app' | 'album'>>

/** Seconds a record is longer than the track (negative: shorter), 0 when either length is unknown. */
function offOf(rec: LrclibRecord, t: Pickable): number {
  const d = typeof rec.duration === 'number' ? rec.duration : NaN
  return t.duration > 0 && Number.isFinite(d) ? d - t.duration : 0
}

/** Whether a record's length can be this track's. */
export function inWindow(rec: LrclibRecord, t: Pickable): boolean {
  const off = offOf(rec, t)
  const win = durationWindow(t.duration)
  return t.app === 'spotify' ? off >= -win && off <= SPOTIFY_TRIM_MAX_S : Math.abs(off) <= win
}

/** The length a record's lines are judged against: on Spotify the recording's (the record's), else the track's. */
function fitLength(rec: LrclibRecord, t: Pickable): number {
  return t.app === 'spotify' && typeof rec.duration === 'number' ? Math.max(t.duration, rec.duration) : t.duration
}

const REMIX_TAIL = /\b(remix|mix|edit|rework|bootleg|vip|flip|dub)\b/i
const GENERIC = new Set(['remix', 'mix', 'edit', 'radio', 'version', 'original', 'extended', 'club', 'rework', 'bootleg', 'vip', 'flip', 'dub', 'single', 'feat', 'ft', 'with'])

/**
 * The remix or edit a title names: "Don't Be So Shy - Filatov & Karas Remix" → { words: ['filatov', 'and', 'karas'] }
 * (2026-11-15, owner: about 16 s off; the cleaned title had matched the original's lines). null when it names none.
 */
export function remixOf(title: string): { words: string[] } | null {
  const tails = [...title.matchAll(/[([]([^)\]]*)[)\]]/g)].map((m) => m[1])
  const dash = title.match(/\s+[-–—]\s+(.*)$/)
  if (dash) tails.push(dash[1])
  const tail = tails.find((x) => REMIX_TAIL.test(x))
  return tail === undefined ? null : { words: normalise(tail).split(' ').filter((w) => w && !GENERIC.has(w)) }
}

/** A remix's or edit's lines come only from a record naming the same remix, or one within this many seconds. */
export const REMIX_STRICT_S = 2

/**
 * The best of LRCLIB's records for the track: synced lyrics whose length is in the window (inWindow) and whose lines
 * fit it first, then plain lyrics of the same song (same cleaned title, or in the window) at any length. Among synced:
 * on Spotify the length most records agree on (a mislabelled single record — "Pink + White" filed at 171 s beside
 * nine at 185 — loses), then the album's name, then the closest length; elsewhere the closest length, then the album.
 */
export function pickLyrics(records: readonly LrclibRecord[], t: Pickable): LyricsPick {
  const named = records
    .map((rec) => ({ rec, score: matchScore(rec, t), off: offOf(rec, t) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || Math.abs(a.off) - Math.abs(b.off))
  const remix = remixOf(t.title)
  const sameRemix = (rec: LrclibRecord): boolean => {
    if (!remix) return true
    if (!remix.words.length || typeof rec.trackName !== 'string') return false
    const g = new Set(normalise(`${rec.trackName} ${typeof rec.albumName === 'string' ? rec.albumName : ''}`).split(' '))
    return remix.words.every((w) => g.has(w))
  }
  const inTime = named.filter((c) => inWindow(c.rec, t) && (sameRemix(c.rec) || Math.abs(c.off) <= REMIX_STRICT_S))
  const votes = new Map<number, number>()
  for (const c of inTime) if (typeof c.rec.duration === 'number') votes.set(Math.round(c.rec.duration), (votes.get(Math.round(c.rec.duration)) ?? 0) + 1)
  const vote = (c: { rec: LrclibRecord }): number => (typeof c.rec.duration === 'number' ? votes.get(Math.round(c.rec.duration)) ?? 0 : 0)
  const album = t.album ? words(t.album).join(' ') : ''
  const sameAlbum = (c: { rec: LrclibRecord }): number => (album && typeof c.rec.albumName === 'string' && words(c.rec.albumName).join(' ') === album ? 1 : 0)
  const spotify = t.app === 'spotify'
  const paced = (c: { rec: LrclibRecord }): number => (typeof c.rec.syncedLyrics === 'string' && lrcPaced(c.rec.syncedLyrics) ? 1 : 0)
  const synced = [...inTime]
    .sort((a, b) => paced(b) - paced(a) || Number(sameRemix(b.rec)) - Number(sameRemix(a.rec)) || (spotify ? vote(b) - vote(a) : 0) || sameAlbum(b) - sameAlbum(a) || Math.abs(a.off) - Math.abs(b.off) || b.score - a.score)
    .find((c) => typeof c.rec.syncedLyrics === 'string' && c.rec.syncedLyrics.trim() && lrcFits(c.rec.syncedLyrics, fitLength(c.rec, t)))
  if (synced) return { kind: 'synced', lrc: burstFree(synced.rec.syncedLyrics as string) }
  const plain = named.find((c) => (c.score === 1 || inWindow(c.rec, t)) && typeof c.rec.plainLyrics === 'string' && c.rec.plainLyrics.trim())
  if (plain) return { kind: 'plain', text: plain.rec.plainLyrics as string }
  if (inTime.some((c) => c.rec.instrumental === true)) return { kind: 'instrumental' }
  return null
}

/** A "none" is asked again after this long; an error is never kept (the song is asked again next play). */
export const MISS_TTL_MS = 24 * 60 * 60 * 1000

/** One LRCLIB answer: the parsed JSON, 'missing' for a 404, or 'failed' (network, timeout, another status). */
export type LrclibAnswer = unknown | 'missing' | 'failed'

/**
 * Runs the requests in order, stopping at the first synced lyrics in time. The exact get's own answer is trusted as
 * LRCLIB's match; every later answer goes through pickLyrics. 'failed' when no synced lyrics were found and a request
 * failed (2026-11-15: a plain-lyrics answer beside three 429s was cached as "none" for a day — the owner's live log),
 * so the miss is never kept. `note` gets one short line per step for the debug log (song fields only).
 */
export async function findLyrics(
  t: Pick<Track, 'title' | 'artist' | 'album' | 'duration'> & Partial<Pick<Track, 'app'>>,
  ask: (url: string) => Promise<LrclibAnswer>,
  note: (step: string) => void = () => {},
): Promise<LyricsPick | 'failed'> {
  const all: LrclibRecord[] = []
  let failed = false
  const urls = lrclibRequests(t)
  for (let i = 0; i < urls.length; i++) {
    const step = `${i + 1}:${urls[i].includes('/get?') ? 'get' : 'search'}`
    const a = await ask(urls[i])
    if (a === 'failed') { failed = true; note(`${step} failed`); continue }
    if (a === 'missing' || typeof a !== 'object' || a === null) { note(`${step} 404`); continue }
    const recs = (Array.isArray(a) ? a : [a]) as LrclibRecord[]
    if (i === 0) {
      const r = recs[0]
      if (typeof r?.syncedLyrics === 'string' && r.syncedLyrics.trim() && lrcFits(r.syncedLyrics, fitLength(r, t)) && lrcPaced(r.syncedLyrics)) { note(`${step} hit`); return { kind: 'synced', lrc: r.syncedLyrics } }
    }
    all.push(...recs)
    const pick = pickLyrics(all, t)
    // On Spotify the pick ranks by how many records agree on a length, so a lone /get answer does not end the
    // search (2026-11-15: "Pink + White" took one record filed at 171 s beside nine at 185).
    if (pick?.kind === 'synced' && (t.app !== 'spotify' || step.endsWith('search'))) { note(`${step} hit`); return pick }
    note(`${step} ${recs.length} records, ${whyNot(recs, t)}`)
  }
  if (failed) return 'failed'
  return pickLyrics(all, t)
}

/** Why none of these records was taken, for the debug log: the first reason among the best-named. */
export function whyNot(recs: readonly LrclibRecord[], t: Pickable): string {
  if (!recs.length) return 'empty'
  const named = recs.filter((r) => matchScore(r, t) > 0)
  if (!named.length) return 'name mismatch'
  const synced = named.filter((r) => typeof r.syncedLyrics === 'string' && r.syncedLyrics.trim())
  if (!synced.length) return 'no synced'
  const inTime = synced.filter((r) => !(t.duration > 0) || (typeof r.duration === 'number' && inWindow(r, t)))
  if (!inTime.length) return `length off (${synced.map((r) => r.duration).slice(0, 3).join('/')} vs ${Math.round(t.duration)})`
  return 'lines past the end'
}

// ── NetEase Cloud Music, the last fallback (2026-11-15, owner: "we might as well just do the NetEase backup from the
// Mac"). Asked only when LRCLIB has no synced lyrics; sends title, artist (one search query) and then a song id.
// LEGAL L88. The same safety as LRCLIB: name match, length in the window, no line past the end.

export const NETEASE_SEARCH = 'https://music.163.com/api/cloudsearch/pc'
export const NETEASE_LYRIC = 'https://music.163.com/api/song/lyric'

export function neteaseSearchUrl(t: Pick<Track, 'title' | 'artist'>): string {
  return `${NETEASE_SEARCH}?${new URLSearchParams({ s: `${cleanTitle(t.title)} ${firstArtist(t.artist)}`, type: '1', limit: '10' })}`
}

interface NeteaseSong { id?: unknown; name?: unknown; ar?: unknown; dt?: unknown }

/** NetEase's search answer → candidates as LRCLIB-shaped records (with the id), best name and closest length first. */
export function neteaseCandidates(json: unknown, t: Pick<Track, 'title' | 'artist' | 'duration'>): { id: number; off: number }[] {
  const songs = (json as { result?: { songs?: unknown } })?.result?.songs
  if (!Array.isArray(songs)) return []
  const win = durationWindow(t.duration)
  return (songs as NeteaseSong[])
    .map((s) => {
      const artists = Array.isArray(s.ar) ? (s.ar as { name?: unknown }[]).map((a) => (typeof a?.name === 'string' ? a.name : '')).join(', ') : ''
      const rec: LrclibRecord = { trackName: s.name, artistName: artists, duration: typeof s.dt === 'number' ? s.dt / 1000 : undefined }
      const off = t.duration > 0 && typeof rec.duration === 'number' ? Math.abs(rec.duration - t.duration) : 0
      return { id: typeof s.id === 'number' ? s.id : 0, score: matchScore(rec, t), off }
    })
    .filter((c) => c.id > 0 && c.score > 0 && (!(t.duration > 0) || c.off <= win))
    .sort((a, b) => a.off - b.off || b.score - a.score)
    .slice(0, 2)
}

export function neteaseLyricUrl(id: number): string {
  return `${NETEASE_LYRIC}?id=${id}&lv=1`
}

/** NetEase lyric answer → synced LRC, credit lines ("作词 : …") dropped; null when not synced. */
export function neteaseLrc(json: unknown): string | null {
  const lrc = (json as { lrc?: { lyric?: unknown } })?.lrc?.lyric
  if (typeof lrc !== 'string' || !/\[\d{1,3}:\d{1,2}/.test(lrc)) return null
  const kept = lrc.split('\n').filter((l) => !/^\s*(\[[^\]]*\])+\s*(作词|作曲|编曲|制作|混音|母带|监制|出品|录音|和声|吉他|贝斯|鼓|弦乐|Lyricist|Composer|Producer|Arranger)\s*[:：]/i.test(l))
  // Untimed text only ("纯音乐，请欣赏" = instrumental) is not lyrics.
  if (!kept.some((l) => /\]\s*[^\s[]/.test(l) && !/纯音乐/.test(l))) return null
  return kept.join('\n')
}

/** NetEase as the last step: 'failed' if a request failed, else synced lyrics or null. */
export async function findNetease(
  t: Pick<Track, 'title' | 'artist' | 'duration'>,
  ask: (url: string) => Promise<LrclibAnswer>,
  note: (step: string) => void = () => {},
): Promise<LyricsPick | 'failed'> {
  const s = await ask(neteaseSearchUrl(t))
  if (s === 'failed') { note('netease search failed'); return 'failed' }
  const cands = neteaseCandidates(s, t)
  if (!cands.length) { note('netease no match'); return null }
  for (const c of cands) {
    const l = await ask(neteaseLyricUrl(c.id))
    if (l === 'failed') { note('netease lyric failed'); return 'failed' }
    const lrc = neteaseLrc(l)
    if (lrc && lrcFits(lrc, t.duration)) { note('netease hit'); return { kind: 'synced', lrc: burstFree(lrc) } }
  }
  note('netease no synced')
  return null
}
