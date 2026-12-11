// How many pictures Notchy keeps in memory (security review of notchy-integration 05755a58, Publishing, 2026-11-12).
// A track's artwork arrives as `art:<sha1>`, up to 4 MB of base64 each, and before this fix it was never let go: a day
// of Spotify grew main by hundreds of MB. The notch only ever draws the current track's art, so the last few are
// plenty (the previous one covers a quick skip back). AirPods pictures (`HeadphoneAssets/…`) are a handful per device
// and asked for once per run, so they stay.
// PURE; notchy-image-cache.test.ts.

/** Artwork kept, newest first; anything older is dropped. */
export const MAX_ARTWORK = 4

export const isArtwork = (key: string): boolean => key.startsWith('art:')

/** Store `value` under `key`, then drop the oldest artwork beyond `max`. Re-storing a key makes it the newest. */
export function cacheImage<V>(map: Map<string, V>, key: string, value: V, max = MAX_ARTWORK): void {
  map.delete(key)
  map.set(key, value)
  if (!isArtwork(key)) return
  let art = 0
  for (const k of map.keys()) if (isArtwork(k)) art++
  for (const k of map.keys()) {
    if (art <= max) break
    if (isArtwork(k)) { map.delete(k); art-- }
  }
}
