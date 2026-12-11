// The row of round black bubbles beside the closed notch and the pill (owner, 2026-11-14, look C of
// .claude/notch-looks/rings-separated-2026-11-14/c.png: "Yours left, theirs right").
//
// The agent rings left the band: each count ring (ring-counts.ts) is its own bubble, in the style and size of Notchy's
// side bubbles (notchy-bubbles.ts bubbleSize: the band less 4). LEFT, nearest the band: the red "needs you" count, then
// Notchy's focus or timer. RIGHT, nearest first: working, done, then Notchy's music. 8 pt between the band and the
// first bubble and between bubbles; nothing overlaps. On the pill the screenshot shelf bubble goes after the last
// right-hand one (notch-pill.ts shelfBubble's musicReach is `reachRight` here). PURE; side-bubbles.test.ts.
import { BUBBLE_GAP, bubbleSize, type Bubbles } from './notchy-bubbles'
/** The source app's ring tones; Notchy passes none (NotchyBubbles), so only its own bubbles show. */
export type CountTone = 'needs-you' | 'working' | 'done'

export type SideKind = CountTone | 'apps' | 'focus' | 'timer' | 'music'

/** Which bubbles go on which side, nearest the band first. `tones`: the count rings showing (ringCounts order). PURE. */
export function sideKinds(o: { tones: readonly CountTone[]; notchy: Bubbles; apps?: boolean }): { left: SideKind[]; right: SideKind[] } {
  const left: SideKind[] = []
  const right: SideKind[] = []
  if (o.tones.includes('needs-you')) left.push('needs-you')
  // 2026-11-15 (app-bubble.ts, look A): the one app bubble goes after the red ring, before focus or timer.
  if (o.apps) left.push('apps')
  if (o.notchy.left) left.push(o.notchy.left)
  if (o.tones.includes('working')) right.push('working')
  if (o.tones.includes('done')) right.push('done')
  if (o.notchy.right) right.push(o.notchy.right)
  return { left, right }
}

export interface SideRow {
  top: number
  size: number
  /** Each bubble's left edge, page coordinates. */
  x: Partial<Record<SideKind, number>>
  /** The right edge of the last right-hand bubble (the anchor's right when none). */
  reachRight: number
  /** The left edge of the last left-hand bubble (the anchor's left when none). */
  reachLeft: number
}

/** Where each bubble sits: `anchor` is the island's sides on the page; the row is the band's (or the pill's). PURE. */
export function sideRow(o: { anchor: { left: number; right: number }; pillTop: number | null; bandHeight: number; left: readonly SideKind[]; right: readonly SideKind[] }): SideRow {
  const size = bubbleSize(o)
  const centre = o.pillTop !== null ? o.pillTop + o.bandHeight / 2 : o.bandHeight / 2
  const top = Math.max(0, Math.round(centre - size / 2))
  const step = size + BUBBLE_GAP
  const x: Partial<Record<SideKind, number>> = {}
  // 2026-11-19 (owner, external display: one working and one done ring sat right of centre, at ~1020 and ~1060 of a 2000-wide
  // bar, with nothing else there): on a display with NO notch, when the idle pill is not drawn (the anchor has closed in,
  // right ≤ left), the whole row is centred on the spot, left ones then right ones, in the same order. A notched Mac keeps
  // the sides: the housing sits in the middle.
  if (o.pillTop !== null && o.anchor.right <= o.anchor.left && o.left.length + o.right.length > 0) {
    const order = [...o.left].reverse().concat(o.right)
    const width = order.length * size + (order.length - 1) * BUBBLE_GAP
    const start = Math.round((o.anchor.left + o.anchor.right) / 2 - width / 2)
    order.forEach((k, i) => { x[k] = start + i * step })
    const end = start + width
    return { top, size, x, reachRight: end, reachLeft: start }
  }
  o.left.forEach((k, i) => { x[k] = Math.round(o.anchor.left - BUBBLE_GAP - size - i * step) })
  o.right.forEach((k, i) => { x[k] = Math.round(o.anchor.right + BUBBLE_GAP + i * step) })
  return {
    top, size, x,
    reachRight: o.right.length ? Math.round(o.anchor.right + o.right.length * step) : o.anchor.right,
    reachLeft: o.left.length ? Math.round(o.anchor.left - o.left.length * step) : o.anchor.left,
  }
}
