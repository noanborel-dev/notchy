// The lyrics card's colours from the album art (owner's open item, 2026-11-15, docs/engineering/notchy-lyrics.md): the
// 2–3 most DISTINCT dominant colours, not an average. The old pick (notchy-art-colour.ts dominantColour) averaged the
// hue by saturation, so Ed Sheeran's "x" — a bright green square with a black X — came out a muddy dark green. Here the
// cover's pixels (a 32×32 canvas draw, MusicParts.tsx) are clustered in Lab, near-duplicates merged, and the colours
// picked by population while staying far apart; then each is darkened only as far as white lyrics need (≥ 3:1). Runs on
// the Mac (the renderer's canvas); nothing leaves it. PURE; notchy-art-palette.test.ts.

export type Rgb = readonly [number, number, number]
type Lab = readonly [number, number, number]

const lin = (v: number): number => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const unlin = (c: number): number => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)))

/** sRGB → CIE Lab (D65). */
export function rgbToLab([r, g, b]: Rgb): Lab {
  const R = lin(r), G = lin(g), B = lin(b)
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047)
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B)
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
/** CIE76 distance: ~2 is just noticeable, ~25 a different colour. */
export const deltaE = (a: Lab, b: Lab): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Clusters closer than this are one colour (a cover's shading and anti-aliased edges). */
const MERGE_DE = 20
/** A second or third colour must be at least this far from every one already picked… */
const DISTINCT_DE = 32
/** …and cover at least this share of the cover (a thin outline or a logo is not the cover's colour). */
const MIN_SHARE = 0.06

/** A cluster this saturated (Lab chroma) is a colour, not a grey: it may be the cover's accent, and never merges into a grey. */
const ACCENT_CHROMA = 20
/** An accent is kept from this share of the cover (owner: "any accent colours that have at least 10–20 percent")… */
const ACCENT_SHARE = 0.10
/** …or from this share when it is vivid (gold, a saturated red). */
const VIVID_CHROMA = 45
const VIVID_SHARE = 0.08
const chromaOf = (l: Lab): number => Math.hypot(l[1], l[2])
/** A grey and a colour are never one cluster, however close in Lab (a dark gold sits ~20 from a dark grey). */
const sameKind = (a: Lab, b: Lab): boolean => (chromaOf(a) >= ACCENT_CHROMA) === (chromaOf(b) >= ACCENT_CHROMA)

interface Cluster { lab: [number, number, number]; rgb: [number, number, number]; n: number }

/**
 * The cover's 1–3 most distinct dominant colours, most populous first (RGBA bytes, any size; a transparent pixel is
 * skipped). Greedy clustering in Lab, a few k-means passes to settle the centres, near-duplicates merged, then picked by
 * population under DISTINCT_DE, with a saturated accent of ≥ 10 % (≥ 8 % vivid) kept ahead of a third neutral. Empty → [].
 */
export function artPalette(px: ArrayLike<number>, max = 3): Rgb[] {
  const pts: { lab: Lab; rgb: Rgb }[] = []
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3] < 128) continue
    const rgb: Rgb = [px[i], px[i + 1], px[i + 2]]
    pts.push({ lab: rgbToLab(rgb), rgb })
  }
  if (!pts.length) return []
  // Seed: each pixel joins the first centre within MERGE_DE, else starts one.
  let cs: Cluster[] = []
  for (const p of pts) {
    const c = cs.find((k) => deltaE(k.lab, p.lab) < MERGE_DE && sameKind(k.lab, p.lab))
    if (c) { const w = 1 / (c.n + 1); for (let j = 0; j < 3; j++) c.lab[j] += (p.lab[j] - c.lab[j]) * w; c.n++ }
    else cs.push({ lab: [...p.lab] as [number, number, number], rgb: [0, 0, 0], n: 1 })
  }
  // Settle: k-means (Lloyd) passes over the seeds; the centres' RGB is the members' mean.
  for (let pass = 0; pass < 4; pass++) {
    const acc = cs.map(() => ({ l: [0, 0, 0], c: [0, 0, 0], n: 0 }))
    for (const p of pts) {
      let best = 0, bd = Infinity
      for (let k = 0; k < cs.length; k++) { const d = deltaE(cs[k].lab, p.lab); if (d < bd) { bd = d; best = k } }
      const a = acc[best]
      for (let j = 0; j < 3; j++) { a.l[j] += p.lab[j]; a.c[j] += p.rgb[j] }
      a.n++
    }
    cs = acc.filter((a) => a.n).map((a) => ({ lab: a.l.map((v) => v / a.n) as [number, number, number], rgb: a.c.map((v) => v / a.n) as [number, number, number], n: a.n }))
    // Merge centres that drifted together.
    cs.sort((x, y) => y.n - x.n)
    const merged: Cluster[] = []
    for (const c of cs) {
      const into = merged.find((m) => deltaE(m.lab, c.lab) < MERGE_DE && sameKind(m.lab, c.lab))
      if (!into) { merged.push(c); continue }
      const t = into.n + c.n
      for (let j = 0; j < 3; j++) { into.lab[j] = (into.lab[j] * into.n + c.lab[j] * c.n) / t; into.rgb[j] = (into.rgb[j] * into.n + c.rgb[j] * c.n) / t }
      into.n = t
    }
    cs = merged
  }
  cs.sort((x, y) => y.n - x.n)
  const total = pts.length
  const share = (c: Cluster): number => c.n / total
  const distinct = (c: Cluster, from: readonly Cluster[]): boolean => from.every((p) => deltaE(p.lab, c.lab) >= DISTINCT_DE)
  // 1. The largest cluster. 2. The cover's ACCENT, when it has one: the most saturated cluster that is distinct and covers
  // ACCENT_SHARE (VIVID_SHARE when vivid) — even when two big neutrals outnumber it. Owner, 2026-11-15: Daft Punk's
  // "Random Access Memories" (silver and gold helmet on black) came out grey/black only, because black, light silver and
  // a darker silver filled all three places by population; he expects "grey, gold and black". 3. The rest by population.
  const picked: Cluster[] = [cs[0]]
  const accent = cs
    .filter((c) => c !== cs[0] && chromaOf(c.lab) >= ACCENT_CHROMA && share(c) >= (chromaOf(c.lab) >= VIVID_CHROMA ? VIVID_SHARE : ACCENT_SHARE) && distinct(c, picked))
    .sort((x, y) => chromaOf(y.lab) - chromaOf(x.lab))[0]
  if (accent && max > 1) picked.push(accent)
  for (const c of cs) {
    if (picked.length >= max) break
    if (picked.includes(c) || share(c) < MIN_SHARE) continue
    if (distinct(c, picked)) picked.push(c)
  }
  // Most populous first, as before (the gradient's first stop is the cover's main colour).
  picked.sort((x, y) => y.n - x.n)
  return picked.map((c) => c.rgb.map((v) => Math.round(v)) as unknown as Rgb)
}

/** WCAG relative luminance, 0–1. */
export const luminance = ([r, g, b]: Rgb): number => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
/** White text's contrast on this colour (WCAG). */
export const whiteContrast = (c: Rgb): number => 1.05 / (luminance(c) + 0.05)

/** The lyrics' floor: white lines on the card read at ≥ 3:1 (WCAG large text — the lit line is 22 px bold). */
export const LYRICS_MIN_CONTRAST = 3

/**
 * The colour darkened only as far as white needs to reach `min` — scaled in linear light, so hue and saturation hold
 * (bright green stays green, not olive). A colour already dark enough is returned as it is.
 */
export function darkenForWhite(c: Rgb, min = LYRICS_MIN_CONTRAST): Rgb {
  const L = luminance(c)
  const maxL = 1.05 / min - 0.05 - 0.004 // a hair under, against rounding
  if (L <= maxL) return c
  const k = maxL / L
  return [unlin(lin(c[0]) * k), unlin(lin(c[1]) * k), unlin(lin(c[2]) * k)]
}

const css = (c: Rgb): string => `rgb(${c[0]},${c[1]},${c[2]})`

/**
 * The lyrics card's backdrop from the palette: a soft 2–3-stop diagonal gradient of the darkened colours, and the four
 * soft fields the card already moves (the aurora) in the same colours, so it keeps its motion and halo. A one-colour
 * cover gets that colour and a darker fall of it. Empty palette → null (the caller keeps today's colours).
 */
export function lyricsBackdrop(palette: readonly Rgb[]): { background: string; fields: readonly [string, string, string, string]; stops: Rgb[] } | null {
  if (!palette.length) return null
  let stops = palette.slice(0, 3).map((c) => darkenForWhite(c))
  if (stops.length === 1) { const c = stops[0]; stops = [c, [Math.round(c[0] * 0.55), Math.round(c[1] * 0.55), Math.round(c[2] * 0.55)]] }
  const at = stops.length === 3 ? ['0%', '55%', '100%'] : ['0%', '100%']
  const background = `linear-gradient(135deg,${stops.map((c, i) => `${css(c)} ${at[i]}`).join(',')})`
  const f = (i: number): string => css(stops[i % stops.length])
  return { background, fields: [f(0), f(1), f(2), f(0)], stops }
}
