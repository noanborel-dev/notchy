import { describe, it, expect } from 'vitest'
import { changingTrack } from './notchy-skip'
import { trackChanged } from './notchy-nowplaying'
import { guardedMediaScript } from './now-playing'
import type { Track } from './notchy-events'

// Owner, 2026-11-15: "when you click next or the previous song, it takes a couple of seconds for it to actually update".
const t: Track = { title: 'Paper Lanterns', artist: 'Milo Vance', album: 'x', duration: 200, elapsed: 80, at: 1000, playing: true, bundleId: 'com.spotify.client', app: 'spotify', artwork: null }

describe('a skip shows at the click', () => {
  it('the card\'s track is marked changing, its clock at 0 and held', () => {
    expect(changingTrack(t, 5000)).toMatchObject({ changing: true, elapsed: 0, at: 5000, playing: false, title: t.title })
  })
  it('the player\'s answer replaces it even for the same song (previous = restart)', () => {
    const c = changingTrack(t, 5000)
    expect(trackChanged(c, { ...t, elapsed: 0, at: 5000, playing: true })).toBe(true)
    expect(trackChanged(c, { ...c })).toBe(false)
  })
  it('the AppleScript route is ONE osascript that checks System Events before naming the app\'s words', () => {
    const s = guardedMediaScript('spotify', 'next')
    expect(s.indexOf('System Events')).toBeLessThan(s.indexOf('next track'))
    expect(s).toContain('run script "tell application \\"Spotify\\" to next track"')
    expect(s).not.toMatch(/^tell application "Spotify"/m)
  })
})
