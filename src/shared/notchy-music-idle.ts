// Home's music tile with nothing playing (owner, 2026-11-13: "I feel like it should always be there so you can always
// play music whenever, y'know? Ideally is there a way to choose playlist or no?"). The tile stays on Home: the record at
// rest with the arm up, the app's name, Play — and, for Apple Music, its playlists. PURE: the app choice and the
// AppleScript; main runs them (index.ts, 'music-play' / 'music-playlists' / 'music-playlist').
//
// - Play is the person asking for music, so it may LAUNCH the app (CLAUDE.md's rule is about never launching an app
//   by asking it something; here launching is the point). `application "X" is running` asks without launching.
// - Playlists: Apple Music lists its own over AppleScript, on the Mac. Spotify has no AppleScript for its playlists
//   (only its Web API, with a login and the network), so Spotify gets Play only and no playlist button — nothing about
//   playlists leaves the Mac (the owner's rule for Notchy: what Home holds needs nothing sent off the Mac).

export type IdleMusicApp = 'spotify' | 'music'

/** The names Home shows: the app's own, as macOS names it. */
export const IDLE_MUSIC_NAME: Record<IdleMusicApp, string> = { spotify: 'Spotify', music: 'Music' }

/** At most this many playlists on the tile (the 2 × 1 tile holds two columns of four). */
export const MUSIC_PLAYLISTS_MAX = 8

/**
 * Which app the idle tile plays: the Spotify or Music last heard playing (Settings notchy.lastMusicApp, saved by main
 * as songs come), else Spotify when it is installed, else Music (on every Mac). A remembered Spotify that has since been
 * removed falls back the same way. PURE.
 */
export function idleMusicApp(o: { last: IdleMusicApp | null | undefined; spotifyInstalled: boolean }): IdleMusicApp {
  if (o.last === 'music') return 'music'
  if (o.last === 'spotify' && o.spotifyInstalled) return 'spotify'
  return o.spotifyInstalled ? 'spotify' : 'music'
}

/**
 * The music app, detected (owner, 2026-11-15: "auto detect rather than ask" — Settings → Notch's "Music app: Apple Music |
 * Spotify" switch is gone): the Spotify or Music playing now (MediaRemote's now-playing app), else the last one heard
 * (idleMusicApp: lastMusicApp), else Spotify when installed, else Music. PURE.
 */
export function detectedMusicApp(o: { playing: unknown; last: IdleMusicApp | null | undefined; spotifyInstalled: boolean }): IdleMusicApp {
  const now = rememberedMusicApp(o.playing)
  if (now) return now
  return idleMusicApp({ last: o.last, spotifyInstalled: o.spotifyInstalled })
}

/** Only these two apps can be remembered; anything else (a browser, a video) leaves the last one as it was. PURE. */
export const rememberedMusicApp = (app: unknown): IdleMusicApp | null => (app === 'spotify' || app === 'music' ? app : null)

/** Text inside an AppleScript string literal: backslashes and quotes escaped, line breaks dropped. PURE. */
export function appleScriptString(s: string): string {
  return `"${s.replace(/[\r\n]+/g, ' ').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/** Launch the app if it is not running (it needs a moment before it takes `play`), then play: it resumes what it last played. PURE. */
export function playAppScript(app: IdleMusicApp): string {
  const name = IDLE_MUSIC_NAME[app]
  return `if application "${name}" is not running then
  tell application "${name}" to launch
  delay 2
end if
tell application "${name}" to play`
}

/**
 * Apple Music's playlists, one name per ASCII 31: the person's own (special kind none — no Library, no folders),
 * smart ones included. Launched first if needed: he asked to see them.
 */
export function playlistsScript(): string {
  return `set sep to (ASCII character 31)
if application "Music" is not running then
  tell application "Music" to launch
  delay 1.5
end if
tell application "Music"
  set out to ""
  repeat with p in (user playlists whose special kind is none)
    set out to out & (name of p) & sep
  end repeat
  return out
end tell`
}

/** playlistsScript's answer: names, trimmed, each once, at most MUSIC_PLAYLISTS_MAX. PURE. */
export function parsePlaylists(out: string): string[] {
  const names: string[] = []
  for (const raw of out.split('\u001f')) {
    const n = raw.replace(/\s+/g, ' ').trim()
    if (n && !names.includes(n)) names.push(n)
    if (names.length >= MUSIC_PLAYLISTS_MAX) break
  }
  return names
}

/** Play one of the listed playlists by its name (main looks the name up by index in its own list; never the page's text). PURE. */
export function playPlaylistScript(name: string): string {
  return `tell application "Music" to play playlist ${appleScriptString(name)}`
}
