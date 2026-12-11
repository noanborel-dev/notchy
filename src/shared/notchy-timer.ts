// Notchy's timer (spec 2026-11-11 §2 #7, timer.html): the clock lives in main, not in the helper and not in the notch
// page (which only ticks its digits between views). One timer at a time. PURE: the state and what each click does;
// main keeps the one setTimeout for the end (notchy-painter.ts). notchy-timer.test.ts.
//
// Timer v2 / Focus v2 (the owner's approved design, 2026-11-13, docs/design/notchy/mockups/timer-v2/): the length is
// set on a drag ruler, 1 minute to 4 hours (`RULER_MIN`/`RULER_MAX`), 15 by default (the reference's centred value);
// Focus has 25 / 50 / 1 h / 2 h picks and a Pomodoro with 15 / 25 / 1 h / 2 h, whose work leg is followed by a
// 5-minute break (`POMODORO_BREAK_MIN`, the design draws it as five white ticks after the mark) and then work again,
// round and round until ✕ — the design's own loop ("Pomodoro loops focus → break → focus").
import type { TimerData } from './notchy-view'

export interface TimerClock {
  label: string
  total: number
  /** ms since 1970 when it runs out, while running. */
  endsAt: number | null
  /** Seconds left while paused (or set, not started). */
  left: number
}

/** The ruler's range in minutes: one minute to four hours (timer-v2.js MIN / MAX). */
export const RULER_MIN = 1
export const RULER_MAX = 240
/** Where the ruler rests before anyone touches it: the reference's 15, centred (timer-v2.js PITCH note). */
export const DEFAULT_TIMER_MIN = 15
export const DEFAULT_FOCUS_MIN = 25

export const DEFAULT_TIMER: TimerClock = { label: 'Timer', total: DEFAULT_TIMER_MIN * 60, endsAt: null, left: DEFAULT_TIMER_MIN * 60 }

/** Seconds left now. */
export const leftOf = (t: TimerClock, now: number): number => (t.endsAt !== null ? Math.max(0, Math.ceil((t.endsAt - now) / 1000)) : t.left)

/** What the screen draws. */
export function timerData(t: TimerClock, now: number): TimerData {
  return { label: t.label, total: t.total, remaining: leftOf(t, now), paused: t.endsAt === null }
}

/** A whole number of minutes the ruler can hold, else null. PURE. */
/**
 * Where the ruler lands when the finger lets go: the minute under the triangle, nothing carried past it (owner's live
 * try, 2026-11-13: "it brings to your thing and then slides like 2 or 3 minutes past that, which is really annoying" —
 * the design's fling carried 160 ms of velocity). Clamped to the ruler. PURE.
 */
export const rulerLanding = (at: number): number => Math.max(RULER_MIN, Math.min(RULER_MAX, Math.round(Number.isFinite(at) ? at : RULER_MIN)))
export const rulerMinutes = (m: unknown): number | null => (typeof m === 'number' && Number.isFinite(m) && Math.round(m) >= RULER_MIN && Math.round(m) <= RULER_MAX ? Math.round(m) : null)

/** One click on the timer, or null when it does nothing. `minutes` for a preset, and for Start from the ruler (its value). */
export function timerAfter(t: TimerClock, action: 'timer-start' | 'timer-repeat' | 'timer-pause' | 'timer-preset', now: number, minutes?: number): TimerClock | null {
  switch (action) {
    case 'timer-preset': {
      const m = rulerMinutes(minutes)
      if (m === null) return null
      return { ...t, total: m * 60, left: m * 60, endsAt: null }
    }
    case 'timer-start': {
      if (t.endsAt !== null) return t
      // Start from the ruler carries the minutes it was dragged to (timer-v2: the card holds the value until Start).
      const m = rulerMinutes(minutes)
      const base = m !== null ? { ...t, total: m * 60, left: m * 60 } : t
      return { ...base, endsAt: now + leftOf(base, now) * 1000 }
    }
    case 'timer-repeat':
      return { ...t, left: t.total, endsAt: now + t.total * 1000 }
    case 'timer-pause':
      return t.endsAt !== null ? { ...t, left: leftOf(t, now), endsAt: null } : { ...t, endsAt: now + t.left * 1000 }
  }
}

// ── Focus v2 and the Pomodoro ──
export type FocusMode = 'focus' | 'pomodoro'
export type FocusPhase = 'focus' | 'break'

/** The Pomodoro's break (timer-v2.js BREAK). */
export const POMODORO_BREAK_MIN = 5

/** A focus session's clock: the timer's clock plus its mode, its leg, and the work length the next leg goes back to. */
export interface FocusClock extends TimerClock {
  mode: FocusMode
  phase: FocusPhase
  /** The work leg's minutes (what the ruler was set to), so a break knows what follows it. */
  work: number
}

/** A focus session set to `minutes` and started now. PURE. */
export function focusStarted(minutes: number, mode: FocusMode, now: number): FocusClock | null {
  const m = rulerMinutes(minutes)
  if (m === null) return null
  return { label: mode === 'pomodoro' ? 'Pomodoro' : 'Focus', total: m * 60, left: m * 60, endsAt: now + m * 60_000, mode, phase: 'focus', work: m }
}

/**
 * The leg that follows when a focus clock runs out: a Pomodoro's work leg is followed by the 5-minute break and the
 * break by the work leg again, started now; a plain focus is over (null). PURE.
 */
export function focusNextLeg(f: FocusClock, now: number): FocusClock | null {
  if (f.mode !== 'pomodoro') return null
  const phase: FocusPhase = f.phase === 'break' ? 'focus' : 'break'
  const minutes = phase === 'break' ? POMODORO_BREAK_MIN : f.work
  return { ...f, phase, total: minutes * 60, left: minutes * 60, endsAt: now + minutes * 60_000 }
}
