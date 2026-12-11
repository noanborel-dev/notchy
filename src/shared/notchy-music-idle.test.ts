import { describe, expect, it } from 'vitest'
import { appleScriptString, idleMusicApp, MUSIC_PLAYLISTS_MAX, parsePlaylists, playAppScript, playlistsScript, playPlaylistScript, rememberedMusicApp } from './notchy-music-idle'
import { detectedMusicApp } from './notchy-music-idle'

describe('Home\'s music tile with nothing playing (owner, 2026-11-13: "it should always be there")', () => {
  it('plays the app last heard playing, else Spotify when installed, else Music', () => {
    expect(idleMusicApp({ last: 'music', spotifyInstalled: true })).toBe('music')
    expect(idleMusicApp({ last: 'spotify', spotifyInstalled: true })).toBe('spotify')
    expect(idleMusicApp({ last: null, spotifyInstalled: true })).toBe('spotify')
    expect(idleMusicApp({ last: undefined, spotifyInstalled: false })).toBe('music')
    // Spotify remembered, then removed: Music.
    expect(idleMusicApp({ last: 'spotify', spotifyInstalled: false })).toBe('music')
  })
  it('remembers only Spotify or Music, never a browser', () => {
    expect(rememberedMusicApp('spotify')).toBe('spotify')
    expect(rememberedMusicApp('music')).toBe('music')
    expect(rememberedMusicApp('other')).toBeNull()
    expect(rememberedMusicApp(undefined)).toBeNull()
  })
  it('Play asks whether the app runs without launching it, launches it only then, and plays', () => {
    const s = playAppScript('spotify')
    expect(s).toContain('if application "Spotify" is not running then')
    expect(s).toContain('tell application "Spotify" to launch')
    expect(s.trim().endsWith('tell application "Spotify" to play')).toBe(true)
    expect(playAppScript('music')).toContain('tell application "Music" to play')
  })
  it('lists Apple Music\'s own playlists (no Library, no folders), one per separator', () => {
    expect(playlistsScript()).toContain('user playlists whose special kind is none')
    expect(playlistsScript()).toContain('if application "Music" is not running then')
  })
  it('reads the list: trimmed, each once, at most eight', () => {
    expect(parsePlaylists('Road Trip\u001f  Focus  \u001fRoad Trip\u001f\u001f')).toEqual(['Road Trip', 'Focus'])
    const many = Array.from({ length: 12 }, (_, i) => `List ${i}`).join('\u001f')
    expect(parsePlaylists(many)).toHaveLength(MUSIC_PLAYLISTS_MAX)
    expect(parsePlaylists('')).toEqual([])
  })
  it('a playlist name with quotes or backslashes cannot break out of the script', () => {
    expect(appleScriptString('Say "hi" \\ bye')).toBe('"Say \\"hi\\" \\\\ bye"')
    expect(playPlaylistScript('a"\nb')).toBe('tell application "Music" to play playlist "a\\" b"')
  })
})

describe('detectedMusicApp (owner, 2026-11-15: "auto detect rather than ask")', () => {
  it('the app playing now wins', () => {
    expect(detectedMusicApp({ playing: 'music', last: 'spotify', spotifyInstalled: true })).toBe('music')
    expect(detectedMusicApp({ playing: 'spotify', last: 'music', spotifyInstalled: true })).toBe('spotify')
  })
  it('nothing (or a browser) playing: the last one heard', () => {
    expect(detectedMusicApp({ playing: 'other', last: 'music', spotifyInstalled: true })).toBe('music')
    expect(detectedMusicApp({ playing: undefined, last: 'spotify', spotifyInstalled: true })).toBe('spotify')
  })
  it('no history: Spotify if installed, else Music', () => {
    expect(detectedMusicApp({ playing: null, last: null, spotifyInstalled: true })).toBe('spotify')
    expect(detectedMusicApp({ playing: null, last: null, spotifyInstalled: false })).toBe('music')
  })
})
