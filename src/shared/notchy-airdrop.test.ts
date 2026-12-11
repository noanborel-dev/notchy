import { describe, it, expect } from 'vitest'
import { isAirDropArrival, isTransient, readQuarantine, watchRetryDelay, FRESH_MS, WATCH_RETRY_MS } from './notchy-airdrop'

// The real AirDrop tag from the owner's Downloads (2026-11-13), and a real Chrome one's shape beside it.
const AIRDROP = '0081;6ad56e87;sharingd;7E151B3A-5022-44AE-A3FF-0E4DF011C520'
const CHROME = '0081;6ad56e87;Chrome;0B2A9C11-1E5D-4F0A-9C1B-2D3E4F5A6B7C'
const AT = 0x6ad56e87 * 1000

describe('the quarantine tag', () => {
  it('reads agent and time', () => {
    expect(readQuarantine(AIRDROP)).toEqual({ agent: 'sharingd', at: AT })
    expect(readQuarantine(null)).toBeNull()
    expect(readQuarantine('nonsense')).toBeNull()
  })
})

describe('isAirDropArrival', () => {
  it('a file AirDrop just wrote', () => {
    expect(isAirDropArrival('IMG_0412.HEIC', AIRDROP, AT + 3_000)).toBe(true)
  })
  it('not a browser download, not an old AirDrop file moved in later', () => {
    expect(isAirDropArrival('report.pdf', CHROME, AT)).toBe(false)
    expect(isAirDropArrival('IMG_0412.HEIC', AIRDROP, AT + FRESH_MS + 1)).toBe(false)
    expect(isAirDropArrival('IMG_0412.HEIC', null, AT)).toBe(false)
  })
  it('never a hidden or half-written file', () => {
    expect(isTransient('.DS_Store')).toBe(true)
    expect(isTransient('movie.mov.download')).toBe(true)
    expect(isAirDropArrival('.IMG_0412.HEIC', AIRDROP, AT)).toBe(false)
  })
})

// app_errors, 2026-11-15 to 11-17, on 0.1.74 to 0.1.82: "Notchy AirDrop: could not watch Downloads: EINTR: interrupted
// system call, watch '~/Downloads'". One failed try left AirDrop arrivals off until the next settings change or relaunch.
describe('watchRetryDelay', () => {
  it('tries again after each of the first failures, waiting longer each time', () => {
    expect(WATCH_RETRY_MS.map((_, i) => watchRetryDelay(i + 1))).toEqual([...WATCH_RETRY_MS])
    expect([...WATCH_RETRY_MS].sort((a, b) => a - b)).toEqual([...WATCH_RETRY_MS])
  })
  it('gives up after the last one, so a folder that cannot be watched is not retried forever', () => {
    expect(watchRetryDelay(WATCH_RETRY_MS.length + 1)).toBeNull()
  })
})
