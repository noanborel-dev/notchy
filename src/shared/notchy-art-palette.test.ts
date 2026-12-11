import { describe, it, expect } from 'vitest'
import { artPalette, darkenForWhite, deltaE, lyricsBackdrop, rgbToLab, whiteContrast, type Rgb } from './notchy-art-palette'
import { dominantColour } from './notchy-art-colour'

// Synthetic covers on the 32×32 grid the renderer samples (MusicParts.tsx). Owner's case, 2026-11-15: Ed Sheeran's "x",
// a bright green square with a black X, must give green + black, not one muddy dark green.
const N = 32
function cover(at: (x: number, y: number) => Rgb): Uint8ClampedArray {
  const px = new Uint8ClampedArray(N * N * 4)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const c = at(x, y), i = (y * N + x) * 4; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255 }
  return px
}
const GREEN: Rgb = [92, 200, 60]
const greenX = cover((x, y) => (Math.abs(x - y) < 4 || Math.abs(x + y - (N - 1)) < 4 ? [8, 8, 8] : GREEN))
const near = (a: Rgb, b: Rgb, de = 15): boolean => deltaE(rgbToLab(a), rgbToLab(b)) < de
const chroma = (c: Rgb): number => { const l = rgbToLab(c); return Math.hypot(l[1], l[2]) }

// Owner, 2026-11-15: Daft Punk's "Random Access Memories" (silver and gold helmet on black) came out grey/black only —
// black, a light silver and a darker silver outnumbered the gold visor and took all three places. He expects grey, gold
// and black: "pick up any accent colours that have at least 10–20 percent… 3 total colours."
const GOLD: Rgb = [214, 168, 58]
const ramLike = cover((x, y) => {
  const i = y * N + x
  if (i < 0.40 * N * N) return [6, 6, 6] // black
  if (i < 0.68 * N * N) return [205, 205, 208] // light silver
  if (i < 0.88 * N * N) return [105, 105, 108] // darker silver
  return GOLD // the visor, 12 %
})
describe('artPalette', () => {
  it('a green square with a black X: green and black', () => {
    const p = artPalette(greenX)
    expect(p).toHaveLength(2)
    expect(near(p[0], GREEN)).toBe(true)
    expect(rgbToLab(p[1])[0]).toBeLessThan(10)
  })
  it('the old average was the muddy one this replaces', () => {
    const old = dominantColour(greenX)!
    expect(old.h).toBeGreaterThan(90) // still green…
    expect(artPalette(greenX)[0][1]).toBeGreaterThan(180) // …but the new pick keeps the bright green itself
  })
  it('a three-colour cover: all three, most populous first', () => {
    const RED: Rgb = [200, 40, 50], BLUE: Rgb = [30, 60, 170], YELLOW: Rgb = [235, 200, 60]
    const p = artPalette(cover((x) => (x < 14 ? RED : x < 24 ? BLUE : YELLOW)))
    expect(p).toHaveLength(3)
    expect(near(p[0], RED)).toBe(true)
    expect(near(p[1], BLUE)).toBe(true)
    expect(near(p[2], YELLOW)).toBe(true)
  })
  it('merges near-duplicates: two close greens and noise are one colour', () => {
    const p = artPalette(cover((x, y) => (x < 16 ? [90, 200, 60] : [(x * 7 + y) % 2 ? 100 : 84, 192, 66])))
    expect(p).toHaveLength(1)
  })
  it('ignores a thin outline (under 6 % of the cover)', () => {
    const p = artPalette(cover((x, y) => (x === 0 ? [250, 250, 250] : [30, 60, 170])))
    expect(p).toHaveLength(1)
  })
  it('greyscale: greys only', () => {
    const p = artPalette(cover((x, y) => (y < 16 ? [240, 240, 240] : x < 16 ? [20, 20, 20] : [120, 120, 120])))
    expect(p.length).toBeGreaterThanOrEqual(2)
    for (const c of p) expect(chroma(c)).toBeLessThan(3)
  })
  it('grey + black + a 12 % gold: all three, the gold kept over a third grey', () => {
    const p = artPalette(ramLike)
    expect(p).toHaveLength(3)
    expect(p.some((c) => near(c, GOLD))).toBe(true)
    expect(p.some((c) => rgbToLab(c)[0] < 10)).toBe(true)
    expect(p.some((c) => chroma(c) < 5 && rgbToLab(c)[0] > 30)).toBe(true)
  })
  it('a vivid accent at ~8.5 % is kept; a dull one at that share is not', () => {
    const at = (accent: Rgb) => cover((x, y) => { const i = y * N + x; return i < 0.47 * N * N ? [6, 6, 6] : i < 0.915 * N * N ? (i < 0.70 * N * N ? [205, 205, 208] : [105, 105, 108]) : accent })
    expect(artPalette(at([230, 40, 50])).some((c) => near(c, [230, 40, 50]))).toBe(true)
    expect(artPalette(at([150, 140, 120])).some((c) => near(c, [150, 140, 120], 8))).toBe(false)
  })
  it('a dark gold is never merged into a grey', () => {
    const p = artPalette(cover((x) => (x < 26 ? [80, 80, 80] : [110, 84, 24])))
    expect(p).toHaveLength(2)
  })
  it('nothing opaque: none', () => {
    expect(artPalette(new Uint8ClampedArray(16))).toEqual([])
  })
})

describe('lyricsBackdrop', () => {
  it('darkens each stop only as far as white needs ≥ 3:1, keeping the hue', () => {
    const d = lyricsBackdrop(artPalette(greenX))!
    for (const s of d.stops) expect(whiteContrast(s)).toBeGreaterThanOrEqual(3)
    const g = d.stops[0]
    expect(whiteContrast(g)).toBeLessThan(3.2) // not darker than needed
    expect(g[1]).toBeGreaterThan(g[0] * 1.6) // still green
    expect(d.background).toMatch(/^linear-gradient\(135deg,rgb\(.+\) 0%,rgb\(.+\) 100%\)$/)
  })
  it('darkens the gold accent in lightness only: still gold, not brown-grey', () => {
    const d = lyricsBackdrop(artPalette(ramLike))!
    const g = d.stops.find((s) => chroma(s) > 20)!
    expect(whiteContrast(g)).toBeGreaterThanOrEqual(3)
    const hue = (c: Rgb): number => { const l = rgbToLab(c); return Math.atan2(l[2], l[1]) * 180 / Math.PI }
    expect(Math.abs(hue(g) - hue(GOLD))).toBeLessThan(6)
    const sat = (c: Rgb): number => (Math.max(...c) - Math.min(...c)) / Math.max(...c)
    expect(sat(g)).toBeGreaterThan(sat(GOLD) * 0.9)
  })
  it('leaves a colour already dark enough alone', () => {
    expect(darkenForWhite([8, 8, 8])).toEqual([8, 8, 8])
  })
  it('three stops for three colours; a lone colour gets its darker fall', () => {
    expect(lyricsBackdrop([[200, 40, 50], [30, 60, 170], [235, 200, 60]])!.stops).toHaveLength(3)
    expect(lyricsBackdrop([[30, 60, 170]])!.stops).toHaveLength(2)
  })
  it('greyscale white is darkened to a grey white reads on', () => {
    const d = lyricsBackdrop([[240, 240, 240]])!
    expect(whiteContrast(d.stops[0])).toBeGreaterThanOrEqual(3)
  })
  it('no art: null (today\'s colours)', () => { expect(lyricsBackdrop([])).toBeNull() })
})
