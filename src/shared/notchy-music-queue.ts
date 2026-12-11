// The music card's Queue view (owner, 2026-11-14: Spotify's queue button, "the playing next list"): what it lists, or
// the one line it says instead. Spotify's AppleScript has no queue, and Music's up next is only knowable with shuffle off
// (shared/now-playing.ts playerExtrasScript), so the view is honest about which. PURE.
import type { MusicData } from './notchy-view'

export type QueueView = { rows: { title: string; artist: string }[] } | { line: string }

export function queueView(d: Pick<MusicData, 'source' | 'queue' | 'shuffle'>): QueueView {
  if (d.queue && d.queue.length) return { rows: d.queue }
  if (d.source === 'spotify') return { line: 'Your queue is in Spotify' }
  if (d.shuffle) return { line: 'Shuffle is on' }
  return { line: d.queue ? 'Nothing up next' : 'Up next' }
}
