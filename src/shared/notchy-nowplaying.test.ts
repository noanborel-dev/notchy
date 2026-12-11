import { describe, it, expect } from 'vitest'
import { artworkFrom, mergeStreamLine, trackChanged, trackFromPayload, trackFromPlayer, trackKey, musicFirst } from './notchy-nowplaying'

// REAL_START is the stream as it started on the owner's Mac (2026-11-12, macOS 26.6, `stream --debounce=200
// --no-artwork --micros`): an empty payload, then the whole state of a paused video in Chrome. Title and artist are
// invented; every key and number is as printed. FULL and PAUSE follow the same shape for a playing Spotify track.
const REAL_START = [
  '{"type":"data","diff":false,"payload":{}}',
  '{"type":"data","diff":false,"payload":{"artist":"Sam Rivera","timestampEpochMicros":1794439231734394,"contentItemIdentifier":"6252E3F4-882A-4A93-A669-9AA99631D737","title":"a short clip","bundleIdentifier":"com.google.Chrome","elapsedTimeMicros":11872840,"album":"","durationMicros":36100000,"processIdentifier":696,"playbackRate":0,"playing":false}}',
]
const FULL = '{"type":"data","diff":false,"payload":{"bundleIdentifier":"com.spotify.client","playing":true,"title":"Paper Lanterns","artist":"The Quiet Hours","album":"Low Tide","durationMicros":214000000,"elapsedTimeMicros":61000000,"timestampEpochMicros":1762959600000000,"playbackRate":1}}'
const PAUSE = '{"type":"data","diff":true,"payload":{"playing":false,"playbackRate":0,"elapsedTimeMicros":75000000,"timestampEpochMicros":1762959614000000}}'
const GONE = '{"type":"data","diff":false,"payload":{}}'

describe('the adapter stream', () => {
  it('the real start: nothing, then a paused video in Chrome', () => {
    expect(trackFromPayload(mergeStreamLine({}, REAL_START[0]))).toBeNull()
    const t = trackFromPayload(REAL_START.reduce(mergeStreamLine, {}))
    expect(t).toEqual({ title: 'a short clip', artist: 'Sam Rivera', album: '', duration: 36.1, elapsed: 11.87284, at: 1794439231734, playing: false, bundleId: 'com.google.Chrome', app: 'other', artwork: null })
  })
  it('a full payload becomes a track', () => {
    const t = trackFromPayload(mergeStreamLine({}, FULL))
    expect(t).toEqual({ title: 'Paper Lanterns', artist: 'The Quiet Hours', album: 'Low Tide', duration: 214, elapsed: 61, at: 1762959600000, playing: true, bundleId: 'com.spotify.client', app: 'spotify', artwork: null })
  })
  it('a diff merges into it; a null key is removed', () => {
    let p = mergeStreamLine({}, FULL)
    p = mergeStreamLine(p, PAUSE)
    expect(trackFromPayload(p)).toMatchObject({ playing: false, elapsed: 75, title: 'Paper Lanterns' })
    p = mergeStreamLine(p, '{"type":"data","diff":true,"payload":{"album":null}}')
    expect(trackFromPayload(p)?.album).toBe('')
  })
  it('an empty full payload means nothing plays', () => {
    expect(trackFromPayload(mergeStreamLine(mergeStreamLine({}, FULL), GONE))).toBeNull()
  })
  it('ignores what is not a data line', () => {
    const p = mergeStreamLine({}, FULL)
    expect(mergeStreamLine(p, 'perl: warning')).toBe(p)
    expect(mergeStreamLine(p, '{"type":"error"}')).toBe(p)
  })
  it('a tab in a browser is shown as the browser', () => {
    const t = trackFromPayload({ title: 'A talk', bundleIdentifier: 'com.apple.WebKit.GPU', parentApplicationBundleIdentifier: 'com.apple.Safari' })
    expect(t).toMatchObject({ bundleId: 'com.apple.Safari', app: 'other' })
  })
})

describe('the fallback', () => {
  it('Music\'s and Spotify\'s own notification', () => {
    expect(trackFromPlayer({ type: 'player', bundleId: 'com.apple.Music', state: 'Paused', title: 'Night Bus', artist: 'Ada Vale', album: 'Late', duration: 180, elapsed: 0, at: 5, trackId: '' }))
      .toMatchObject({ app: 'music', playing: false, duration: 180 })
    expect(trackFromPlayer({ type: 'player', bundleId: 'com.spotify.client', state: 'Stopped', title: 'x', artist: '', album: '', duration: 0, elapsed: 0, at: 0, trackId: '' })).toBeNull()
  })
})

describe('trackChanged', () => {
  const a = trackFromPayload(mergeStreamLine({}, FULL))!
  it('the clock moving on is not a change', () => {
    expect(trackChanged(a, { ...a, elapsed: 71, at: a.at + 10_000 })).toBe(false)
  })
  it('a seek, a pause or another track is', () => {
    expect(trackChanged(a, { ...a, elapsed: 150, at: a.at + 10_000 })).toBe(true)
    expect(trackChanged(a, { ...a, playing: false })).toBe(true)
    expect(trackChanged(a, { ...a, title: 'Other' })).toBe(true)
    expect(trackKey(a)).not.toBe(trackKey({ ...a, title: 'Other' }))
  })
})

describe('artworkFrom', () => {
  it('reads the get output\'s artwork and refuses junk', () => {
    expect(artworkFrom('{"title":"x","artworkMimeType":"image/jpeg","artworkData":"/9j/4AAQ\\nSkZJRg=="}')).toEqual({ data: '/9j/4AAQSkZJRg==', mime: 'image/jpeg' })
    expect(artworkFrom('null')).toBeNull()
    expect(artworkFrom('{"artworkData":"<script>"}')).toBeNull()
  })
})

describe('music first (owner, 2026-11-13: a YouTube video replaced Spotify on the notch)', () => {
  const t = (app: 'spotify' | 'music' | 'other', title: string, playing = true) =>
    ({ title, artist: 'A', album: '', duration: 200, elapsed: 10, at: 0, playing, bundleId: '', app, artwork: null }) as Parameters<typeof musicFirst>[0]
  it('a browser video never replaces the Spotify song; the song stays, paused', () => {
    expect(musicFirst(t('spotify', 'Sign of the Times'), t('other', 'A YouTube video'))).toMatchObject({ title: 'Sign of the Times', playing: false })
  })
  it('nothing playing keeps the last song, paused', () => {
    expect(musicFirst(t('spotify', 'Sign of the Times'), null)).toMatchObject({ title: 'Sign of the Times', playing: false })
  })
  it('another song from Spotify or Music always wins', () => {
    expect(musicFirst(t('spotify', 'Old'), t('music', 'New'))?.title).toBe('New')
  })
  it('Spotify only (owner: "always keep Spotify only"): a video never shows, even with no song yet', () => {
    expect(musicFirst(null, t('other', 'A video'))).toBeNull()
    expect(musicFirst(t('other', 'Video 1'), t('other', 'Video 2'))).toBeNull()
  })
})
