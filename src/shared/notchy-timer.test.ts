import { describe, expect, it } from 'vitest'
import { DEFAULT_TIMER, POMODORO_BREAK_MIN, RULER_MAX, focusNextLeg, focusStarted, leftOf, rulerMinutes, timerAfter, timerData } from './notchy-timer'

const T0 = 1_000_000
describe('the Notchy timer', () => {
  it('a preset sets the length; start runs it; it counts down on the clock', () => {
    const set = timerAfter(DEFAULT_TIMER, 'timer-preset', T0, 5)!
    const run = timerAfter(set, 'timer-start', T0)!
    expect(timerData(run, T0 + 108_000)).toEqual({ label: 'Timer', total: 300, remaining: 192, paused: false })
  })
  it('rests at 15 minutes, the reference ruler centred (timer-v2)', () => {
    expect(DEFAULT_TIMER.total).toBe(15 * 60)
  })
  it('Start from the ruler carries the minutes it was dragged to; a running one ignores it', () => {
    const run = timerAfter(DEFAULT_TIMER, 'timer-start', T0, 42)!
    expect(timerData(run, T0)).toEqual({ label: 'Timer', total: 42 * 60, remaining: 42 * 60, paused: false })
    expect(timerAfter(run, 'timer-start', T0 + 1000, 7)).toBe(run)
  })
  it('pause keeps what is left; pause again resumes from it', () => {
    const run = timerAfter(DEFAULT_TIMER, 'timer-start', T0)!
    const held = timerAfter(run, 'timer-pause', T0 + 60_000)!
    expect(timerData(held, T0 + 999_000)).toMatchObject({ remaining: 14 * 60, paused: true })
    const again = timerAfter(held, 'timer-pause', T0 + 999_000)!
    expect(leftOf(again, T0 + 999_000 + 40_000)).toBe(14 * 60 - 40)
  })
  it('repeat starts the whole length over; never below zero', () => {
    const run = timerAfter(DEFAULT_TIMER, 'timer-start', T0)!
    expect(leftOf(run, T0 + 20 * 60_000)).toBe(0)
    expect(leftOf(timerAfter(run, 'timer-repeat', T0 + 20 * 60_000)!, T0 + 20 * 60_000)).toBe(15 * 60)
  })
  it('refuses a length off the ruler (1 minute to 4 hours)', () => {
    expect(timerAfter(DEFAULT_TIMER, 'timer-preset', T0, 0)).toBeNull()
    expect(timerAfter(DEFAULT_TIMER, 'timer-preset', T0, 500)).toBeNull()
    expect(rulerMinutes(RULER_MAX)).toBe(240)
    expect(rulerMinutes(240.4)).toBe(240)
    expect(rulerMinutes('5')).toBeNull()
    expect(rulerMinutes(NaN)).toBeNull()
  })
})

describe('Focus v2 and the Pomodoro', () => {
  it('a focus starts at the ruler\'s minutes, in its mode', () => {
    const f = focusStarted(50, 'focus', T0)!
    expect(f).toMatchObject({ label: 'Focus', total: 3000, endsAt: T0 + 3000_000, mode: 'focus', phase: 'focus', work: 50 })
    expect(focusStarted(0, 'focus', T0)).toBeNull()
    expect(focusStarted(25, 'pomodoro', T0)!.label).toBe('Pomodoro')
  })
  it('a plain focus is over when it runs out', () => {
    expect(focusNextLeg(focusStarted(25, 'focus', T0)!, T0 + 1500_000)).toBeNull()
  })
  it('a Pomodoro goes work → 5-minute break → work, round again (timer-v2.js: "loops focus → break → focus")', () => {
    const work = focusStarted(25, 'pomodoro', T0)!
    const brk = focusNextLeg(work, T0 + 1500_000)!
    expect(brk).toMatchObject({ phase: 'break', total: POMODORO_BREAK_MIN * 60, endsAt: T0 + 1500_000 + 300_000, work: 25 })
    const again = focusNextLeg(brk, brk.endsAt!)!
    expect(again).toMatchObject({ phase: 'focus', total: 1500, endsAt: brk.endsAt! + 1500_000 })
  })
})

describe('the ruler lands where he lets go (owner, 2026-11-13: "slides like 2 or 3 minutes past that, which is really annoying")', () => {
  it('the minute under the triangle, never carried past it', async () => {
    const { rulerLanding } = await import('./notchy-timer')
    expect(rulerLanding(13.4)).toBe(13)
    expect(rulerLanding(13.6)).toBe(14)
    expect(rulerLanding(0.2)).toBe(1)
    expect(rulerLanding(260)).toBe(240)
    expect(rulerLanding(Number.NaN)).toBe(1)
  })
})
