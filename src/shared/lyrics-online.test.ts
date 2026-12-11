import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LYRICS_ONLINE_DEFAULT, lyricsLookupAllowed } from './lyrics-online'

describe('lyrics online: on by default (owner, 2026-11-30), off when switched off', () => {
  it('the default allows the lookup', () => {
    expect(LYRICS_ONLINE_DEFAULT).toBe(true)
    expect(lyricsLookupAllowed({ musicOn: true })).toBe(true)
  })

  it('false means no lookup, and so no fetch; Music off means none either', () => {
    expect(lyricsLookupAllowed({ musicOn: true, lyricsOnline: false })).toBe(false)
    expect(lyricsLookupAllowed({ musicOn: false, lyricsOnline: true })).toBe(false)
  })

  it('main asks the gate before every lookup; the bridge never looks up without it', () => {
    const main = readFileSync(join(__dirname, '../main/index.ts'), 'utf8')
    expect(main).toMatch(/lyricsOn: \(\) => lyricsLookupAllowed\(\{ lyricsOnline: getSettings\(\)\.lyricsOnline,/)
    const bridge = readFileSync(join(__dirname, '../main/notchy/index.ts'), 'utf8')
    expect((bridge.match(/lyricsOn\?\.\(\) \?\? false/g) ?? []).length).toBe(2)
  })
})
