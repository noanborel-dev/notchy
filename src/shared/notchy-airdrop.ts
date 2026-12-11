// AirDrop for Notchy (2026-11-13; spec §2.5 "Shelf + AirDrop", owner: every feature in). Pure: what counts as a file
// that just arrived by AirDrop. notchy-airdrop.test.ts. Sending and watching: src/main/notchy/airdrop.ts.
//
// SENDING uses macOS's own AirDrop sheet (NSSharingService) with the files on the shelf: Apple gives no honest way to
// list nearby people, so the people picker is macOS's, never a drawn imitation.
// RECEIVING has no public event. The honest signal: macOS tags a file that arrives with com.apple.quarantine,
// "flags;hex seconds;agent;uuid", and AirDrop's agent is sharingd. Real tag from the owner's Downloads (2026-11-13; 89
// of his files carry it): "0081;6ad56e87;sharingd;7E151B3A-5022-44AE-A3FF-0E4DF011C520". There is no progress to show
// (sharingd writes the file whole), so Notchy has a "received" moment, not a progress ring.

/** The quarantine tag's parts, or null when it is not one. */
export function readQuarantine(tag: string | null): { agent: string; at: number } | null {
  if (!tag) return null
  const p = tag.split(';')
  if (p.length < 3 || !/^[0-9a-f]{1,8}$/i.test(p[1])) return null
  return { agent: p[2], at: parseInt(p[1], 16) * 1000 }
}

/** How recent a tag must be to be "just arrived": a file moved or renamed later keeps its old tag. */
export const FRESH_MS = 2 * 60_000

/** A file name the watcher should never report: hidden, or a download still in progress. */
export function isTransient(name: string): boolean {
  return name.startsWith('.') || /\.(download|crdownload|part|partial|tmp)$/i.test(name)
}

/** Did this file just arrive by AirDrop? */
export function isAirDropArrival(name: string, tag: string | null, now: number): boolean {
  if (isTransient(name)) return false
  const q = readQuarantine(tag)
  return !!q && q.agent === 'sharingd' && Math.abs(now - q.at) <= FRESH_MS
}

/**
 * How long to wait before watching Downloads again after a failed try. Real report (app_errors, 2026-11-15 to 11-17,
 * 0.1.74 to 0.1.82): fs.watch can fail once with EINTR, and nothing tried again until a settings change or a relaunch.
 */
export const WATCH_RETRY_MS = [1_000, 5_000, 30_000] as const

/** The wait after this many failures in a row (1 = the first), or null when it is time to give up. */
export function watchRetryDelay(failures: number): number | null {
  return WATCH_RETRY_MS[failures - 1] ?? null
}
