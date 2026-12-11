// The frosted glass the owner picked (2026-11-12, "a bit more readable"): the passed material of
// docs/design/notchy/mockups/glass-frosted/glass.css, painted INSIDE a glass island (Island `glass`): where macOS's
// glass is on, the island's fill is clear and the native view blurs the desk under it, so the lens layer (`.lg-glass`,
// the desk clone blurred and refracted) is not drawn here — only what sits over it: the wash with its lit band and
// bottom shade, the adaptive dim, the specular rim and lower lip, and the notch's black fading into the glass. Black
// look (no glass): nothing is drawn, exactly as the mockup without `&glass`.
//
// The adaptive dim (`--ny-glass-dim`, 0–1; glass.css: the desk's luminance under the card → .34·clamp((L−.30)/.40) +
// .22·clamp((L−.70)/.30), over .56) is read from the stage; nothing sets it yet, so it is a dark desk's 0 — on a pale
// desk the type is a shade lighter than the passed render (music6-*-glass.jpg had .225 on the light ribbons).
import { useContext, type ReactNode } from 'react'
import { IslandFrame } from '../Island'
import './glass-frost.css'

/** True where this island's fill is macOS's glass (the stage's glass, and the island asked for it). */
export const useGlass = (): boolean => !!useContext(IslandFrame).glass

/** The hairline under a glass island's bottom edge: the only thing the frost draws outside the island (glass.css --lg-under). */
export const GLASS_UNDER = '0 1px 0 0 rgba(0,0,0,.15)'

/**
 * `wash`: the cool navy by default; Spotify's card passes the album's plum (the mockup's `--lg-wash`). `r`: the island's
 * corner. `tint`: a page's own colour layer (the lyrics card's aurora, home-v2 base.css `.g-tint`) — between the dim and
 * the rim, so the specular rim and the notch's black fade stay on top of it.
 */
export function Frost({ wash, r = 40, dim, tint, keepWash }: { wash?: string; r?: number; /** The wash at full strength whatever Settings → Notch → Glass says (the music card's album glass, look B, 2026-11-15: legibility over a white page is the point). */ keepWash?: boolean; /** A FIXED dim (black, 0–1) in place of the adaptive one. */ dim?: number; tint?: ReactNode }): JSX.Element {
  return (
    <div className="ny-frost" aria-hidden style={{ ['--lg-radius' as string]: `${r}px`, ...(wash ? { ['--lg-wash' as string]: wash } : {}) }}>
      <div className="body" style={keepWash ? { opacity: 1 } : undefined} />
      <div className="dim" style={dim !== undefined ? { opacity: `calc(${dim} * var(--ny-glass-dimk, 1))` } : undefined} />
      {tint !== undefined && <div className="tint">{tint}</div>}
      <div className="rim" />
      <div className="fade" />
    </div>
  )
}

/**
 * Home's glass takes the what-you-missed card's tone (the board's call after review v2, 2026-11-12): the plum-navy wash
 * at 50 % and a FIXED black .26 over the native Clear glass (docs/design/notchy/missed-glass/missed-glass.css). Without
 * a fixed dim Home went pale over a white window and failed 3:1 — the running tiles' counts (1.61:1) and the passed
 * controls too (rewind 2.02, pause 2.17, times 2.8–2.9). Moves onto src/renderer/shared/glass/ with the end card.
 */
export const HOME_WASH = 'rgba(12, 8, 22, .50)'
export const HOME_DIM = 0.26
