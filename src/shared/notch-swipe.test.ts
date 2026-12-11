import { describe, expect, it } from 'vitest'
import { createSwipe, SWIPE_MIN_PX, SWIPE_QUIET_MS, createPager } from './notch-swipe'

/** A trackpad swipe as the page sees it: `n` wheel events a frame apart, each `dx` sideways. */
const run = (feed: ReturnType<typeof createSwipe>, start: number, n: number, dx: number, dy = 0, taken = false) =>
  Array.from({ length: n }, (_, i) => feed(dx, dy, start + i * 16, taken)).filter(Boolean)

describe('the two-finger swipe across the open notch (owner, 2026-11-13)', () => {
  it('fingers moving left (deltaX > 0) is one `next`, toward Agents; the momentum tail fires nothing more', () => {
    const f = createSwipe()
    expect(run(f, 0, 40, 12)).toEqual(['next'])
  })
  it('fingers moving right is `prev`, toward Home', () => {
    expect(run(createSwipe(), 0, 10, -12)).toEqual(['prev'])
  })
  it('a second swipe after a pause fires again; one inside the quiet gap does not', () => {
    const f = createSwipe()
    expect(run(f, 0, 10, 12)).toEqual(['next'])
    expect(run(f, 160 + SWIPE_QUIET_MS - 50, 10, 12)).toEqual([])
    expect(run(f, 10_000, 10, -12)).toEqual(['prev'])
  })
  it('too short, or mostly up and down, is not a swipe', () => {
    expect(run(createSwipe(), 0, 1, SWIPE_MIN_PX - 1)).toEqual([])
    expect(run(createSwipe(), 0, 20, 8, 20)).toEqual([])
  })
  it('a run something under the pointer took (Home\'s pages) is theirs to the end of its tail', () => {
    const f = createSwipe()
    expect(f(30, 0, 0, true)).toBeNull()
    expect(run(f, 16, 30, 12)).toEqual([])
  })
})

describe('createPager (Home pages under the swipe)', () => {
  // 2026-11-14 (owner: "the swiping only works when you're actually on the background. If you're on any tile, it doesn't
  // work"): the e2e's real swipe, 10 events of 14 px, 16 ms apart. The old grid paged only on one event over 24 px, so it
  // took all ten and paged on none.
  const run = (p: ReturnType<typeof createPager>, t0: number, hasPage: (w: 'next' | 'prev') => boolean, dx = 14) =>
    Array.from({ length: 10 }, (_, i) => p(dx, 0, t0 + i * 16, hasPage))
  it('a run of small events toward a page there is pages once and is taken to its end', () => {
    const r = run(createPager(), 0, () => true)
    expect(r.every((x) => x.take)).toBe(true)
    expect(r.filter((x) => x.way).map((x) => x.way)).toEqual(['next'])
  })
  it('a run toward no page is left alone, every event, so the notch switches', () => {
    const r = run(createPager(), 0, () => false)
    expect(r.some((x) => x.take)).toBe(false)
  })
  it('after paging to the last page, the next swipe is left to the notch', () => {
    const p = createPager()
    let page = 0
    const has = (w: 'next' | 'prev') => (w === 'next' ? page < 1 : page > 0)
    for (const x of run(p, 0, has)) if (x.way) page++
    expect(page).toBe(1)
    expect(run(p, 2000, has).some((x) => x.take)).toBe(false)
  })
  it('an up-and-down scroll is never taken', () => {
    expect(createPager()(1, 30, 0, () => true).take).toBe(false)
  })
})
