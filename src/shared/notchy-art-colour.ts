// The song's colour behind Spotify's card and lyrics (owner, 2026-11-13: "like Spotify's lyrics card — the song's colour
// as the background"). Spotify paints its now-playing and lyrics views with the album's dominant colour, darkened so
// white type reads. The renderer draws the album art onto a small canvas and hands the pixels here (MusicParts.tsx
// useArtColour); this is the pure part: pick the colour, then the gradient and the glass wash at the passed card's own
// lightnesses — the passed plum (music-home-lyrics.html v6: #7a4a4e → #4a2d2f, wash rgba(74,40,46,.44)) IS this recipe
// applied to the invented cover, so a cover of that tint draws the passed render. PURE; notchy-art-colour.test.ts.

export interface Hsl { /** 0–360 */ h: number; /** 0–1 */ s: number; /** 0–1 */ l: number }

export function rgbToHsl(r: number, g: number, b: number): Hsl {
  const R = r / 255, G = g / 255, B = b / 255
  const max = Math.max(R, G, B), min = Math.min(R, G, B)
  const l = (max + min) / 2
  const d = max - min
  if (d < 1e-6) return { h: 0, s: 0, l }
  const s = d / (1 - Math.abs(2 * l - 1))
  let h: number
  if (max === R) h = ((G - B) / d) % 6
  else if (max === G) h = (B - R) / d + 2
  else h = (R - G) / d + 4
  h *= 60
  if (h < 0) h += 360
  return { h, s, l }
}

/** `hsl(h s% l%)` / `hsla(…)`, rounded for a stable string (the Island's inline background). */
export function hslCss(c: Hsl, alpha?: number): string {
  const h = Math.round(c.h), s = Math.round(c.s * 100), l = Math.round(c.l * 100)
  return alpha === undefined ? `hsl(${h} ${s}% ${l}%)` : `hsla(${h} ${s}% ${l}% / ${alpha})`
}

/** Below this share of coloured weight a cover is grey (a black-and-white sleeve): its average grey is the colour. */
const GREY_BELOW = 0.015

/**
 * The dominant colour of the sampled pixels (RGBA bytes, any size): each pixel weighted by its saturation and by how
 * mid-light it is — a cover's white sky and black type say nothing about its colour — the hue averaged as a vector
 * so reds either side of 0° do not cancel. A grey cover gives a grey (s 0) at its mean lightness. Empty → null.
 */
export function dominantColour(px: ArrayLike<number>): Hsl | null {
  let n = 0, wsum = 0, x = 0, y = 0, ssum = 0, lsum = 0, lAll = 0
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3] < 128) continue
    const c = rgbToHsl(px[i], px[i + 1], px[i + 2])
    n++
    lAll += c.l
    const mid = Math.max(0, 1 - Math.abs(c.l - 0.5) * 1.8)
    const w = c.s * c.s * mid
    if (w <= 0) continue
    const a = (c.h * Math.PI) / 180
    x += Math.cos(a) * w; y += Math.sin(a) * w
    ssum += c.s * w; lsum += c.l * w; wsum += w
  }
  if (!n) return null
  if (wsum / n < GREY_BELOW) return { h: 0, s: 0, l: lAll / n }
  let h = (Math.atan2(y, x) * 180) / Math.PI
  if (h < 0) h += 360
  return { h, s: ssum / wsum, l: lsum / wsum }
}

export interface ArtBackdrop { /** The island's fill (black look): the colour, lighter at the top. */ background: string; /** The frost's wash over macOS's glass. */ wash: string }

/** The passed plum's lightnesses (#7a4a4e → #4a2d2f) and the wash's (#4a282e at .44): white type on them reads ≥ 7:1. */
const TOP_L = 0.39
const BOTTOM_L = 0.23
const WASH_L = 0.22
const WASH_A = 0.44

/**
 * The backdrop Spotify's card and lyrics sit on, from the cover's colour: its hue, its saturation kept between the
 * plum's .24 and .6 (a neon sleeve must not glow under the type; a grey one stays grey), at the passed lightnesses.
 */
export function spotifyBackdrop(c: Hsl): ArtBackdrop {
  const s = c.s === 0 ? 0 : Math.min(0.6, Math.max(0.24, c.s))
  const top = hslCss({ h: c.h, s, l: TOP_L })
  const bottom = hslCss({ h: c.h, s, l: BOTTOM_L })
  return { background: `linear-gradient(180deg,${top} 0%,${bottom} 100%)`, wash: hslCss({ h: c.h, s: Math.min(s, 0.5), l: WASH_L }, WASH_A) }
}

/** `#rgb`, `#rrggbb`, `rgb(…)` / `rgba(…)` → [r, g, b], else null (the helper's colour strings; never trusted to parse). */
export function parseCssColour(s: string): [number, number, number] | null {
  const t = s.trim()
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(t)
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1]
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/i.exec(t)
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])].map((v) => Math.min(255, v)) as [number, number, number]
  return null
}

/**
 * The backdrop from a colour the helper already chose and darkened (MusicData.lyricsColors.background, the song's
 * own): that colour at the top, a third darker at the bottom (the passed card's fall), and the wash at .44 for the
 * glass. A string that does not parse is used flat, with the plum's wash.
 */
export function backdropFromColour(background: string, fallbackWash: string): ArtBackdrop {
  const c = parseCssColour(background)
  if (!c) return { background, wash: fallbackWash }
  const [r, g, b] = c
  const dark = (v: number): number => Math.round(v * 0.62)
  return {
    background: `linear-gradient(180deg,rgb(${r},${g},${b}) 0%,rgb(${dark(r)},${dark(g)},${dark(b)}) 100%)`,
    wash: `rgba(${r},${g},${b},${WASH_A})`,
  }
}

/**
 * The lyrics card's colour layer (home-v2 lyrics.html .aurora): four soft moving fields in the album's navy, plum, coral
 * and amber — the passed four are the invented cover's, and ARE this recipe on its plum (h ≈ 318): the base hue turned
 * back 90° at a cooler, darker tone, the base itself, forward 30° warmer and lighter, forward 60° lightest. From the
 * song's colour when known (lyricsColors.background, or the cover's dominant colour); the passed four with none.
 */
export const AURORA_PASSED: readonly [string, string, string, string] = ['#2a3a7c', '#7a3c6c', '#c4573f', '#e29a52']
export function auroraColours(c: Hsl | null): readonly [string, string, string, string] {
  if (!c || c.s === 0) return AURORA_PASSED
  const s = Math.min(0.6, Math.max(0.3, c.s))
  const at = (dh: number, ds: number, l: number): string => hslCss({ h: (c.h + dh + 360) % 360, s: Math.min(1, s + ds), l })
  return [at(-90, -0.1, 0.33), at(0, 0, 0.36), at(30, 0.05, 0.51), at(60, 0.1, 0.6)]
}

/** The neutral dark the lyrics card waits on while a cover's palette is decoded (2026-11-15). */
export const AURORA_WAITING: readonly [string, string, string, string] = ['#1b1d24', '#20222b', '#181a20', '#22242c']
/**
 * What the lyrics card paints this frame (2026-11-15, owner: "on every song, the lyrics card first flashes a random
 * colour, then switches to the album-art gradient"). While a cover is still being decoded it NEVER shows the passed
 * colours: the previous song's fields (cross-fading, music.css) or a neutral dark. The passed four are only for a song
 * with no art, or art that could not be read.
 */
export function auroraWhileDecoding(o: { hasArt: boolean; settled: boolean; ready: readonly string[] | null; previous: readonly string[] | null }): readonly string[] {
  if (o.ready) return o.ready
  if (o.hasArt && !o.settled) return o.previous ?? AURORA_WAITING
  return AURORA_PASSED
}
