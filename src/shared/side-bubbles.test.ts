import { describe, expect, it } from 'vitest'
import { sideKinds, sideRow } from './side-bubbles'
import { shelfBubble } from './notch-pill'
import { BUBBLE_GAP } from './notchy-bubbles'

const ALL = ['needs-you', 'working', 'done'] as const

describe('side bubbles: yours left, theirs right (look C, 2026-11-14)', () => {
  it('red alone on the left; working, done, then music on the right', () => {
    expect(sideKinds({ tones: ALL, notchy: { left: null, right: 'music' } })).toEqual({ left: ['needs-you'], right: ['working', 'done', 'music'] })
  })
  it('red sits nearest the band, focus or timer after it', () => {
    expect(sideKinds({ tones: ['needs-you'], notchy: { left: 'focus', right: null } }).left).toEqual(['needs-you', 'focus'])
    expect(sideKinds({ tones: ['done'], notchy: { left: 'timer', right: null } })).toEqual({ left: ['timer'], right: ['done'] })
  })
  for (const [name, pillTop, band] of [['hardware notch', null, 33], ['pill', 36, 38], ['tall pill', 36, 50]] as const) {
    it(`${name}: 8 pt gaps, no overlap, centred on the band row`, () => {
      const k = sideKinds({ tones: ALL, notchy: { left: 'focus', right: 'music' } })
      const r = sideRow({ anchor: { left: 600, right: 900 }, pillTop, bandHeight: band, ...k })
      expect(r.size).toBe(Math.max(pillTop === null ? 20 : 34, band - 4))
      const lefts = k.left.map((s) => r.x[s]!)
      const rights = k.right.map((s) => r.x[s]!)
      expect(600 - (lefts[0] + r.size)).toBe(BUBBLE_GAP)
      expect(rights[0] - 900).toBe(BUBBLE_GAP)
      for (let i = 1; i < lefts.length; i++) expect(lefts[i - 1] - (lefts[i] + r.size)).toBe(BUBBLE_GAP)
      for (let i = 1; i < rights.length; i++) expect(rights[i] - (rights[i - 1] + r.size)).toBe(BUBBLE_GAP)
      expect(r.reachRight).toBe(rights[rights.length - 1] + r.size)
      expect(r.reachLeft).toBe(lefts[lefts.length - 1])
      const centre = (pillTop ?? 0) + band / 2
      expect(Math.abs(r.top + r.size / 2 - centre)).toBeLessThanOrEqual(1)
    })
  }
  it('under a 33 pt notch a bubble is about 30 pt', () => {
    expect(sideRow({ anchor: { left: 0, right: 0 }, pillTop: null, bandHeight: 33, left: [], right: [] }).size).toBe(29)
  })
  it('the pill\'s shelf bubble goes after the last right-hand bubble', () => {
    const r = sideRow({ anchor: { left: 600, right: 900 }, pillTop: 36, bandHeight: 38, left: [], right: ['working', 'done'] })
    const s = shelfBubble({ bodyRight: 900, rowHeight: 38, musicReach: r.reachRight })
    expect(s.left).toBe(r.reachRight + BUBBLE_GAP)
  })
  it('nothing showing reaches no further than the band', () => {
    const r = sideRow({ anchor: { left: 600, right: 900 }, pillTop: null, bandHeight: 33, left: [], right: [] })
    expect([r.reachLeft, r.reachRight]).toEqual([600, 900])
  })
})

// Owner, 2026-11-19, external display: a working and a done ring sat right of centre with nothing else there.
describe('no notch, idle: the rings are centred on the spot', () => {
  it('two right-hand rings straddle the centre', () => {
    const r = sideRow({ anchor: { left: 1004, right: 996 }, pillTop: 2, bandHeight: 38, left: [], right: ['working', 'done'] })
    const a = r.x.working!, b = r.x.done! + r.size
    expect(Math.abs((a + b) / 2 - 1000)).toBeLessThanOrEqual(1)
  })
  it('a notched Mac keeps the sides', () => {
    const r = sideRow({ anchor: { left: 900, right: 1100 }, pillTop: null, bandHeight: 33, left: [], right: ['working'] })
    expect(r.x.working).toBeGreaterThan(1100)
  })
})
