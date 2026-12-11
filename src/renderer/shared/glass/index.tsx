// The frosted glass, the page's half: the layers the notch paints over the native blur, and the tokens other surfaces read.
// glass.css carries the numbers and says where they come from; this file only mounts them. One module — the Notchy
// screens (src/renderer/notch/notchy/, on worktree-notchy-screens until it merges) import it next, never a copy.
import './glass.css'
import { GLASS_TONES, glassWash, type GlassTone } from '../../../shared/notch-glass-view'

/** The glass's palette, for inline styles that cannot read the CSS variables (an SVG stroke, a transition target). */
export const GLASS = {
  text: '#fff',
  text2: 'rgba(255,255,255,.72)',
  text3: 'rgba(255,255,255,.92)',   /* small secondary text on a lifted row (toolkit review: dimmer fails 3:1 over white) */
  icon: 'rgba(255,255,255,.48)',
  slabStatus: '#ff5a4e',   /* "Needs you" on the brand-blue slab: red (glass.css --yg-slab-status) */
  /** The glyph halo on every label on the glass (glass.css --yg-halo). */
  halo: 'drop-shadow(0 0 6px rgba(0,0,0,.28)) drop-shadow(0 1px 1px rgba(0,0,0,.25))',
} as const

/**
 * The frost's tone over the island's body — NotchIndicator mounts it under the content when the native glass is there
 * (glassKind !== 'none'; the body is then transparent, not '#000'). `band` is the hardware row the page draws (the black
 * runs to 14 px above its foot and is gone 3 px below it; the housing is its own core); `ear` keeps the wash, the dim and the rim out of the shoulders, which the fade paints
 * black edge to edge; `radius` is the island's bottom corner. `ready`: the native view is under the body — until then
 * the dim is opaque (glass.css), so the desk never shows sharp through the transparent window. `tone` (2026-11-13,
 * shared/notch-glass-view.ts GLASS_TONES): the wash and dim this surface paints — the default view's light tone, or
 * Notchy's frost (glass.css's own numbers) when none is given.
 */
export function GlassLayers({ band, notchWidth, ear, radius, topRadius = 0, ready, tone }: { band: number; /** The housing's width, for its own black core (185 on a 14"). */ notchWidth?: number; ear: number; radius: number; /** The no-notch display's floating pill rounds its top corners too (shared/notch-pill.ts). */ topRadius?: number; ready: boolean; tone?: GlassTone }): JSX.Element {
  const inset = { left: ear, right: ear }
  const vars: Record<string, string> = { '--yg-notch-h': `${Math.round(band)}px`, '--yg-radius': `${radius}px`, '--yg-radius-top': `${topRadius}px` }
  if (notchWidth) vars['--yg-notch-w'] = `${Math.round(notchWidth)}px`
  if (tone) { vars['--yg-wash'] = glassWash(tone); vars['--yg-dim'] = String(GLASS_TONES[tone].dim) }
  return (
    <div aria-hidden data-glass-layers data-glass-ready={ready ? 'true' : 'false'} data-glass-tone={tone} className="yg-glass"
      style={vars as React.CSSProperties}>
      <div className="yg-wash" style={inset} />
      <div className="yg-dim" style={inset} />
      <div className="yg-rim" style={inset} />
      {/* The pill has no housing to join (owner, 2026-11-14: "you don't need to have a darker top part… the whole thing…
          just a liquid glass"): no black fade on top, one even glass. */}
      {!topRadius && <div className="yg-fade" />}
    </div>
  )
}
