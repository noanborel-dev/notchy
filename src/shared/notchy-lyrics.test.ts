import { describe, it, expect } from 'vitest'
import { colorsFromPixels, currentAndNext, lineIndexAt, linesFromAnswer, lrclibUrl, lyricsEligible, lyricsWindow, nextLineAt, parseLrc, positionMs } from './notchy-lyrics'
import type { Track } from './notchy-events'

// LRCLIB's /api/get answer, in its documented shape (lrclib.net/docs); words invented.
// The shape (keys, "[mm:ss.xx]" stamps, instrumental) was checked against a live answer 2026-11-13; real lyrics are
// not kept in the repo (songwriters' copyright).
const ANSWER = {
  id: 3396226, trackName: 'Paper Lanterns', artistName: 'The Quiet Hours', albumName: 'Low Tide', duration: 214, instrumental: false,
  plainLyrics: 'Paper lanterns on the water\ndrifting where the light goes',
  syncedLyrics: '[ar:The Quiet Hours]\n[00:12.34] Paper lanterns on the water\n[00:16.02] drifting  where the light goes\n[00:19.80] \n[00:21.10][01:02.50] hold the shore',
}
const TRACK: Track = { title: 'Paper Lanterns', artist: 'The Quiet Hours', album: 'Low Tide', duration: 214.2, elapsed: 0, at: 0, playing: true, bundleId: 'com.spotify.client', app: 'spotify', artwork: null }

describe('the request', () => {
  it('asks for title, artist, album and length, nothing else', () => {
    const u = new URL(lrclibUrl(TRACK))
    expect(u.origin + u.pathname).toBe('https://lrclib.net/api/get')
    expect(Object.fromEntries(u.searchParams)).toEqual({ track_name: 'Paper Lanterns', artist_name: 'The Quiet Hours', album_name: 'Low Tide', duration: '214' })
  })
  it('only songs in Music or Spotify, never a video in a browser', () => {
    expect(lyricsEligible(TRACK)).toBe(true)
    expect(lyricsEligible({ ...TRACK, app: 'music', bundleId: 'com.apple.Music' })).toBe(true)
    expect(lyricsEligible({ ...TRACK, app: 'other', bundleId: 'com.google.Chrome' })).toBe(false)
    expect(lyricsEligible({ ...TRACK, artist: '' })).toBe(false)
    expect(lyricsEligible(null)).toBe(false)
  })
})

describe('the answer', () => {
  it('reads LRC: tags skipped, a pause kept, a repeated chorus at both times', () => {
    expect(linesFromAnswer(ANSWER)).toEqual([
      { at: 12_340, text: 'Paper lanterns on the water' },
      { at: 16_020, text: 'drifting where the light goes' },
      { at: 19_800, text: '' },
      { at: 21_100, text: 'hold the shore' },
      { at: 62_500, text: 'hold the shore' },
    ])
  })
  it('instrumental, plain only, or junk: none', () => {
    expect(linesFromAnswer({ ...ANSWER, instrumental: true })).toBeNull()
    expect(linesFromAnswer({ ...ANSWER, syncedLyrics: null })).toBeNull()
    expect(linesFromAnswer('<html>')).toBeNull()
  })
  it('three-digit fractions and no fraction', () => {
    expect(parseLrc('[01:02.345]a\n[00:05]b')).toEqual([{ at: 5000, text: 'b' }, { at: 62_345, text: 'a' }])
  })
})

describe('the lit line', () => {
  const lines = linesFromAnswer(ANSWER)!
  it('follows the position', () => {
    expect(lineIndexAt(lines, 12_000)).toBe(-1)
    expect(currentAndNext(lines, 13_000)).toEqual(['Paper lanterns on the water', 'drifting where the light goes'])
    expect(nextLineAt(lines, 13_000)).toBe(16_020)
    expect(nextLineAt(lines, 70_000)).toBeNull()
  })
  it('the position moves on while playing, not while paused, and never past the end', () => {
    expect(positionMs({ elapsed: 10, at: 1000, playing: true, duration: 200 }, 4000)).toBe(13_000)
    expect(positionMs({ elapsed: 10, at: 1000, playing: false, duration: 200 }, 4000)).toBe(10_000)
    expect(positionMs({ elapsed: 199, at: 1000, playing: true, duration: 200 }, 60_000)).toBe(200_000)
  })
})

describe('the song\'s colour', () => {
  const px = (rgba: number[][]) => new Uint8Array(rgba.flatMap(([r, g, b, a]) => [b, g, r, a]))
  it('averages the coloured pixels and darkens until white words read', () => {
    const c = colorsFromPixels(px([[220, 60, 40, 255], [200, 80, 60, 255], [0, 0, 0, 255], [255, 255, 255, 255]]))!
    expect(c.highlight).toBe('#ffffff')
    const [r, g, b] = [1, 3, 5].map(i => parseInt(c.background.slice(i, i + 2), 16))
    expect(r).toBeGreaterThan(g)
    expect((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255).toBeLessThanOrEqual(0.18)
  })
  it('an artwork of only black and white has no colour', () => {
    expect(colorsFromPixels(px([[0, 0, 0, 255], [255, 255, 255, 255]]))).toBeNull()
  })
})

describe('the lyrics card\'s window (home-v2)', () => {
  const lines = Array.from({ length: 10 }, (_, i) => ({ at: i * 1000, text: `L${i}` }))
  it('up to three lines before the lit one and three after, the lit one indexed in the window', () => {
    expect(lyricsWindow(lines, 5000)).toMatchObject({ lines: ['L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8'], current: 3 })
  })
  it('clipped at the start and the end', () => {
    expect(lyricsWindow(lines, 0)).toMatchObject({ lines: ['L0', 'L1', 'L2', 'L3'], current: 0 })
    expect(lyricsWindow(lines, 9500)).toMatchObject({ lines: ['L6', 'L7', 'L8', 'L9'], current: 3 })
  })
  it('before the first line: the lines to come, none lit', () => {
    expect(lyricsWindow([{ at: 2000, text: 'A' }, { at: 3000, text: 'B' }], 500)).toMatchObject({ lines: ['A', 'B'], current: -1 })
    expect(lyricsWindow([], 500)).toMatchObject({ lines: [], current: -1 })
  })
})

describe('timing (2026-11-15)', () => {
  it('[offset:] shifts every line (positive = sooner)', async () => {
    const { parseLrc } = await import('./notchy-lyrics')
    expect(parseLrc('[offset:+500]\n[00:10.00] a\n[00:12.00] b').map((l) => l.at)).toEqual([9500, 11500])
    expect(parseLrc('[offset:-250]\n[00:01.00] a').map((l) => l.at)).toEqual([1250])
  })
  it('the window carries its first line\'s place in the song, so each line keeps its element as it slides', async () => {
    const { parseLrc, lyricsWindow } = await import('./notchy-lyrics')
    // A fast rap run: lines 300 ms apart, with a duplicate stamp and a blank.
    const lines = parseLrc('[00:01.00] one\n[00:01.30] two\n[00:01.60] three\n[00:01.60] three b\n[00:01.90]\n[00:02.20] five\n[00:02.50] six\n[00:02.80] seven')
    const a = lyricsWindow(lines, 2_250)
    const b = lyricsWindow(lines, 2_850)
    // Same line, same song index, whatever window it is in: the key never changes, so nothing remounts.
    const keyOf = (w: typeof a, text: string) => (w.from ?? 0) + w.lines.indexOf(text)
    expect(keyOf(a, 'five')).toBe(keyOf(b, 'five'))
    expect(b.lines[b.current]).toBe('seven')
  })
})
