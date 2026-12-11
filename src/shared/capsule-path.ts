// The focus/timer pill's drain line all the way round (owner, 2026-11-15, on his external display: "The line is only on
// the bottom; I want it all around the UI pill"). On a notched Mac the line already runs round the island's outline.
// Pure: the e2e and capsule-path.test.ts read it.

/**
 * A capsule's outline, inset by `i` (half the stroke), starting at the top centre and running clockwise: right along the
 * top, round the right end, back along the bottom, round the left end, and home to the top centre. With pathLength 1 and
 * a dash of `frac`, the line drains from its end back towards the top centre.
 */
export function capsulePath(w: number, h: number, i: number): string {
  const r = h / 2 - i
  const cx = w / 2
  const l = h / 2, rt = w - h / 2
  return `M${cx} ${i} H${rt} A${r} ${r} 0 0 1 ${rt} ${h - i} H${l} A${r} ${r} 0 0 1 ${l} ${i} Z`
}

/**
 * A card's outline in the pill (the expanded focus/timer card, owner 2026-11-15: "the progress ring is only a short line
 * on the right edge"): a rounded rect of corner radius `R`, inset by `i`, from the top centre clockwise like capsulePath.
 */
export function roundRectPath(w: number, h: number, R: number, i: number): string {
  const r = Math.max(0, R - i)
  return `M${w / 2} ${i} H${w - R} A${r} ${r} 0 0 1 ${w - i} ${R} V${h - R} A${r} ${r} 0 0 1 ${w - R} ${h - i} H${R} A${r} ${r} 0 0 1 ${i} ${h - R} V${R} A${r} ${r} 0 0 1 ${R} ${i} Z`
}

/** Its length, for checks: two straights top and bottom plus one full circle. */
export function capsuleLength(w: number, h: number, i: number): number {
  return 2 * (w - h) + 2 * Math.PI * (h / 2 - i)
}

/**
 * The running focus or timer at rest on the notch (FocusMini, the timer's compact ring) counts as a notch at rest for
 * following the pointer to another display (owner, 2026-11-15: "make sure the focus thing follows whatever screen you're
 * on. Same with the timer"). Before, any Notchy view kept the notch where it was, so a running focus pinned it.
 */
export function restsForFollow(view: { screen: string; state: string } | null): boolean {
  if (!view) return false
  if (view.screen === 'timer') return view.state === 'running'
  if (view.screen === 'focus') return view.state === 'focus' || view.state === 'hover' || view.state === 'broken'
  return false
}
