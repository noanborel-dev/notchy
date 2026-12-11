import { describe, it, expect } from 'vitest'
import { DEFAULT_APP_SETTINGS, applySettingsChange, readAppSettings, type SettingsChange } from './settings-schema'
import { NOTCHY_FEATURES } from './notchy-view'

/** What setSettings does: a shallow merge of the patch into what is stored. */
const persist = (stored: Record<string, unknown>, change: SettingsChange): Record<string, unknown> => ({ ...stored, ...applySettingsChange(stored, change) })

describe('settings schema', () => {
  it('defaults: every feature on, online lyrics on', () => {
    const s = readAppSettings({})
    expect(s).toEqual(DEFAULT_APP_SETTINGS)
    expect(s.lyricsOnline).toBe(true)
    expect(s.popups).toBe(true)
    expect(s.reduceAnimation).toBe(false)
    for (const f of NOTCHY_FEATURES) expect(s.features[f]).toBe(true)
  })

  it('reads junk safely', () => {
    expect(readAppSettings(null)).toEqual(DEFAULT_APP_SETTINGS)
    const s = readAppSettings({ notchy: 'junk', lyricsOnline: 'yes' })
    expect(s.lyricsOnline).toBe(true)
  })

  it.each(NOTCHY_FEATURES)('the %s switch persists, and keeps the other notch settings', (f) => {
    const stored = { notchy: { todos: [{ id: 'a', text: 'Buy milk', done: false }] } }
    const after = persist(stored, { kind: 'feature', feature: f, on: false })
    const s = readAppSettings(after)
    expect(s.features[f]).toBe(false)
    for (const g of NOTCHY_FEATURES) if (g !== f) expect(s.features[g]).toBe(true)
    expect((after.notchy as { todos: unknown[] }).todos).toHaveLength(1)
    expect(readAppSettings(persist(after, { kind: 'feature', feature: f, on: true })).features[f]).toBe(true)
  })

  it.each(['popups', 'reduceAnimation'] as const)('the %s switch persists', (key) => {
    const on = !DEFAULT_APP_SETTINGS[key]
    expect(readAppSettings(persist({}, { kind: key, on }))[key]).toBe(on)
  })

  it('the online lyrics switch persists', () => {
    const off = persist({}, { kind: 'lyricsOnline', on: false })
    expect(off.lyricsOnline).toBe(false)
    expect(readAppSettings(off).lyricsOnline).toBe(false)
    expect(readAppSettings(persist(off, { kind: 'lyricsOnline', on: true })).lyricsOnline).toBe(true)
  })

})
