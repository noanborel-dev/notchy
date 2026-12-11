import { describe, expect, it } from 'vitest'
import { queueView } from './notchy-music-queue'
import { parsePlayerExtras, playerExtrasScript } from './now-playing'

describe('queueView (the music card\'s Queue, owner 2026-11-14)', () => {
  it('lists the songs up next when the player shared them', () => {
    expect(queueView({ source: 'apple', queue: [{ title: 'Paper Lanterns', artist: 'The Quiet Hours' }] })).toEqual({ rows: [{ title: 'Paper Lanterns', artist: 'The Quiet Hours' }] })
  })
  it('Spotify shares no queue: one line, never an empty list', () => {
    expect(queueView({ source: 'spotify' })).toEqual({ line: 'Your queue is in Spotify' })
  })
  it('Music with shuffle on: up next is not knowable', () => {
    expect(queueView({ source: 'apple', shuffle: true })).toEqual({ line: 'Shuffle is on' })
  })
  it('Music read with nothing after this song', () => {
    expect(queueView({ source: 'apple', shuffle: false, queue: [] })).toEqual({ line: 'Nothing up next' })
  })
})

describe('player extras over AppleScript', () => {
  it('reads Spotify\'s shuffling, and flips it first on the button', () => {
    expect(playerExtrasScript('Spotify')).toContain('return (shuffling as text)')
    expect(playerExtrasScript('Spotify')).not.toContain('set shuffling')
    expect(playerExtrasScript('Spotify', true)).toContain('set shuffling to not shuffling')
    expect(playerExtrasScript('Music', true)).toContain('set shuffle enabled to not shuffle enabled')
  })
  it('never addresses an app by itself — the caller checks System Events first; no script tells another app', () => {
    expect(playerExtrasScript('Music')).not.toContain('Spotify')
    expect(playerExtrasScript('Spotify')).not.toContain('"Music"')
  })
  it('parses shuffle on Spotify, with no queue', () => {
    expect(parsePlayerExtras('Spotify', 'true\n')).toEqual({ shuffle: true, queue: null })
    expect(parsePlayerExtras('Spotify', 'false\n')).toEqual({ shuffle: false, queue: null })
    expect(parsePlayerExtras('Spotify', '')).toEqual({ shuffle: null, queue: null })
  })
  it('parses Music\'s up next only with shuffle off', () => {
    const out = 'false\nPaper Lanterns\u001fThe Quiet Hours\nLow Tide\u001fHarbour Lights\n'
    expect(parsePlayerExtras('Music', out)).toEqual({ shuffle: false, queue: [{ title: 'Paper Lanterns', artist: 'The Quiet Hours' }, { title: 'Low Tide', artist: 'Harbour Lights' }] })
    expect(parsePlayerExtras('Music', 'true\n')).toEqual({ shuffle: true, queue: null })
  })
})
