// Look B "Album glass" for the Notchy music card (owner's pick, 2026-11-15). The ask: over bright pages the clear
// liquid-glass card could not be read — "certain pages where you really can't [read]… I think Spotify is one of the only
// ones" (that already had a colour behind it). Of three looks (adaptive tint, album glass, frosted backing;
// .claude/notch-looks/music-readable-2026-11-15/b.png) he picked B: the glass is tinted with the album cover's colours at
// ~58 % (now 70 %, see below) on every background, artist and times lifted to ~82 % white. A pale cover is darkened until the white title
// reads at ≥ 4.5:1 (now 3:1) even with a plain WHITE page showing through the 42 % the tint leaves (the worst case: a spreadsheet).
// 2026-11-15, owner picked "Brighter" after seeing the first build (a muted mauve next to the bright mock-up b.png):
// the title is large bold text, so its floor drops from 4.5:1 to 3:1 (WCAG AA large text) and the wash rises .58 → .70,
// so the cover's colour shows; the title keeps its drop-shadow halo (music.css `--halo`) to read on top of it.
// PURE; notchy-album-glass.test.ts. The palette comes from notchy-art-palette.ts (gold accents kept).
import { luminance, type Rgb } from './notchy-art-palette'

/** The tint's opacity over the native glass (mock-up page.html, `.B .card .fx`). */
export const ALBUM_GLASS_ALPHA = 0.7
/** The title's floor: WCAG AA for LARGE text (17px bold title; was 4.5 for normal text before "Brighter"). */
export const ALBUM_TITLE_MIN_CONTRAST = 3
/** Artist and times on the album glass (mock-up `.B .artist,.B .prog` .82). */
export const ALBUM_TEXT_2 = 'rgba(255,255,255,.82)'

const lin = (v: number): number => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const unlin = (c: number): number => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)))

/** The colour a tint of `c` at `alpha` shows over `under` (CSS composites in sRGB). */
export const over = (c: Rgb, alpha: number, under: Rgb = [255, 255, 255]): Rgb =>
  [0, 1, 2].map((i) => Math.round(c[i] * alpha + under[i] * (1 - alpha))) as unknown as Rgb

/** White's contrast on the tint as it shows over a white page. */
export const titleContrastOverWhite = (c: Rgb, alpha = ALBUM_GLASS_ALPHA): number => 1.05 / (luminance(over(c, alpha)) + 0.05)

/**
 * The colour darkened (in linear light, so the hue holds) only as far as white text needs to reach `min` with a white
 * page under the tint. Black at .70 over white reaches ~7:1, so 3 is always reachable. Already dark enough → as is.
 */
export function darkenForAlbumGlass(c: Rgb, alpha = ALBUM_GLASS_ALPHA, min = ALBUM_TITLE_MIN_CONTRAST): Rgb {
  if (titleContrastOverWhite(c, alpha) >= min) return c
  let lo = 0, hi = 1 // scale on linear light: lo always passes, hi fails
  const at = (k: number): Rgb => [unlin(lin(c[0]) * k), unlin(lin(c[1]) * k), unlin(lin(c[2]) * k)]
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (titleContrastOverWhite(at(m), alpha) >= min) lo = m; else hi = m }
  return at(lo)
}

/**
 * The card's album glass: a 125° gradient of the cover's (up to 3) darkened colours at ALBUM_GLASS_ALPHA — the frost's
 * wash. A one-colour cover gets that colour and a darker fall of it. Empty palette → null (the caller keeps its wash).
 */
export function albumGlass(palette: readonly Rgb[], alpha = ALBUM_GLASS_ALPHA): { wash: string; stops: Rgb[] } | null {
  if (!palette.length) return null
  let stops = palette.slice(0, 3).map((c) => darkenForAlbumGlass(c, alpha))
  if (stops.length === 1) { const c = stops[0]; stops = [c, [Math.round(c[0] * 0.6), Math.round(c[1] * 0.6), Math.round(c[2] * 0.6)]] }
  const at = stops.length === 3 ? ['0%', '50%', '100%'] : ['0%', '100%']
  const wash = `linear-gradient(125deg,${stops.map((c, i) => `rgba(${c[0]},${c[1]},${c[2]},${alpha}) ${at[i]}`).join(',')})`
  return { wash, stops }
}

/**
 * The invented cover's colours (FakeCover.tsx's sunset; the mock-up's own gradient) — the glass when there is no art,
 * or until a real cover's palette is read, so a card is never the clear glass the owner could not read over white.
 */
export const INVENTED_COVER_PALETTE: readonly Rgb[] = [[201, 84, 18], [163, 21, 79], [35, 58, 158]]
