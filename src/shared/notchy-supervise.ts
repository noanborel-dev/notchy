// Keeping Notchy's two child processes alive (2026-11-12): native/notchy-kit and the now-playing adapter. Pure, so
// the restart policy and the line splitting are tested (notchy-supervise.test.ts); src/main/notchy/ does the spawning.
//
// THE POLICY. A helper that dies is restarted after 1 s, then 2, 4, 8… up to 60 s; a run that lasted 2 minutes
// resets the count. Five deaths inside 10 minutes and it is left down until the next launch (or wake): a helper that
// crashes on start every second would otherwise cost more battery than Notchy saves. Notchy then just shows nothing;
// dictation never depends on it.

export const RESTART_FIRST_MS = 1_000
export const RESTART_MAX_MS = 60_000
export const HEALTHY_RUN_MS = 2 * 60_000
export const GIVE_UP_DEATHS = 5
export const GIVE_UP_WINDOW_MS = 10 * 60_000

export interface Supervision {
  /** Times of recent deaths (ms), oldest first. */
  deaths: number[]
  /** Deaths since the last healthy run (the next wait doubles with each). */
  streak: number
}

export const FRESH_SUPERVISION: Supervision = { deaths: [], streak: 0 }

/** After a death at `now` of a run that started at `startedAt`: wait this long and restart, or null to give up. */
export function afterDeath(s: Supervision, startedAt: number, now: number): { next: Supervision; restartInMs: number | null } {
  const healthy = now - startedAt >= HEALTHY_RUN_MS
  const deaths = [...s.deaths.filter(t => now - t < GIVE_UP_WINDOW_MS), now]
  const streak = healthy ? 1 : s.streak + 1
  const next = { deaths, streak }
  if (deaths.length >= GIVE_UP_DEATHS) return { next, restartInMs: null }
  return { next, restartInMs: Math.min(RESTART_MAX_MS, RESTART_FIRST_MS * 2 ** (streak - 1)) }
}

/** The longest line kept (an image line is ~1 MB at most; artwork is capped at 4 MB of base64). */
export const MAX_LINE = 5_000_000

export interface LineBuffer {
  rest: string
  /** Inside a line that grew past MAX_LINE: everything up to its newline is thrown away. */
  skipping: boolean
}

export const EMPTY_LINE_BUFFER: LineBuffer = { rest: '', skipping: false }

/**
 * Split a stdout chunk into whole lines, carrying the unfinished end. A line past MAX_LINE is dropped whole, so a
 * runaway print can never grow memory without end.
 */
export function splitLines(b: LineBuffer, chunk: string): { lines: string[]; buffer: LineBuffer; dropped: number } {
  const parts = (b.rest + chunk).split('\n')
  const tail = parts.pop() ?? ''
  const lines: string[] = []
  let dropped = 0
  let skipping = b.skipping
  for (const p of parts) {
    if (skipping) { skipping = false; dropped++; continue }
    if (p.length > MAX_LINE) { dropped++; continue }
    if (p.trim()) lines.push(p)
  }
  if (tail.length > MAX_LINE) return { lines, buffer: { rest: '', skipping: true }, dropped }
  return { lines, buffer: { rest: tail, skipping }, dropped }
}
