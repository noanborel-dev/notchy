// ── THE FIRST WOW, THEN THE SIGN-IN (owner, 2026-11-11/12) ────────────────
//
// Notchy is free and a new install shows it working BEFORE it asks for an account (owner: "sign-in stays, simplest
// possible… AFTER the wow"; flow A picked on 2026-11-12 from the pictures). The wow is decided here, in one line:
//
//   THE WOW IS THE USER'S OWN THING SHOWING UP IN THEIR NOTCH: the song they just started, or a file they dropped on
//   the shelf.
//
// Not a canned demo (CLAUDE.md, "A teaching screen runs the real feature"): the setup screen says "Press play.", and
// only a real now-playing read with a title, or a real file on the shelf, lights Next ("That's Notchy."). AirPods
// connecting and a charger plugged in count too when they happen to land during the screen — real, theirs, and the
// same moments Notchy shows every day — but nobody is asked to go find their AirPods.
//
// Pure, so the rule is testable; NotchyStep.tsx and main feed it.

export type NotchyMoment =
  | { kind: 'nowPlaying'; title: string; artist?: string; app?: string; playing?: boolean }
  | { kind: 'shelf'; files: number }
  | { kind: 'airpods' }
  | { kind: 'charging' }

/** True when this moment is the user's own thing in their notch. */
export function isWow(m: NotchyMoment | null | undefined): boolean {
  if (!m) return false
  switch (m.kind) {
    // A paused track left over from yesterday is not "you just pressed play": it must be playing now, with a name.
    case 'nowPlaying': return m.playing !== false && m.title.trim() !== ''
    case 'shelf': return m.files > 0
    case 'airpods': return true
    case 'charging': return true
    default: return false
  }
}

/** The screen's words, before and after. One title each, no subtext (CLAUDE.md, "Keep it stupid simple"). */
export const NOTCHY_STEP_COPY = {
  ask: 'Press play.',
  wow: 'That’s Notchy.',
  /** The one quiet way in for someone with no music: the shelf. */
  noMusic: 'No music? Drop a file on the notch.',
  /** The notch's own words while nothing plays. */
  idleTitle: 'Nothing playing',
} as const

/** The setup's last screen (flow-paths.ts 'Set'): Done, or start voice now. */
export const NOTCHY_SET_COPY = {
  title: 'You’re set.',
  done: 'Done',
  voice: 'Try Notchy voice',
} as const
