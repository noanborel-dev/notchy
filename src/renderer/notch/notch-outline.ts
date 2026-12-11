// The notch's outline as a CSS clip path (copied from the source app's notch-states.ts, 2026-11-29: only the two
// outline functions the island handoff needs).
import { pillOutlineAt } from '../../shared/notch-pill'

export function notchOutline(o: { width: number; height: number; radius: number; ear: number; /** A display with no notch: the floating pill's outline (shared/notch-pill.ts). */ pill?: boolean }): string {
  return notchOutlineAt({ ...o, x: 0 })
}

/**
 * notchOutline drawn `x` px in from the left of the element it clips (2026-11-13, island-handoff.ts): the island another
 * surface handed over, inside the agents body's own box, as the first frame of ONE morph. Same commands as notchOutline,
 * so clip-path interpolates the one into the other.
 */
export function notchOutlineAt(o: { x: number; width: number; height: number; radius: number; ear: number; pill?: boolean }): string {
  // 2026-11-14 (owner: the no-notch display's floating pill): every corner round, no ears.
  if (o.pill) return pillOutlineAt({ x: o.x, width: o.width, height: o.height, radius: o.radius })
  const n = (v: number) => String(Math.round(v * 100) / 100)
  const X = o.x
  const W = Math.max(0, o.width)
  const H = Math.max(0, o.height)
  const e = Math.max(0, Math.min(o.ear, H, W / 2))
  const r = Math.max(0, Math.min(o.radius, H - e, (W - 2 * e) / 2))
  return `path('M ${n(X)} 0 L ${n(X + W)} 0`
    + ` A ${n(e)} ${n(e)} 0 0 0 ${n(X + W - e)} ${n(e)}`
    + ` L ${n(X + W - e)} ${n(H - r)}`
    + ` A ${n(r)} ${n(r)} 0 0 1 ${n(X + W - e - r)} ${n(H)}`
    + ` L ${n(X + e + r)} ${n(H)}`
    + ` A ${n(r)} ${n(r)} 0 0 1 ${n(X + e)} ${n(H - r)}`
    + ` L ${n(X + e)} ${n(e)}`
    + ` A ${n(e)} ${n(e)} 0 0 0 ${n(X)} 0 Z')`
}
