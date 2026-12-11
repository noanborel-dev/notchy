import { describe, expect, it } from 'vitest'
import { cleanTitle, findLyrics, firstArtist, lrcPaced, lrclibRequests, pickLyrics, type LrclibAnswer } from './notchy-lyrics-match'
import { lineIndexAt, parseLrc } from './notchy-lyrics'

// Titles and artists as Spotify shows them, from the owner's queue (2026-11-14: "A lot of songs I noticed don't
// actually have the lyrics"). Lyrics text is invented: real lyrics are not kept in the repo.
const LRC = '[00:01.00] invented line'

describe('cleaning the player’s names', () => {
  it('drops version and guest tails, keeps the song', () => {
    expect(cleanTitle('Ferrari')).toBe('Ferrari')
    expect(cleanTitle('You & Me - Rivo Remix')).toBe('You & Me')
    expect(cleanTitle('Make You Whole (Radio Edit)')).toBe('Make You Whole')
    expect(cleanTitle('Touch Me (Radio Edit) [feat. Cassandra]')).toBe('Touch Me')
    expect(cleanTitle('Moves Like Jagger - Studio Recording From The Voice Performance')).toBe('Moves Like Jagger')
    expect(cleanTitle('9 PM (Till I Come) - Radio Edit')).toBe('9 PM (Till I Come)')
    expect(cleanTitle('9 PM - Till I Come - Radio Edit')).toBe('9 PM - Till I Come')
    expect(cleanTitle("She's Gone, Dance On")).toBe("She's Gone, Dance On")
  })
  it('the first artist; a band with "&" stays whole', () => {
    expect(firstArtist('James Hype, Miggy Dela Rosa')).toBe('James Hype')
    expect(firstArtist('Disclosure feat. Eliza Doolittle')).toBe('Disclosure')
    expect(firstArtist('Simon & Garfunkel')).toBe('Simon & Garfunkel')
  })
})

describe('the requests', () => {
  it('exact first, then cleaned get, then two searches; title, artist, album and length only', () => {
    const urls = lrclibRequests({ title: 'Touch Me (Radio Edit) [feat. Cassandra]', artist: 'Rui Da Silva, Cassandra', album: 'Touch Me', duration: 207.4 })
    expect(urls.map((u) => new URL(u).pathname)).toEqual(['/api/get', '/api/get', '/api/search', '/api/search'])
    expect(Object.fromEntries(new URL(urls[0]).searchParams)).toEqual({ track_name: 'Touch Me (Radio Edit) [feat. Cassandra]', artist_name: 'Rui Da Silva, Cassandra', album_name: 'Touch Me', duration: '207' })
    expect(Object.fromEntries(new URL(urls[1]).searchParams)).toEqual({ track_name: 'Touch Me', artist_name: 'Rui Da Silva' })
    expect(Object.fromEntries(new URL(urls[3]).searchParams)).toEqual({ q: 'Touch Me Rui Da Silva' })
  })
})

describe('choosing among LRCLIB’s records', () => {
  const ferrari = { title: 'Ferrari', artist: 'James Hype, Miggy Dela Rosa', duration: 186 }
  it('a differently filed title, in time, synced', () => {
    const pick = pickLyrics([
      { trackName: 'Ferrari (Remix) (feat. Lazza)', artistName: 'James Hype', duration: 172, syncedLyrics: 'remix' },
      { trackName: 'James Hype, Miggy Dela Rosa - Ferrari', artistName: 'James Hype', duration: 186, syncedLyrics: LRC },
    ], ferrari)
    expect(pick).toEqual({ kind: 'synced', lrc: LRC })
  })
  it('never syncs another length; falls back to the same song’s plain lyrics', () => {
    const pick = pickLyrics([{ trackName: 'Ferrari', artistName: 'James Hype', duration: 240, syncedLyrics: LRC, plainLyrics: 'plain' }], ferrari)
    expect(pick).toEqual({ kind: 'plain', text: 'plain' })
  })
  it('another artist, or another song, is not it', () => {
    expect(pickLyrics([{ trackName: 'Ferrari', artistName: 'Someone Else', duration: 186, syncedLyrics: LRC }], ferrari)).toBeNull()
    expect(pickLyrics([{ trackName: 'Real Love Baby', artistName: 'Martin Garrix', duration: 200, plainLyrics: 'x' }], { title: 'Real Love', artist: 'Martin Garrix, Lloyiso', duration: 163 })).toBeNull()
  })
  it('a curly apostrophe and a missing "The" still match', () => {
    expect(pickLyrics([{ trackName: 'She’s Gone, Dance On', artistName: 'Disclosure', duration: 226, syncedLyrics: LRC }], { title: "She's Gone, Dance On", artist: 'Disclosure', duration: 226 })?.kind).toBe('synced')
    expect(pickLyrics([{ trackName: 'Rapture Pt.III', artistName: '&ME, Black Coffee', duration: 418, instrumental: true }], { title: 'The Rapture Pt.III', artist: '&ME, Black Coffee, Keinemusik', duration: 418 })?.kind).toBe('instrumental')
  })
})

describe('the lookup', () => {
  const remix = { title: 'You & Me - Rivo Remix', artist: 'Disclosure', album: 'Some Album', duration: 209 }
  it('the exact miss (album filed differently) is found by search', async () => {
    const asked: string[] = []
    const r = await findLyrics(remix, async (url): Promise<LrclibAnswer> => {
      asked.push(new URL(url).pathname)
      if (url.includes('/get')) return 'missing'
      return [{ trackName: 'You & Me', artistName: 'Disclosure', duration: 266, syncedLyrics: 'original' }, { trackName: 'You & Me (Rivo Remix)', artistName: 'Disclosure & Eliza Doolittle', duration: 209, syncedLyrics: LRC }]
    })
    expect(r).toEqual({ kind: 'synced', lrc: LRC })
    expect(asked).toEqual(['/api/get', '/api/get', '/api/search'])
  })
  it('stops at the exact hit', async () => {
    let n = 0
    const r = await findLyrics(remix, async () => { n++; return { trackName: 'x', artistName: 'y', syncedLyrics: LRC } })
    expect(r).toEqual({ kind: 'synced', lrc: LRC })
    expect(n).toBe(1)
  })
  it('nothing found after a failure is a failure (not kept); after only misses, a miss', async () => {
    expect(await findLyrics(remix, async (u) => (u.includes('q=') ? 'failed' : 'missing'))).toBe('failed')
    expect(await findLyrics(remix, async (u) => (u.includes('/get') ? 'missing' : []))).toBeNull()
  })
})

describe('tighter synced matching (2026-11-15: "way too early or way too late")', () => {
  it('another edit 4 s longer is not synced to this one; lines past the song\'s end are refused', async () => {
    const { pickLyrics, lrcFits } = await import('./notchy-lyrics-match')
    const t = { title: 'Ferrari', artist: 'James Hype, Miggy Dela Rosa', duration: 186 }
    expect(pickLyrics([{ trackName: 'Ferrari', artistName: 'James Hype', duration: 190, syncedLyrics: '[00:01.00] a' }], t)?.kind).not.toBe('synced')
    expect(pickLyrics([{ trackName: 'Ferrari', artistName: 'James Hype', duration: 187, syncedLyrics: '[00:01.00] a' }], t)?.kind).toBe('synced')
    expect(lrcFits('[00:10.00] a\n[03:20.00] b', 186)).toBe(false)
    expect(pickLyrics([{ trackName: 'Ferrari', artistName: 'James Hype', duration: 186, syncedLyrics: '[00:10.00] a\n[03:20.00] b' }], t)?.kind).not.toBe('synced')
  })
})

describe('hit rate (2026-11-15: the owner saw lyrics on about 1 song in 5)', () => {
  it('Skyfall at Spotify\'s 286.1 s takes LRCLIB\'s closest length (287 over 289)', async () => {
    const { pickLyrics, durationWindow } = await import('./notchy-lyrics-match')
    expect(durationWindow(100)).toBe(3)
    expect(durationWindow(400)).toBe(6)
    const t = { title: 'Skyfall', artist: 'Adele', duration: 286.1 }
    const pick = pickLyrics([
      { trackName: 'Skyfall', artistName: 'Adele', duration: 289, syncedLyrics: '[00:01.00] far' },
      { trackName: 'Skyfall (Skyfall)', artistName: 'Adele', duration: 287, syncedLyrics: '[00:01.00] near' },
    ], t)
    expect(pick).toEqual({ kind: 'synced', lrc: '[00:01.00] near' })
  })

  it('a plain answer beside a failed request is "failed" (never cached as none)', async () => {
    const { findLyrics } = await import('./notchy-lyrics-match')
    let i = 0
    const r = await findLyrics({ title: 'Song', artist: 'Band', album: '', duration: 200 }, async () =>
      i++ === 0 ? { trackName: 'Song', artistName: 'Band', duration: 200, plainLyrics: 'words' } : 'failed')
    expect(r).toBe('failed')
  })

  it('notes each step for the debug log', async () => {
    const { findLyrics } = await import('./notchy-lyrics-match')
    const steps: string[] = []
    await findLyrics({ title: 'Song', artist: 'Band', album: '', duration: 200 }, async (u) => (u.includes('duration=') ? 'missing' : [{ trackName: 'Song', artistName: 'Band', duration: 230, syncedLyrics: '[00:01.00] a' }]), (s) => steps.push(s))
    expect(steps[0]).toBe('1:get 404')
    expect(steps[1]).toMatch(/length off \(230 vs 200\)/)
  })
})

describe('NetEase fallback', () => {
  it('picks a named song in the window, sends only title and artist, drops credit lines', async () => {
    const m = await import('./notchy-lyrics-match')
    const url = new URL(m.neteaseSearchUrl({ title: 'Skyfall - Radio Edit', artist: 'Adele, X' }))
    expect(url.searchParams.get('s')).toBe('Skyfall Adele')
    const t = { title: 'Skyfall', artist: 'Adele', duration: 286.1 }
    const json = { result: { songs: [
      { id: 2, name: 'Skyfall', ar: [{ name: 'Killer Babe' }, { name: 'Adele' }], dt: 444837 },
      { id: 1, name: 'Skyfall (Full Length)', ar: [{ name: 'Adele' }], dt: 286253 },
      { id: 3, name: 'Hello', ar: [{ name: 'Adele' }], dt: 286000 },
    ] } }
    expect(m.neteaseCandidates(json, t).map((c) => c.id)).toEqual([1])
    expect(m.neteaseLrc({ lrc: { lyric: '[00:00.000] 作词 : A\n[00:34.28]This is the end' } })).toBe('[00:34.28]This is the end')
    expect(m.neteaseLrc({ lrc: { lyric: '[00:00.000] 纯音乐，请欣赏' } })).toBeNull()
    expect(m.neteaseLrc({ lrc: { lyric: 'just text' } })).toBeNull()
  })
})

describe('a shorter edit\'s lines under a longer label (2026-11-15: Mirrors "off by literally like 15 seconds")', () => {
  // LRCLIB 3155289 "Mirrors (Radio Edit)": labelled 484 s, lines of the 4:37 edit (stamps as served; words invented).
  const radio = ['[00:11.97] one', '[00:40.00] two', '[01:10.00] three', '[01:40.00] four', '[02:20.00] five', '[03:00.00] six', '[03:50.00] seven', '[04:36.98] '].join('\n')
  const album = ['[00:24.59] one', '[01:00.00] two', '[02:00.00] three', '[03:00.00] four', '[04:00.00] five', '[05:30.00] six', '[06:45.00] seven', '[07:30.00] eight'].join('\n')
  it('lines ending at 58 % of Spotify\'s 477.7 s are refused; the album\'s are kept', async () => {
    const { lrcFits, pickLyrics } = await import('./notchy-lyrics-match')
    expect(lrcFits(radio, 477.7)).toBe(false)
    expect(lrcFits(album, 477.7)).toBe(true)
    const t = { title: 'Mirrors', artist: 'Justin Timberlake', duration: 477.7 }
    const pick = pickLyrics([{ trackName: 'Mirrors', artistName: 'Justin Timberlake', duration: 484, syncedLyrics: radio }], t)
    expect(pick?.kind).not.toBe('synced')
  })
})

// The owner's live Spotify log, 2026-11-15 (try-all 8a4265b3): Spotify's length ran 2–21 s under every LRCLIB record,
// so the album records were refused ("length off") and short mislabelled ones were taken (~10 s off).
describe('Spotify lengths and remixes (2026-11-15)', () => {
  const lrc = (first: number, last: number, n = 10): string =>
    Array.from({ length: n }, (_, i) => { const s = first + ((last - first) * i) / (n - 1); return `[${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}] line ${i}` }).join('\n')

  it('takes the album record when Spotify reports a shorter length (Hug Me 120.5 vs 141; Relax 248.2 vs 268)', async () => {
    const { pickLyrics } = await import('./notchy-lyrics-match')
    const hug = [{ trackName: 'Hug Me', artistName: 'Pharrell Williams', albumName: 'Despicable Me 3', duration: 141, syncedLyrics: lrc(0.02, 137.38) }]
    expect(pickLyrics(hug, { title: 'Hug Me', artist: 'Pharrell Williams', duration: 120.5, app: 'spotify' })?.kind).toBe('synced')
    // Not on another player: there a longer record is another edit.
    expect(pickLyrics(hug, { title: 'Hug Me', artist: 'Pharrell Williams', duration: 120.5, app: 'music' })?.kind).not.toBe('synced')
    const relax = [
      { trackName: 'Relax, Take It Easy', artistName: 'MIKA', duration: 226, syncedLyrics: lrc(15.24, 216.4) },
      { trackName: 'Relax, Take It Easy', artistName: 'MIKA', albumName: 'Life in Cartoon Motion', duration: 268, syncedLyrics: lrc(15.25, 213.43) },
    ]
    expect(pickLyrics(relax, { title: 'Relax, Take It Easy', artist: 'MIKA', duration: 248.2, app: 'spotify' })).toEqual({ kind: 'synced', lrc: relax[1].syncedLyrics })
  })

  it('a lone mislabelled record loses to the length most records agree on (Pink + White 171 vs nine at 185)', async () => {
    const { pickLyrics } = await import('./notchy-lyrics-match')
    const short = { trackName: 'Pink + White', artistName: 'Frank Ocean', duration: 171, syncedLyrics: lrc(14, 171) }
    const album = { trackName: 'Pink + White', artistName: 'Frank Ocean', duration: 185, syncedLyrics: lrc(3.84, 172.52) }
    const pick = pickLyrics([short, album, { ...album }, { ...album }], { title: 'Pink + White', artist: 'Frank Ocean', duration: 171.4, app: 'spotify' })
    expect(pick).toEqual({ kind: 'synced', lrc: album.syncedLyrics })
  })

  it('a remix takes only its own lines, never the original outside ±2 s (Don\'t Be So Shy - Filatov & Karas Remix)', async () => {
    const { pickLyrics, remixOf, lrclibRequests } = await import('./notchy-lyrics-match')
    const title = "Don't Be So Shy - Filatov & Karas Remix"
    expect(remixOf(title)).toEqual({ words: ['filatov', 'and', 'karas'] })
    expect(remixOf('Love Generation - Edit')).toEqual({ words: [] })
    expect(remixOf('Skyfall')).toBeNull()
    expect(lrclibRequests({ title, artist: 'Imany', album: '', duration: 180 }).some((u) => u.includes('filatov'))).toBe(true)
    const original = { trackName: "Don't Be So Shy", artistName: 'Imany', albumName: 'The Wrong Kind of War', duration: 190, syncedLyrics: lrc(1.89, 153.67) }
    const remix = { trackName: "Don't Be So Shy", artistName: 'Imany', albumName: "Don't Be So Shy (Filatov & Karas Remix)", duration: 191, syncedLyrics: lrc(15.98, 151.79) }
    const t = { title, artist: 'Imany', duration: 180, app: 'spotify' as const }
    expect(pickLyrics([original, remix], t)).toEqual({ kind: 'synced', lrc: remix.syncedLyrics })
    expect(pickLyrics([original], t)?.kind).not.toBe('synced')
    expect(pickLyrics([original], { ...t, duration: 189 })?.kind).toBe('synced')
  })
})

// 2026-11-16, owner on Sade's "Smooth Operator - Single Version" (Spotify, 246 s): "In the beginning, it goes through
// like 20 lines of lyrics, and then at the end, when the lyrics actually start, it plays correctly." At 0:03 the card
// already showed the album's fifth intro line. LRCLIB's search gave records at 256 s whose intro is stamped 0.2-0.3 s
// apart (8178583), beside one clean record at 256 s (7018699). Real stamps and record shapes; words invented.
describe('a burst of lines stamped faster than anyone sings', () => {
  const bursty = ['[00:01.60] intro one', '[00:01.81] intro two', '[00:02.12] intro three', '[00:02.42] intro four', '[00:02.60] intro five', '[00:06.49] intro six', '[00:09.26] ', '[00:24.16] verse one', '[00:32.37] verse two', '[04:10.88] last line'].join('\n')
  const clean = ['[00:09.26] ', '[00:24.16] verse one', '[00:32.37] verse two', '[00:39.44] verse three', '[04:10.88] last line'].join('\n')
  const track = { title: 'Smooth Operator - Single Version', artist: 'Sade', duration: 246, app: 'spotify' as const }
  const rec = (id: number, lrc: string) => ({ id, trackName: 'Smooth Operator', artistName: 'Sade', duration: 256, syncedLyrics: lrc })

  it('" - Single Version" is a version, not the song', () => {
    expect(cleanTitle('Smooth Operator - Single Version')).toBe('Smooth Operator')
  })
  it('the clean record wins even when more records agree on the bursty one', () => {
    const pick = pickLyrics([rec(8178583, bursty), rec(8133546, bursty), rec(8161188, bursty), rec(7018699, clean)], track)
    expect(pick).toEqual({ kind: 'synced', lrc: clean })
  })
  it('with only bursty records, the burst is dropped: nothing is lit before the first real line', () => {
    const pick = pickLyrics([rec(8178583, bursty)], track)
    expect(pick?.kind).toBe('synced')
    const lines = parseLrc((pick as { lrc: string }).lrc).filter((l) => l.text)
    expect(lines[0]).toEqual({ at: 6490, text: 'intro six' })
    expect(lineIndexAt(parseLrc((pick as { lrc: string }).lrc), 3000)).toBe(-1)
  })
  it('a fast but singable song is not a burst', () => {
    expect(lrcPaced(['[00:10.00] a', '[00:10.80] b', '[00:11.60] c', '[00:12.40] d'].join('\n'))).toBe(true)
    expect(lrcPaced(bursty)).toBe(false)
  })
})
