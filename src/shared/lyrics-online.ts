// Lyrics are looked up online (lrclib.net, main/notchy/lyrics.ts) while `lyricsOnline` is on — ON by default, as in the
// source app's notch toolkit (owner's decision, 2026-11-30). The setting stays so Task 4 can add an off switch; with it
// false, no request is sent. PRIVACY: a lookup sends the song's title, artist, album and length to lrclib.net, so
// Notchy's privacy page must say so. PURE.
export const LYRICS_ONLINE_DEFAULT = true

export function lyricsLookupAllowed(o: { lyricsOnline?: unknown; musicOn: boolean }): boolean {
  if (!o.musicOn) return false
  return typeof o.lyricsOnline === 'boolean' ? o.lyricsOnline : LYRICS_ONLINE_DEFAULT
}
