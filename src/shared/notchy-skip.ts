// A next/previous click shows at once (2026-11-15, owner: "when you click next or the previous song, it takes a couple of
// seconds for it to actually update"). The player's own report comes 0.2 s (MediaRemote's debounce) to over a second
// (an osascript route) after the click; until then the card shows the song "changing" — title dimmed, the bar at 0, the
// record and lyrics faded — and the next real track replaces it. PURE; notchy-skip.test.ts.
import type { Track } from './notchy-events'

/** No answer from the player by then: the card goes back to what it shows (a skip that did nothing). */
export const SKIP_SETTLE_MS = 3_000

/** The card's track the moment next/previous is clicked: the same song, marked changing, its clock at 0 and held. */
export function changingTrack(t: Track, now: number): Track {
  return { ...t, changing: true, elapsed: 0, at: now, playing: false }
}
