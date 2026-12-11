import { describe, expect, it } from 'vitest'
import { focusEndParts, focusEndText, msToNextMinute } from './focus-end-time'

// 2026-11-16 15:58:00 UTC
const NOW = Date.UTC(2026, 10, 16, 15, 58, 0)
const utc = { timeZone: 'UTC' }

describe('focusEndText (owner, 2026-11-16: "end time… it moves as you adjust the time")', () => {
  it('is now plus the minutes, on a 12-hour clock', () => {
    expect(focusEndText(NOW, 60, { ...utc, locale: 'en-US', hour12: true }).replace(/\s/g, ' ')).toBe('4:58 PM')
  })
  it('follows the ruler: 25 minutes, 4 hours', () => {
    expect(focusEndText(NOW, 25, { ...utc, locale: 'en-US', hour12: true }).replace(/\s/g, ' ')).toBe('4:23 PM')
    expect(focusEndText(NOW, 240, { ...utc, locale: 'en-US', hour12: true }).replace(/\s/g, ' ')).toBe('7:58 PM')
  })
  it('writes a 24-hour Mac its own way', () => {
    expect(focusEndText(NOW, 60, { ...utc, locale: 'en-GB', hour12: false })).toBe('16:58')
    expect(focusEndText(NOW, 60, { ...utc, locale: 'fr-FR' })).toBe('16:58')
  })
  it('crosses midnight', () => {
    expect(focusEndText(Date.UTC(2026, 10, 16, 23, 30), 45, { ...utc, locale: 'en-GB', hour12: false })).toBe('00:15')
  })
  it('never goes backwards on a bad minute count', () => {
    expect(focusEndText(NOW, -5, { ...utc, locale: 'en-GB', hour12: false })).toBe('15:58')
  })
})

describe('focusEndParts: the AM/PM apart, written smaller on the card', () => {
  it('splits a 12-hour time', () => {
    expect(focusEndParts(NOW, 240, { ...utc, locale: 'en-US', hour12: true })).toEqual({ time: '7:58', period: 'PM' })
  })
  it('has no period on a 24-hour Mac', () => {
    expect(focusEndParts(NOW, 60, { ...utc, locale: 'en-GB', hour12: false })).toEqual({ time: '16:58', period: '' })
  })
})

describe('msToNextMinute', () => {
  it('waits for the clock to turn', () => {
    expect(msToNextMinute(NOW)).toBe(60_000)
    expect(msToNextMinute(NOW + 59_000)).toBe(1_000)
  })
})
