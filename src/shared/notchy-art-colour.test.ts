import { describe, expect, it } from 'vitest'
import { AURORA_PASSED, auroraColours, backdropFromColour, dominantColour, hslCss, parseCssColour, rgbToHsl, spotifyBackdrop } from './notchy-art-colour'

const px = (...rgba: number[][]): Uint8ClampedArray => new Uint8ClampedArray(rgba.flat())

describe('rgbToHsl', () => {
  it('reads the passed plum as a desaturated red at 39 % and 23 %', () => {
    const top = rgbToHsl(0x7a, 0x4a, 0x4e)
    expect(Math.round(top.h)).toBe(355)
    expect(top.s).toBeCloseTo(0.24, 1)
    expect(top.l).toBeCloseTo(0.39, 1)
    const bottom = rgbToHsl(0x4a, 0x2d, 0x2f)
    expect(bottom.l).toBeCloseTo(0.23, 1)
  })
  it('grey has no hue', () => {
    expect(rgbToHsl(128, 128, 128)).toEqual({ h: 0, s: 0, l: 128 / 255 })
  })
})

describe('dominantColour', () => {
  it('is null for no pixels', () => {
    expect(dominantColour(new Uint8ClampedArray(0))).toBeNull()
  })
  it('ignores the white and black of a cover and finds its colour', () => {
    const c = dominantColour(px([255, 255, 255, 255], [0, 0, 0, 255], [0, 0, 0, 255], [40, 90, 200, 255], [30, 80, 190, 255]))
    expect(c).not.toBeNull()
    expect(c!.h).toBeGreaterThan(210)
    expect(c!.h).toBeLessThan(235)
    expect(c!.s).toBeGreaterThan(0.6)
  })
  it('averages reds either side of 0° as red, not cyan', () => {
    const c = dominantColour(px([220, 40, 60, 255], [220, 40, 80, 255], [220, 60, 40, 255]))!
    expect(c.h < 30 || c.h > 330).toBe(true)
  })
  it('skips transparent pixels', () => {
    const c = dominantColour(px([0, 255, 0, 0], [200, 30, 30, 255]))!
    expect(c.h < 10 || c.h > 350).toBe(true)
  })
  it('a grey sleeve is grey at its mean lightness, not a random hue', () => {
    const c = dominantColour(px([40, 40, 40, 255], [200, 200, 200, 255], [120, 121, 120, 255]))!
    expect(c.s).toBe(0)
    expect(c.l).toBeCloseTo(0.47, 1)
  })
})

describe('spotifyBackdrop', () => {
  it('draws the passed plum from a cover of the plum tint', () => {
    const b = spotifyBackdrop({ h: 355, s: 0.24, l: 0.5 })
    expect(b.background).toBe('linear-gradient(180deg,hsl(355 24% 39%) 0%,hsl(355 24% 23%) 100%)')
    expect(b.wash).toBe('hsla(355 24% 22% / 0.44)')
  })
  it('keeps the colour dark under white type whatever the cover: lightness is the passed card’s', () => {
    const b = spotifyBackdrop({ h: 60, s: 1, l: 0.95 })
    expect(b.background).toContain('39%')
    expect(b.background).toContain('23%')
    expect(b.background).not.toContain('95%')
  })
  it('caps a neon sleeve at 60 % saturation and lifts a dull one to the plum’s 24 %', () => {
    expect(spotifyBackdrop({ h: 120, s: 1, l: 0.5 }).background).toContain('hsl(120 60% 39%)')
    expect(spotifyBackdrop({ h: 200, s: 0.05, l: 0.5 }).background).toContain('hsl(200 24% 39%)')
  })
  it('a grey cover stays grey', () => {
    expect(spotifyBackdrop({ h: 0, s: 0, l: 0.5 }).background).toBe('linear-gradient(180deg,hsl(0 0% 39%) 0%,hsl(0 0% 23%) 100%)')
  })
  it('hslCss rounds', () => {
    expect(hslCss({ h: 10.4, s: 0.256, l: 0.391 })).toBe('hsl(10 26% 39%)')
  })
})

describe('backdropFromColour (the helper’s own song colour)', () => {
  it('parses hex and rgb', () => {
    expect(parseCssColour('#7a4a4e')).toEqual([122, 74, 78])
    expect(parseCssColour('#abc')).toEqual([170, 187, 204])
    expect(parseCssColour('rgb(10, 20, 30)')).toEqual([10, 20, 30])
    expect(parseCssColour('rgba(10 20 30 / .5)')).toEqual([10, 20, 30])
    expect(parseCssColour('plum')).toBeNull()
  })
  it('is the colour at the top, darker below, and a .44 wash', () => {
    const b = backdropFromColour('#7a4a4e', 'plum-wash')
    expect(b.background).toBe('linear-gradient(180deg,rgb(122,74,78) 0%,rgb(76,46,48) 100%)')
    expect(b.wash).toBe('rgba(122,74,78,0.44)')
  })
  it('uses an unparseable colour flat, with the fallback wash', () => {
    expect(backdropFromColour('var(--x)', 'plum-wash')).toEqual({ background: 'var(--x)', wash: 'plum-wash' })
  })
})

describe('the lyrics card\'s aurora (home-v2)', () => {
  it('no colour, or a grey cover: the passed four', () => {
    expect(auroraColours(null)).toBe(AURORA_PASSED)
    expect(auroraColours({ h: 0, s: 0, l: 0.5 })).toBe(AURORA_PASSED)
  })
  it('a colour: four fields turning from cool and dark to warm and light round its hue', () => {
    const c = auroraColours({ h: 220, s: 0.5, l: 0.4 })
    expect(c).toHaveLength(4)
    expect(c[0]).toBe('hsl(130 40% 33%)')
    expect(c[1]).toBe('hsl(220 50% 36%)')
    expect(c[3]).toBe('hsl(280 60% 60%)')
  })
})
