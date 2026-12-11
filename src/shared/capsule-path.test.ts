import { describe, expect, it } from 'vitest'
import { capsuleLength, capsulePath, restsForFollow, roundRectPath } from './capsule-path'

describe('capsulePath', () => {
  it('starts at the top centre and runs clockwise round the whole capsule', () => {
    expect(capsulePath(170, 32, 1.5)).toBe('M85 1.5 H154 A14.5 14.5 0 0 1 154 30.5 H16 A14.5 14.5 0 0 1 16 1.5 Z')
  })
  it('measures two straights and a circle', () => {
    expect(capsuleLength(170, 32, 1.5)).toBeCloseTo(2 * 138 + 2 * Math.PI * 14.5)
  })
})

describe('restsForFollow', () => {
  it('lets a running focus or timer follow the pointer, never an open card', () => {
    expect(restsForFollow({ screen: 'focus', state: 'focus' })).toBe(true)
    expect(restsForFollow({ screen: 'timer', state: 'running' })).toBe(true)
    expect(restsForFollow({ screen: 'timer', state: 'expanded' })).toBe(false)
    expect(restsForFollow({ screen: 'focus', state: 'set' })).toBe(false)
    expect(restsForFollow({ screen: 'music', state: 'running' })).toBe(false)
    expect(restsForFollow(null)).toBe(false)
  })
})

describe('roundRectPath (the expanded focus/timer card on the pill)', () => {
  it('starts at the top centre, runs clockwise round all four corners and closes', () => {
    const d = roundRectPath(350, 122, 40, 9)
    expect(d.startsWith('M175 9 H310 A31 31 0 0 1 341 40 V82')).toBe(true)
    expect((d.match(/A/g) ?? []).length).toBe(4)
    expect(d.endsWith('Z')).toBe(true)
  })
})
