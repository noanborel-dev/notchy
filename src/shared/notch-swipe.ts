// A two-finger swipe across the open notch switches Home ↔ Agents (owner, 2026-11-13: "add a simple movement where you
// can swipe with two fingers on the notch left and right to switch between home and agents, and that way you can toggle
// the home and agents UI pill off if you just want to swipe"). A trackpad swipe reaches the page as a run of wheel events
// (deltaX), its momentum tail included; this tells one swipe from the next. PURE.
//
// - One switch per swipe: the run fires once, then stays spent until the wheel has been quiet for SWIPE_QUIET_MS (the
//   momentum tail keeps arriving every ~16 ms, so it never fires a second time).
// - Sideways only: the run's x must pass SWIPE_MIN_PX and be well over its y (a scroll down a list never switches).
// - Something under the pointer took the run (Home's pages, a sideways scroller): the whole run is theirs, tail included.
//
// Direction as Home's pages read it (HomeScreen.tsx): deltaX > 0 — the fingers moving left — is `next`, toward Agents,
// the pill's right-hand tab; deltaX < 0 is `prev`, toward Home.

/** How far the run must go sideways before it counts, in wheel pixels (a light flick on a trackpad is ~60–150). */
export const SWIPE_MIN_PX = 40
/** The gap in wheel events that ends a run (the momentum tail arrives every frame; a new swipe after a pause is new). */
export const SWIPE_QUIET_MS = 320

export type SwipeWay = 'next' | 'prev'

export function createSwipe(o: { minPx?: number; quietMs?: number } = {}): (dx: number, dy: number, now: number, taken?: boolean) => SwipeWay | null {
  const min = o.minPx ?? SWIPE_MIN_PX
  const quiet = o.quietMs ?? SWIPE_QUIET_MS
  let x = 0, y = 0, last = -Infinity, spent = false
  return (dx, dy, now, taken = false) => {
    if (now - last > quiet) { x = 0; y = 0; spent = false }
    last = now
    if (taken) spent = true
    if (spent) return null
    x += Number.isFinite(dx) ? dx : 0
    y += Number.isFinite(dy) ? dy : 0
    if (Math.abs(x) < min || Math.abs(x) < 1.5 * Math.abs(y)) return null
    spent = true
    return x > 0 ? 'next' : 'prev'
  }
}

// Home's own pages (HomeScreen.tsx, the "Pages" layout) under the same swipe. 2026-11-14 (owner: "the swiping only works
// when you're actually on the background. If you're on any tile, it doesn't work"): the grid used to take (prevent)
// every sideways wheel event toward a page there was, but only paged on ONE event over 24 px. A trackpad sends a swipe
// as many small events (the e2e's 10 × 14 px, a slow real swipe 1–10 px each), so no event was ever big enough: the
// grid ate the whole run, never paged, and the notch's switch saw every event prevented. Now the RUN decides, the way
// the notch's switch does: the first sideways event of a run claims it only if there is a page that way (else the run
// is left to the switch, untouched); a claimed run is prevented to its end, tail included, and pages once when its
// summed x passes SWIPE_MIN_PX. PURE.
export type PageRun = { take: boolean; way: SwipeWay | null }
export function createPager(o: { minPx?: number; quietMs?: number } = {}): (dx: number, dy: number, now: number, hasPage: (way: SwipeWay) => boolean) => PageRun {
  const quiet = o.quietMs ?? SWIPE_QUIET_MS
  const feed = createSwipe(o)
  let last = -Infinity, owned = false
  return (dx, dy, now, hasPage) => {
    if (now - last > quiet) owned = false
    if (!owned) {
      // Not ours yet: an up-and-down event, or one toward no page, leaves the run alone (and does not count as its start).
      if (!(Math.abs(dx) > Math.abs(dy)) || !hasPage(dx > 0 ? 'next' : 'prev')) return { take: false, way: null }
      owned = true
    }
    last = now
    return { take: true, way: feed(dx, dy, now) }
  }
}
