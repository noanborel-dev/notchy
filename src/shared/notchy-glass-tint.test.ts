import { describe, expect, it } from 'vitest'
import { notchyGlassTint, tintIsLight } from './notchy-glass-tint'

describe('Notchy frost per glass view (one switch for both notches, 2026-11-13)', () => {
  it('today\'s views and anything unknown keep the passed frost', () => {
    for (const v of ['dark', 'dark-blur', undefined, null, 'whatever']) expect(notchyGlassTint(v)).toEqual({ wash: 1, dim: 1, shadow: false })
  })
  it('Light: a faint wash, at most .20 on Home\'s .50, and no dim', () => {
    const t = notchyGlassTint('light')
    expect(0.5 * t.wash).toBeLessThanOrEqual(0.2)
    expect(t.dim).toBe(0)
  })
  it('Liquid glass sits between Light and the passed frost (owner: "in between")', () => {
    const t = notchyGlassTint('clear')
    expect(t.wash).toBeGreaterThan(notchyGlassTint('light').wash)
    expect(t.wash).toBeLessThan(1)
    expect(t.dim).toBeLessThan(1)
  })
  it('Clearest: no wash, no dim, and a shadow keeps white type readable', () => {
    expect(notchyGlassTint('light-clear')).toEqual({ wash: 0, dim: 0, shadow: true })
  })
  it('Light and Clearest are the light views (the stage marks them for the type), the passed frost is not', () => {
    expect(tintIsLight(notchyGlassTint('light'))).toBe(true)
    expect(tintIsLight(notchyGlassTint('light-clear'))).toBe(true)
    for (const v of ['clear', 'dark', 'dark-blur', null]) expect(tintIsLight(notchyGlassTint(v))).toBe(false)
  })
})
