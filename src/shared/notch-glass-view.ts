// THE GLASS VIEW the owner can switch live (2026-11-13; Settings → Notch, "Glass"). Five views, each ONE reading for
// main (which native view under the body, its appearance, or hide) and for the page (the body, the TONE the layers
// paint — GLASS_TONES — and whether to send shapes). Owner, 2026-11-13, after e41c6871's forced-dark glass read as
// glass over his textured wallpaper but as an opaque dark-grey slab over a white page and near-black over a dark
// window: "fix that… make it across all screens… let me toggle it in the settings for now, and I'll let you know
// which one to keep." So nothing is picked for him beyond the default; the Notchy session maps its own wash and dim
// by these ids (GLASS_VIEW_IDS).
//
//   light-clear  "Clearest"      Apple's NSGlassEffectView Clear on the Mac's own appearance, alpha 1; the page paints
//                                NO wash and NO dim — the words are held up by a soft shadow alone (tone 'clearest').
//   light        "Light"         The same glass, plus a faint wash (.12, tone 'light'). THE DEFAULT.
//   clear        "Smoky" (was "Liquid glass" — renamed 2026-11-13: he stayed on it, saw dark smoke and read the label as the liquid glass failing) Apple's glass forced DarkAqua under Notchy's frost (wash .50 + dim .26) — the look
//                                of e41c6871, kept so he can compare. Over a white page it reads as a dark-grey slab.
//   dark-blur    "Dark blur"     NSVisualEffectView .underWindowBackground, DarkAqua, alpha 1, under the frost.
//   dark         "Dark"          No native view (hidden); the frost over a black body. Opaque.
//
// The milk of 2026-10-25 and 2026-11-13 ("milky grey… looks like shit") was the frost painted over Apple's LIGHT glass
// (his Mac runs the light appearance). The light views keep Apple's glass as the Mac draws it and cut the page's tone
// instead; the page cannot read what is behind the window, so on a light tone the words' halo, not the wash, carries
// the contrast (glass.css [data-glass-tone]). Nothing native can be measured from a session; the e2e's c2-light-levels
// renders the tones on a CSS stand-in over his wallpaper, a white page and a black one. PURE; notch-glass-view.test.ts.
export type NativeGlassView = 'light-clear' | 'light' | 'clear' | 'dark-blur' | 'dark'
export const DEFAULT_GLASS_VIEW: NativeGlassView = 'light'
/** Every view, in Settings' order (lightest first). The Notchy session keys its own wash and dim on these. */
export const GLASS_VIEW_IDS: readonly NativeGlassView[] = ['light-clear', 'light', 'clear', 'dark-blur', 'dark']
export const GLASS_VIEWS = GLASS_VIEW_IDS
/** The words in Settings → Notch. */
export const GLASS_VIEW_WORDS: Record<NativeGlassView, string> = { 'light-clear': 'Clearest', light: 'Light', clear: 'Smoky', 'dark-blur': 'Dark blur', dark: 'Dark' }
/**
 * ONE glass (owner, 2026-11-13, after landing again on his saved dark view: "make it work idk why the liquid glass
 * never works. just make it always show the liquid glass updated look"). Then, the same hour: "let me switch between more
 * frosted and less frosted". So only Apple's liquid glass is left: More frosted (Light, wash .20, tuned from his shot)
 * or Less frosted (Clearest). Every other saved value (his 'clear', Dark…) reads as Light. The e2e drives all five.
 */
export const ONE_GLASS = true
export const FROST_VIEWS = ['light', 'light-clear'] as const
export const FROST_WORDS: Record<(typeof FROST_VIEWS)[number], string> = { light: 'More frosted', 'light-clear': 'Less frosted' }
export function savedGlassView(v: unknown, e2e = false): NativeGlassView {
  if (!ONE_GLASS || e2e) return nativeGlassViewOf(v)
  return v === 'light-clear' ? 'light-clear' : 'light'
}
export function nativeGlassViewOf(v: unknown): NativeGlassView { return (GLASS_VIEW_IDS as readonly unknown[]).includes(v) ? (v as NativeGlassView) : DEFAULT_GLASS_VIEW }

/**
 * The tone the page paints over the glass (glass.css --yg-wash / --yg-dim): the wash's alpha (the plum-navy
 * rgba(12, 8, 22, a) Notchy's Home runs) and the fixed black dim.
 *   clearest  no wash, no dim: the glass as Apple draws it, the words on their shadow alone (view light-clear).
 *   light     a faint wash (.12), no dim: a shade under the words, still clearly see-through (view light, the default).
 *   frost     Notchy's frost (.50 + .26; MusicGlass.tsx HOME_WASH / HOME_DIM): views clear, dark-blur and dark.
 */
export type GlassTone = 'clearest' | 'light' | 'frost'
export const GLASS_TONES: Record<GlassTone, { wash: number; dim: number }> = {
  clearest: { wash: 0, dim: 0 },
  light: { wash: 0.2, dim: 0 },   // owner, 2026-11-13 15:2x, on his live shot of Apple's glass: "look 64 but … slightly more frosted, a tiny bit, not much" (.12 → .20)
  frost: { wash: 0.5, dim: 0.26 },
}
export const DEFAULT_GLASS_TONE: GlassTone = 'light'
export function glassToneOf(v: unknown): GlassTone { return v === 'clearest' || v === 'light' || v === 'frost' ? v : DEFAULT_GLASS_TONE }
/** The wash colour for a tone (glass.css --yg-wash): Notchy's plum-navy at the tone's alpha. */
export function glassWash(tone: GlassTone): string { return `rgba(12, 8, 22, ${GLASS_TONES[tone].wash})` }

/** glassStyle's appearance argument (notch_window.mm): 0 DarkAqua, 1 Aqua, 2 the Mac's own. */
export type GlassAppearance = 0 | 1 | 2
export interface GlassViewPlan {
  /** The island's body: black under the layers, or transparent over the native view. */
  body: 'black' | 'transparent'
  /** The page paints GlassLayers (the wash, dim, rim, fade) — always, on every view. */
  layers: true
  /** The tone those layers paint. */
  tone: GlassTone
  /** The page sends the body's box to the native view each frame; off, it sends one hide. */
  shapes: boolean
  /** Main: hide the native view, or style it (glassStyle's material number, alpha, appearance). */
  native: 'hide' | { material: number; alpha: 1; appearance: GlassAppearance }
}
export function glassViewPlan(view: NativeGlassView, kind: string): GlassViewPlan {
  if (view === 'dark' || kind === 'none') return { body: 'black', layers: true, tone: 'frost', shapes: false, native: 'hide' }
  if (view === 'dark-blur') return { body: 'transparent', layers: true, tone: 'frost', shapes: true, native: { material: 21, alpha: 1, appearance: 0 } }   // NSVisualEffectMaterialUnderWindowBackground
  if (view === 'clear') return { body: 'transparent', layers: true, tone: 'frost', shapes: true, native: { material: -1, alpha: 1, appearance: 0 } }   // -1: Apple's glass (notch_window.mm), forced dark
  return { body: 'transparent', layers: true, tone: view === 'light-clear' ? 'clearest' : 'light', shapes: true, native: { material: -1, alpha: 1, appearance: 2 } }   // Apple's glass as the Mac draws it
}
