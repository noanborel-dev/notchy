import { describe, expect, it } from 'vitest'
import { ALBUM_GLASS_ALPHA, ALBUM_TITLE_MIN_CONTRAST, albumGlass, darkenForAlbumGlass, titleContrastOverWhite } from './notchy-album-glass'
import type { Rgb } from './notchy-art-palette'

describe('darkenForAlbumGlass', () => {
  it('keeps a cover already dark enough as it is', () => {
    expect(darkenForAlbumGlass([10, 10, 20])).toEqual([10, 10, 20])
  })
  it.each<[string, Rgb]>([['white', [255, 255, 255]], ['pale yellow', [250, 240, 180]], ['bright green', [40, 220, 60]], ['silver', [200, 200, 205]], ['gold', [212, 175, 55]]])(
    'darkens a pale %s cover until the white title reads ≥ 3:1 over a white page', (_, c) => {
      const d = darkenForAlbumGlass(c)
      expect(titleContrastOverWhite(d)).toBeGreaterThanOrEqual(ALBUM_TITLE_MIN_CONTRAST)
      expect(titleContrastOverWhite(d)).toBeLessThan(ALBUM_TITLE_MIN_CONTRAST + 0.3) // only as far as needed
    })
  it('holds the hue: green stays green', () => {
    const [r, g, b] = darkenForAlbumGlass([40, 220, 60])
    expect(g).toBeGreaterThan(r)
    expect(g).toBeGreaterThan(b)
  })
})

describe('the Brighter pick (2026-11-15)', () => {
  it('floor is 3:1 and the wash is 70 %', () => { expect(ALBUM_TITLE_MIN_CONTRAST).toBe(3); expect(ALBUM_GLASS_ALPHA).toBe(0.7) })
})

describe('albumGlass', () => {
  it('is null with no palette', () => { expect(albumGlass([])).toBeNull() })
  it('draws the cover colours as a 70 % gradient', () => {
    const g = albumGlass([[201, 84, 18], [163, 21, 79], [35, 58, 158]])!
    expect(g.wash).toMatch(/^linear-gradient\(125deg,rgba\(.+,0\.7\) 0%,rgba\(.+,0\.7\) 50%,rgba\(.+,0\.7\) 100%\)$/)
    for (const s of g.stops) expect(titleContrastOverWhite(s)).toBeGreaterThanOrEqual(3)
  })
  it('gives a one-colour cover a darker fall', () => {
    const g = albumGlass([[120, 30, 40]])!
    expect(g.stops).toHaveLength(2)
    expect(g.stops[1][0]).toBeLessThan(g.stops[0][0])
  })
})

describe('INVENTED_COVER_PALETTE', () => {
  it('always gives a glass', async () => {
    const { INVENTED_COVER_PALETTE } = await import('./notchy-album-glass')
    expect(albumGlass(INVENTED_COVER_PALETTE)).not.toBeNull()
  })
})
