import { describe, it, expect } from 'vitest'
import { hudAction, hudKeyFromCode, hudKeyTypes, meterSegments, stepLevel, MEDIA_KEY_BASE } from './notchy-hud'

describe('stepLevel on Apple\'s grid', () => {
  it('16 steps, and a level between marks moves to the next mark', () => {
    expect(stepLevel(0.5, 1, false)).toBe(0.5625)
    expect(stepLevel(0.47, 1, false)).toBe(0.5)
    expect(stepLevel(0.47, -1, false)).toBe(0.4375)
    // The real level the helper read off the Studio Display (2026-11-12). It was read as between marks, so down gave
    // 0.25, which the display stores as 0.2539 again: the owner's volume stuck (2026-11-13). It is ON the 0.25 mark.
    expect(stepLevel(0.2539525032043457, -1, false)).toBe(0.1875)
  })
  it('a level the hardware rounded to just under a mark counts as on it', () => {
    expect(stepLevel(0.49999, 1, false)).toBe(0.5625)
  })
  it('quarter steps with Shift+Option', () => {
    expect(stepLevel(0.5, 1, true)).toBe(0.515625)
  })
  it('stops at the ends', () => {
    expect(stepLevel(1, 1, false)).toBe(1)
    expect(stepLevel(0, -1, false)).toBe(0)
  })
})

describe('hudAction', () => {
  it('mute toggles; a volume key unmutes', () => {
    expect(hudAction('mute', false, { volume: 0.5, muted: false, brightness: 0.5 })).toEqual([{ cmd: 'setMuted', muted: true }])
    expect(hudAction('volumeUp', false, { volume: 0.5, muted: true, brightness: 0.5 })).toEqual([{ cmd: 'setMuted', muted: false }, { cmd: 'setVolume', level: 0.5625 }])
  })
  it('brightness does nothing without a built-in display', () => {
    expect(hudAction('brightnessUp', false, { volume: 0.5, muted: false, brightness: null })).toEqual([])
    expect(hudAction('brightnessDown', false, { volume: 0.5, muted: false, brightness: 0.557 })).toEqual([{ cmd: 'setBrightness', level: 0.5 }])
  })
})

describe('which keys the helper holds back', () => {
  it('none with the switch off', () => {
    expect(hudKeyTypes({ on: false, volumeSettable: true, brightnessAvailable: true })).toEqual([])
  })
  it('volume only when the output can be set, brightness only with the built-in display', () => {
    expect(hudKeyTypes({ on: true, volumeSettable: true, brightnessAvailable: false })).toEqual([0, 1, 7])
    expect(hudKeyTypes({ on: true, volumeSettable: false, brightnessAvailable: true })).toEqual([2, 3])
  })
  it('reads the helper\'s media-key codes', () => {
    expect(hudKeyFromCode(MEDIA_KEY_BASE + 0)).toBe('volumeUp')
    expect(hudKeyFromCode(MEDIA_KEY_BASE + 7)).toBe('mute')
    expect(hudKeyFromCode(MEDIA_KEY_BASE + 3)).toBe('brightnessDown')
    expect(hudKeyFromCode(MEDIA_KEY_BASE + 16)).toBeNull() // play/pause stays Apple's
  })
})

describe('meterSegments', () => {
  it('16 segments, quarter fills, muted empty', () => {
    expect(meterSegments(0.5)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(meterSegments(0.515625).slice(7, 10)).toEqual([1, 0.25, 0])
    expect(meterSegments(0.5, true).every(v => v === 0)).toBe(true)
  })
})

describe('stepLevel on real hardware (owner\'s live try, 2026-11-13: "it would only let you decrease it by one")', () => {
  // His Studio Display stores what it is given slightly off the mark (read back with CoreAudio the same night).
  it('down from 0.2539525 (stored for 0.25) goes to 0.1875, not 0.25 again', () => {
    expect(stepLevel(0.2539525, -1, false)).toBe(0.1875)
    expect(stepLevel(0.18755038, -1, false)).toBe(0.125)
    expect(stepLevel(0.3125426, -1, false)).toBe(0.25)
  })
  it('and up from those goes one mark up', () => {
    expect(stepLevel(0.2539525, 1, false)).toBe(0.3125)
    expect(stepLevel(0.12555026, 1, false)).toBe(0.1875)
  })
  it('a level he set himself between marks still moves to the next mark that way', () => {
    expect(stepLevel(0.37720877, -1, false)).toBe(0.3125)
    expect(stepLevel(0.37720877, 1, false)).toBe(0.4375)
  })
})
