import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NOTCHY_SCENARIOS, fakeView, nextScenario, scenarioById } from './notchy-fake'
import { NOTCHY_STATES, decodeNotchyView, encodeNotchyView, type NotchyScreen } from './notchy-view'

describe('the dev fake source', () => {
  it('has every state of every screen, each a view that survives the state channel', () => {
    const n = Object.values(NOTCHY_STATES).reduce((a, s) => a + s.length, 0)
    expect(NOTCHY_SCENARIOS).toHaveLength(n)
    for (const s of NOTCHY_SCENARIOS) {
      expect(s.id).toBe(`${s.view.screen}.${s.view.state}`)
      expect(decodeNotchyView(encodeNotchyView(s.view))).toEqual(s.view)
    }
  })
  it('walks and wraps', () => {
    expect(nextScenario(null)).toBe(NOTCHY_SCENARIOS[0])
    expect(nextScenario(NOTCHY_SCENARIOS[NOTCHY_SCENARIOS.length - 1].id)).toBe(NOTCHY_SCENARIOS[0])
  })
  it('refuses a state the mockup does not have', () => {
    expect(fakeView('music' as NotchyScreen, 'huge')).toBeNull()
  })
  it('uses only invented names (CLAUDE.md, "Every example that ships is invented")', () => {
    const text = JSON.stringify(NOTCHY_SCENARIOS)
    for (const real of ['Jane', 'Doe']) expect(text).not.toContain(real)
  })
})

