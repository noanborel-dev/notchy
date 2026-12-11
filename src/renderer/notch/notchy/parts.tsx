// Notchy's small parts, for other notch surfaces to import (the Agents session's C2 · Lifted list, 2026-11-12; owner:
// "their designs are super clean… our check mark really looks like shit"). One module, never copies. Every value is
// from a passed mockup in docs/design/notchy/mockups/, named at each part. The screens keep their own copies for now
// (pixel-checked against their mockups); moving them onto these is a later, re-checked step.
import type { CSSProperties, ReactNode } from 'react'
export { Warn, Tile, LineMoon } from './screens/MissedCard'
export { Moon, MoonBadge, FOCUS } from './screens/FocusShared'

/** checkmark.circle.fill, drawn (the what-you-missed card's first version; grey #8e8e8e at 18 pt, blue for "finished"). */
export const Check = ({ colour }: { colour: string }): JSX.Element => (
  <svg viewBox="0 0 26 26"><circle cx="13" cy="13" r="12.5" fill={colour} /><path d="M7.6 13.5l3.7 3.6 7.3-7.6" fill="none" stroke="#000" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
)
export { TabsPill } from './TabsPill'

/** The board's palette (every card mockup's :root). */
export const NOTCHY_COLOURS = {
  t1: '#f2f2f2', t2: '#8e8e8e',
  blue: '#4BA5F1', blueFill: '#002A58', blueSolid: '#0A84FF',
  greyFill: '#4D4D4D', red: '#FF453A', green: '#30D158', focus: '#5E5CE6' /* Apple's Focus indigo, the owner's call 2026-11-13 (FocusShared.tsx) */, orange: '#FF9F0A',
} as const
const SF = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Helvetica Neue", sans-serif'

/**
 * A button as the cards draw it. `big`: the card's one action, the AirDrop Accept capsule (46 tall, 17 semibold; meetings
 * Join). `row`: an answer on a row (28 tall, 13 semibold; the what-you-missed card). Kinds: `primary` blue on dark blue
 * (never white on blue), `secondary` white on grey #4D4D4D, `plain` grey text at the same hit height, `solid` system blue
 * with a white label (Join at start time: "only the fill escalates").
 */
export function Capsule({ kind = 'primary', size = 'row', children, onClick, style, label }: { kind?: 'primary' | 'secondary' | 'plain' | 'solid'; size?: 'big' | 'row'; children: ReactNode; onClick?: () => void; style?: CSSProperties; label?: string }): JSX.Element {
  const big = size === 'big'
  const c = NOTCHY_COLOURS
  const look = kind === 'primary' ? { background: c.blueFill, color: c.blue } : kind === 'solid' ? { background: c.blueSolid, color: '#fff' } : kind === 'secondary' ? { background: c.greyFill, color: '#fff' } : { background: 'none', color: c.t2 }
  return (
    <button
      type="button"
      aria-label={label}
      onClick={(e) => { e.stopPropagation(); onClick?.() }}
      style={{
        all: 'unset', boxSizing: 'border-box', cursor: 'default', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
        height: big ? 46 : 28, borderRadius: big ? 23 : 14, padding: big ? '0 18px' : kind === 'plain' ? '0 6px' : '0 12px',
        font: `600 ${big ? 17 : 13}px/${big ? 46 : 28}px ${SF}`, letterSpacing: big ? '-.2px' : '-.1px', whiteSpace: 'nowrap',
        transition: 'background-color .25s, color .25s', ...look, ...style,
      }}
    >{children}</button>
  )
}

/**
 * A ring: a status or a small progress. Defaults are the timer's compact ring (20 pt, 2.4 stroke, the tint at 28% for
 * the track); AirDrop's send ring is `size 66, stroke 3, colour #0A84FF, track #3A3A3C`; AirPods' battery ring is
 * `colour #46E674, track #0F451F`. `frac` 0–1 runs clockwise from 12.
 */
export function Ring({ frac, size = 20, stroke = 2.4, colour = NOTCHY_COLOURS.orange, track }: { frac: number; size?: number; stroke?: number; colour?: string; track?: string }): JSX.Element {
  const r = size / 2 - stroke / 2, c = size / 2, L = 2 * Math.PI * r
  const f = Math.max(0, Math.min(1, frac))
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} style={{ display: 'block' }}>
      <circle cx={c} cy={c} r={r} fill="none" stroke={track ?? colour} strokeOpacity={track ? 1 : 0.28} strokeWidth={stroke} />
      <circle cx={c} cy={c} r={r} fill="none" stroke={colour} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={L.toFixed(2)} strokeDashoffset={(L * (1 - f)).toFixed(2)} transform={`rotate(-90 ${c} ${c})`} style={{ transition: 'stroke-dashoffset .3s ease-out' }} />
    </svg>
  )
}

/** A status dot (the compact pills' one glyph-sized mark): 8 pt by default. */
export function Dot({ colour = NOTCHY_COLOURS.green, size = 8 }: { colour?: string; size?: number }): JSX.Element {
  return <span style={{ display: 'inline-block', width: size, height: size, borderRadius: '50%', background: colour, flex: 'none' }} />
}
