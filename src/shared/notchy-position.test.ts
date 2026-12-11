import { describe, expect, it } from 'vitest'
import type { Track } from './notchy-events'
import { actionIndex, parsePositionRead, periodicReadDue, PERIODIC_READ_MS, positionScript, syncFromRead, wantsResync, withSync } from './notchy-position'
import { positionMs } from './notchy-lyrics'

// Measured on the owner's Mac, 2026-11-15: MediaRemote said elapsed 0 at a timestamp 9.38 s old, Spotify's own
// `player position` said 3.83 s — every lyric line lit ~5.5 s late.
const NOW = 1_794_700_470_000
const mr: Track = {
  title: 'Missing - Todd Terry Club Mix', artist: 'Everything But The Girl', album: 'Missing (Remixes)',
  duration: 254.79, elapsed: 0, at: NOW - 9_377, playing: true, bundleId: 'com.spotify.client', app: 'spotify', artwork: null,
}

describe('the song position from the player itself', () => {
  it('reads the script answer, comma decimals too', () => {
    expect(parsePositionRead('Missing - Todd Terry Club Mix\u001f3.829999923706\u001fplaying\n')).toEqual({ title: 'Missing - Todd Terry Club Mix', seconds: 3.829999923706, playing: true })
    expect(parsePositionRead('X\u001f12,5\u001fpaused')).toEqual({ title: 'X', seconds: 12.5, playing: false })
    expect(parsePositionRead('')).toBeNull()
    expect(parsePositionRead('X\u001fmissing value\u001fplaying')).toBeNull()
  })
  it('asks only the named app, never addressing another', () => {
    expect(positionScript('Spotify')).toContain('tell application "Spotify"')
    expect(positionScript('Music')).not.toContain('Spotify')
  })
  it('the measured 5.5 s MediaRemote lag is corrected to Spotify\'s own clock, and later reports keep the correction', () => {
    const s = syncFromRead(mr, { title: mr.title, seconds: 3.83, playing: true }, NOW)!
    expect(s.offsetS).toBeCloseTo(-5.547, 2)
    expect(positionMs(withSync(mr, s), NOW) / 1000).toBeCloseTo(3.83, 1)
    // 3 s later MediaRemote still says 17.68 s; corrected it reads the 11.72 Spotify said.
    expect(positionMs(withSync(mr, s), NOW + 8_301) / 1000).toBeCloseTo(11.72, 0)
  })
  it('a read of another song is no correction; another song drops it', () => {
    expect(syncFromRead(mr, { title: 'Saving Up', seconds: 3, playing: true }, NOW)).toBeNull()
    const s = syncFromRead(mr, { title: mr.title, seconds: 3.83, playing: true }, NOW)!
    const next = { ...mr, title: 'Saving Up', elapsed: 20 }
    expect(withSync(next, s)).toBe(next)
  })
  it('noise under a quarter second is no correction', () => {
    expect(syncFromRead(mr, { title: mr.title, seconds: 9.5, playing: true }, NOW)!.offsetS).toBe(0)
  })
  it('a new song, a play, or a jump asks again; the clock moving on does not', () => {
    expect(wantsResync(null, mr)).toBe(true)
    expect(wantsResync({ ...mr, playing: false }, mr)).toBe(true)
    expect(wantsResync(mr, { ...mr, elapsed: 60, at: mr.at + 1000 })).toBe(true)
    expect(wantsResync(mr, { ...mr, elapsed: 1, at: mr.at + 1000 })).toBe(false)
    // A pause is read too since 2026-11-15 (the paused place settles from the app); staying paused is not.
    expect(wantsResync(mr, { ...mr, playing: false })).toBe(true)
    expect(wantsResync({ ...mr, playing: false }, { ...mr, playing: false })).toBe(false)
    expect(wantsResync(null, { ...mr, app: 'other' })).toBe(false)
  })
})

describe('big corrections and the lyrics self-check (2026-11-15, "off by literally like 15 seconds")', async () => {
  const { confirmed, needsConfirm, lyricsOutOfRange } = await import('./notchy-position')
  it('a correction over 3 s waits for a second read that agrees', () => {
    const first = { key: 'k', offsetS: -14.8 }
    expect(needsConfirm(first)).toBe(true)
    expect(needsConfirm({ key: 'k', offsetS: 0.9 })).toBe(false)
    expect(confirmed(first, { key: 'k', offsetS: -14.6 })).toEqual({ key: 'k', offsetS: -14.6 })
    expect(confirmed(first, { key: 'k', offsetS: 0.4 })).toBeNull()
    // the read after a skip is of the next song: never applied to this one
    expect(confirmed(first, { key: 'other', offsetS: -14.8 })).toBeNull()
    expect(confirmed(first, null)).toBeNull()
  })
  it('flags a clock with no line within ±10 s', () => {
    const lines = [{ at: 12_000 }, { at: 15_000 }, { at: 60_000 }]
    expect(lyricsOutOfRange(lines, 14_000)).toBe(false)
    expect(lyricsOutOfRange(lines, 0)).toBe(true)
    expect(lyricsOutOfRange(lines, 40_000)).toBe(true)
    expect(lyricsOutOfRange(lines, 69_000)).toBe(false)
    expect(lyricsOutOfRange(lines, 90_000)).toBe(true)
    expect(lyricsOutOfRange([], 5_000)).toBe(false)
  })
})

describe('pause, play and seek keep the player\'s own place (2026-11-15: lyrics "shoot back" after a pause)', async () => {
  const { keepsSync, heldSeek, wantsResync } = await import('./notchy-position')
  // Playing 60 s in, MediaRemote stale by 5 s: the song's correction is -5 s.
  const playing: Track = { ...mr, elapsed: 60, at: NOW, playing: true }
  const sync = { key: syncFromRead(playing, { title: mr.title, seconds: 55, playing: true }, NOW)!.key, offsetS: -5 }
  it('pause → the fresh paused report is shown as is, no snap back; play keeps it', () => {
    expect(positionMs(withSync(playing, sync), NOW + 10_000) / 1000).toBeCloseTo(65, 1)
    // He pauses at 58 s real; MediaRemote refreshes on a pause and reports 58.
    const paused: Track = { ...playing, playing: false, elapsed: 58, at: NOW + 3_000 }
    expect(keepsSync(playing, paused)).toBe(false) // the old offset is dropped …
    expect(withSync(paused, keepsSync(playing, paused) ? sync : null).elapsed).toBe(58) // … so 58 stays 58 (was 53)
    expect(wantsResync(playing, paused)).toBe(true) // and the paused place is read from the app
    // A repeat of the same paused report keeps whatever the read settled.
    expect(keepsSync(paused, { ...paused })).toBe(true)
    // Play again: MediaRemote reports from 58 with a fresh stamp; no old offset rides on it.
    const resumed: Track = { ...paused, playing: true, at: NOW + 10_000 }
    expect(keepsSync(paused, resumed)).toBe(false)
    expect(positionMs(withSync(resumed, null), NOW + 12_000) / 1000).toBeCloseTo(60, 1)
  })
  it('an ordinary report of the same song keeps the correction', () => {
    expect(keepsSync(playing, { ...playing, elapsed: 62, at: NOW + 2_000 })).toBe(true)
    expect(keepsSync(playing, { ...playing, elapsed: 120, at: NOW + 2_000 })).toBe(false) // a seek
  })
  it('seek: a stale report is held at the target until the player confirms', () => {
    const hold = { key: sync.key, seconds: 150, at: NOW }
    const stale = heldSeek({ ...playing, elapsed: 61, at: NOW + 300 }, hold, NOW + 300)
    expect(stale.done).toBe(false)
    expect(positionMs(stale.track, NOW + 300) / 1000).toBeCloseTo(150.3, 1)
    const landed = heldSeek({ ...playing, elapsed: 150.5, at: NOW + 600 }, hold, NOW + 600)
    expect(landed.done).toBe(true)
    expect(landed.track.elapsed).toBe(150.5)
    expect(heldSeek({ ...playing, elapsed: 61 }, hold, NOW + 3_000).done).toBe(true) // the hold runs out
  })
})

// 2026-11-16, the owner's log: dragging the bar past 2:00 logged {"action":"seek","screen":"music","state":"lyrics"}
// then "Notchy action not wired yet": the index (seconds) was dropped by the 120 cap meant for list rows.
describe('the index an action may carry', () => {
  it('a seek keeps any second of the song', () => {
    expect(actionIndex('seek', 47)).toBe(47)
    expect(actionIndex('seek', 121)).toBe(121)
    expect(actionIndex('seek', 236)).toBe(236)
  })
  it('other actions keep the row cap; junk is dropped', () => {
    expect(actionIndex('todo-toggle', 121)).toBeUndefined()
    expect(actionIndex('todo-toggle', 3)).toBe(3)
    expect(actionIndex('seek', -1)).toBeUndefined()
    expect(actionIndex('seek', 1.5)).toBeUndefined()
    expect(actionIndex('seek', '40')).toBeUndefined()
  })
})

describe('the steady position read while lyrics show', () => {
  it('reads again every few seconds, not only on a jump', () => {
    expect(periodicReadDue(10_000, 0)).toBe(true)
    expect(periodicReadDue(5_000, 0)).toBe(false)
    expect(PERIODIC_READ_MS).toBeLessThanOrEqual(10_000)
  })
})
