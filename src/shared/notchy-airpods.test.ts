import { describe, it, expect } from 'vitest'
import { airpodsModelFor, airpodsImageKeys, imageRole, imageSource, pairForOutput, pairId, pairsFrom, sameReading, shouldPop, OUTPUT_AFTER_CARD_MS } from './notchy-airpods'
import type { AccessoryPart } from './notchy-events'

// The real accessory reading from the owner's Mac (2026-11-12, AirPods Max connected; IOPS "Product ID" = 8202).
// The name is invented.
const MAX: AccessoryPart = { group: '9B14EE18-9571-4B47-8A41-E09D83AA61FB', part: 'Single', name: 'Sam’s AirPods Max', productId: 8202, percent: 46, charging: false }

// A pair of Pro buds lists a part per bud and one for the case under one Group Identifier. Product id 0x2027 is the
// one the owner's own AirPods Pro report (system_profiler, 2026-11-12); the readings are invented.
const PRO = (l: number | null, r: number | null, c: number | null, caseCharging = false): AccessoryPart[] => [
  { group: 'G-PRO', part: 'Left', name: 'Kim’s AirPods Pro', productId: 0x2027, percent: l, charging: false },
  { group: 'G-PRO', part: 'Right', name: 'Kim’s AirPods Pro', productId: 0x2027, percent: r, charging: false },
  { group: 'G-PRO', part: 'Case', name: 'Kim’s AirPods Pro', productId: 0x2027, percent: c, charging: caseCharging },
]

describe('airpodsModelFor', () => {
  it('knows the product ids macOS reports', () => {
    expect(airpodsModelFor(8202)).toBe('airpods-max')
    expect(airpodsModelFor(0x2014)).toBe('airpods-pro')
    expect(airpodsModelFor(0x2024)).toBe('airpods-pro')
    expect(airpodsModelFor(0x2027)).toBe('airpods-pro')
    expect(airpodsModelFor(0x2019)).toBe('airpods')
    expect(airpodsModelFor(0x2017)).toBe('beats')
  })
  it('falls back to the name for a product newer than the table', () => {
    expect(airpodsModelFor(0x2999, 'Jo’s AirPods Pro')).toBe('airpods-pro')
    expect(airpodsModelFor(0x2999, 'Jo’s AirPods Max')).toBe('airpods-max')
    expect(airpodsModelFor(0x2999, 'Headset')).toBe('other')
  })
})

describe('pictures', () => {
  it('names only assets that exist in the Mac\'s catalogues (assetutil, macOS 26.6)', () => {
    expect(airpodsImageKeys('airpods-max')).toEqual(['HeadphoneAssets/B515d-19:max', 'SFSymbol/airpodsmax:glyph'])
    expect(airpodsImageKeys('airpods-pro', true)).toEqual(['HeadphoneAssets/B788_airpod_left:left', 'HeadphoneAssets/B788_airpod_right:right', 'HeadphoneSettingsUI/B788_case-closed-charging:case', 'SFSymbol/airpodspro:glyph'])
    expect(airpodsImageKeys('beats')).toEqual(['SFSymbol/beats.headphones:glyph'])
    expect(airpodsImageKeys('other')).toEqual([])
  })
  it('turns a key into a framework and asset name, and nothing else', () => {
    expect(imageSource('HeadphoneAssets/B788_airpod_left:left')).toEqual({ framework: 'HeadphoneAssets', name: 'B788_airpod_left' })
    expect(imageSource('SFSymbol/beats.headphones:glyph')).toEqual({ framework: 'SFSymbol', name: 'beats.headphones' })
    expect(imageRole('HeadphoneAssets/B788_airpod_left:left')).toBe('left')
    expect(imageSource('../Frameworks/x')).toBeNull()
    expect(imageSource('HeadphoneAssets/../../etc')).toBeNull()
    expect(imageSource('art:abc')).toBeNull()
  })
})

// The owner's AirPods Pro 3 (product id 8231), 2026-11-13 log: the same pair flipping between one "Single" figure
// and a Left/Right reading, under two different Group Identifiers, within seconds. Name invented.
const FLAP_SINGLE: AccessoryPart[] = [{ group: 'G-A', part: 'Single', name: 'Kim’s AirPods Pro', productId: 8231, percent: 80, charging: true }]
const FLAP_PAIR: AccessoryPart[] = [
  { group: 'G-B', part: 'Left', name: 'Kim’s AirPods Pro', productId: 8231, percent: 80, charging: false },
  { group: 'G-B', part: 'Right', name: 'Kim’s AirPods Pro', productId: 8231, percent: 80, charging: true },
]

describe('pairsFrom', () => {
  it('reads the real Max reading as one connected pair with a single battery', () => {
    expect(pairsFrom([MAX])).toEqual([{
      type: 'airpods', state: 'connected', name: 'Sam’s AirPods Max', id: pairId(8202, 'Sam’s AirPods Max'), model: 'airpods-max', productId: 8202,
      battery: { left: null, right: null, case: null, single: 46 }, charging: { left: false, right: false, case: false, single: false },
      images: ['HeadphoneAssets/B515d-19:max', 'SFSymbol/airpodsmax:glyph'],
    }])
  })
  it('groups buds and case into one pair', () => {
    const [p] = pairsFrom(PRO(90, 88, 40, true))
    expect(p.battery).toEqual({ left: 90, right: 88, case: 40, single: null })
    expect(p.images[2]).toBe('HeadphoneSettingsUI/B788_case-closed-charging:case')
    expect(p.charging).toEqual({ left: false, right: false, case: true, single: false })
  })
  it('a case macOS has no reading for (lid shut, away) is null, not 0', () => {
    expect(pairsFrom(PRO(90, 88, null))[0].battery.case).toBeNull()
  })
  it('the real flapping pair is ONE pair with the same id and the same buds either way', () => {
    const [a] = pairsFrom(FLAP_SINGLE)
    const [b] = pairsFrom(FLAP_PAIR)
    expect(a.id).toBe(b.id)
    expect(a.battery).toEqual({ left: 80, right: 80, case: null, single: null })
    expect(b.battery).toEqual(a.battery)
    expect(a.model).toBe('airpods-pro')
  })
})

describe('when the card shows', () => {
  const T = 1_000_000
  it('every time they connect, however soon after the last time (owner: "every single time you put them in")', () => {
    expect(shouldPop(undefined, 'appeared', T)).toBe(true)
    expect(shouldPop({ shownAt: T, goneAt: T + 2_000 }, 'appeared', T + 4_000)).toBe(true)
  })
  it('the sound moving to them shows it too, but not within 3 s of a card', () => {
    expect(shouldPop({ shownAt: T, goneAt: 0 }, 'output', T + 1_000)).toBe(false)
    expect(shouldPop({ shownAt: T, goneAt: 0 }, 'output', T + OUTPUT_AFTER_CARD_MS)).toBe(true)
    expect(shouldPop(undefined, 'output', T)).toBe(true)
  })
  it('finds the pair the output was named after', () => {
    const pairs = pairsFrom(FLAP_PAIR)
    expect(pairForOutput('Kim’s AirPods Pro', 'bluetooth', pairs)?.id).toBe(pairs[0].id)
    expect(pairForOutput('Studio Display Speakers', 'usb', pairs)).toBeNull()
    expect(pairForOutput('Kim’s AirPods Pro', 'usb', pairs)).toBeNull()
  })
  it('a repeat reading is not an event; a battery change is', () => {
    const [a] = pairsFrom(FLAP_PAIR)
    expect(sameReading(a, { ...a, pop: true })).toBe(true)
    expect(sameReading(a, { ...a, battery: { ...a.battery, left: 79 } })).toBe(false)
    expect(sameReading(undefined, a)).toBe(false)
  })
})
