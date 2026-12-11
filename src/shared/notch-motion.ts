// The open notch's calm motion: ONE place for how long things take and which curve they ride (2026-11-28,
// worktree-notch-motion-smooth).
//
// Owner, 2026-11-28: "it's always glitching when you click enter or when you click something, it always does a weird
// animation. I want much slower, much smoother animations. There should never be anything that disappears."
//
// What glitched (audit, AgentCards.tsx / NotchIndicator.tsx before this change):
//   - Card → next card, card → list, list → card: the slot is keyed by kind + session, so the old view UNMOUNTED in the
//     commit with no exit; the new one mounted under `.island-in`, which held it at opacity 0 for a 60 ms delay (the
//     panel showed nothing for a frame or four), then sprang in with a 3 px blur and a scale overshoot.
//   - The shape under it moved on ISLAND_SPRING (cubic-bezier(.32,1.25,.5,1)): every height change overshot and came
//     back — the "weird animation" after each Enter.
//   - Closing: the card faded in 140 ms while the shape took 300 ms, so an empty shape shrank for the last half.
//   - "Sending…" → "Sent": two overlays; the first unmounted, the second waited 60 ms at opacity 0 — the card flashed.
//   - A picked answer: the others went to opacity 0, then came BACK 420 ms later, before the card moved on at 650 ms.
//
// The rule now: nothing leaves without an exit; the old content fades out while the new fades in (a crossfade, the old
// one a little shorter so two half-faded layers never sit on top of each other for long); the shape moves on one calm
// ease-out with no overshoot. The switch bounce, the Home | Agents tab rise and the count-up keep their own motion
// (owner: keep those) — they are not here.
//
// PURE. notch-motion.test.ts.

/** Calm ease-out: quick to start, long soft landing, never past the target. Entrances, the shape, exits. */
export const NOTCH_EASE_OUT = 'cubic-bezier(.22,1,.36,1)'
/** For something moving on screen from one place to another (not entering or leaving). */
export const NOTCH_EASE_IN_OUT = 'cubic-bezier(.65,0,.35,1)'
/**
 * The OUTGOING half of a crossfade. Not ease-out: an ease-out fade is mostly gone in its first third, before the new
 * view has started, and the panel dips dark between the two (crossfadeCover below is the check).
 */
export const NOTCH_FADE_OUT = NOTCH_EASE_IN_OUT

export const NOTCH_MOTION = {
  /** The open notch's shape following its content (a card's height, card → list). Was 480 ms with an overshoot. */
  shapeMs: 460,
  /** The shape condensing back into the notch. Was 300 ms. */
  closeMs: 440,
  /** The content of a view that is leaving: card → next card, card → list. Fades, never blinks. */
  outMs: 300,
  /** The content that replaces it: starts while the old one is still half there, so the panel is never empty. */
  inDelayMs: 100,
  inMs: 420,
  /** How far content drifts while it fades: a hint of direction, not a slide (island-crossfade round 3: more read as smear). */
  risePx: 4,
  /** The card's own content leaving with a close (the "ghost"). Ends just before the shape lands. */
  leaveMs: 380,
  /** "Sending…" / "Sent" over an answered card: one layer whose words change; it fades in, never pops. */
  overlayMs: 360,
  /** The chosen answer's acknowledgement (a soft swell, no overshoot), and the others fading out. */
  ackMs: 460,
  awayMs: 360,
  /** Reduce Motion: fades only, short. */
  reducedMs: 160,
} as const

/**
 * The paste's check, owner's pick A (2026-11-28): the notch grows ~26 pt to the right with ONE small white check, no
 * word — in over 450 ms, held ~0.85 s, out over 450 ms; the check fades in after the shape has started and fades out
 * with it. The labelled outcomes (copied, an agent's "answered · …") and raw's amber dot ride the same slot and motion.
 */
export const PASTE_CHECK = { inMs: 450, holdMs: 850, outMs: 450, checkPt: 10, wingPt: 26 } as const
export const CHECK_TRANSITION = `${PASTE_CHECK.inMs}ms ${NOTCH_EASE_OUT}`
export const CHECK_OUT_TRANSITION = `${PASTE_CHECK.outMs}ms ${NOTCH_EASE_OUT}`
/** How long main holds a plain paste's check before 'idle': the shape's way in plus the hold. */
export const PASTE_CHECK_SHOWN_MS = PASTE_CHECK.inMs + PASTE_CHECK.holdMs

/** The CSS `transition` value for the open shape. */
export const SHAPE_TRANSITION = `${NOTCH_MOTION.shapeMs}ms ${NOTCH_EASE_OUT}`
export const CLOSE_TRANSITION = `${NOTCH_MOTION.closeMs}ms ${NOTCH_EASE_OUT}`

/**
 * How long a closing card is kept drawn (fading) after it leaves: until the shape has landed, plus a frame or two,
 * so its exit is never cut. Reduce Motion: the short fade and a margin.
 */
export function ghostHoldMs(reduce: boolean): number {
  return reduce ? NOTCH_MOTION.reducedMs + 60 : Math.max(NOTCH_MOTION.closeMs, NOTCH_MOTION.leaveMs) + 60
}

/**
 * The picked answer keeps its "chosen" look until the card changes (the next item reuses its elements) or, at the
 * latest, until the card has had time to say "Sent" and move on. Was 420 ms: the others came back before the card left.
 */
export function ackHoldMs(sentShowMs: number): number {
  return sentShowMs + NOTCH_MOTION.outMs + NOTCH_MOTION.inMs
}

/**
 * The identity of what the AgentCards slot shows. A change of identity is a different view in the same shape: the old
 * one crossfades out while the new one fades in. The SAME identity re-rendering (a new line, "Sent" on the same card)
 * changes in place. Mirrors AgentCardsBody's keys, which use this too, so they cannot drift apart.
 */
export function slotKey(view: { kind: string }): string {
  const v = view as { kind: string; id?: number; done?: unknown; row?: { sessionId: string }; card?: { mode?: string; id?: string; sessionId?: string } }
  switch (v.kind) {
    case 'draft': return `hey:${v.id}`
    case 'route': return 'route'
    case 'question': return 'question'
    case 'invite': return `invite:${v.card?.mode}`
    case 'command-key': return 'command-key'
    case 'tip': return `tip:${v.card?.id}`
    case 'switchDrop': return `switch-drop:${v.card?.sessionId}`
    case 'trick': return `trick:${v.card?.id}`
    case 'video': return `video:${v.card?.id}`
    case 'newTask': return 'new-task'
    case 'list': return v.done ? 'rapid-done' : 'list'
    case 'card': return `card:${v.row?.sessionId}`
    default: return v.kind
  }
}

/**
 * What the slot does on a commit: `crossfade` when something was drawn and what is drawn now is a different view (or
 * the same view coming back over its own closing ghost — a remount); `none` otherwise (first open, a close, in place).
 */
export function slotChange(o: { was: string | null; now: string | null; wasGhost: boolean }): 'crossfade' | 'none' {
  if (!o.was || !o.now) return 'none'
  return o.was !== o.now || o.wasGhost ? 'crossfade' : 'none'
}

/**
 * The outgoing copy's timing, given how visible the old content was when it was copied (a view interrupted mid-fade
 * must not jump back to full before fading). Starts where it was, takes the share of the fade that is left.
 */
export function outFrom(visible: number, reduce: boolean): { from: number; ms: number } {
  const v = Math.max(0, Math.min(1, Number.isFinite(visible) ? visible : 1))
  const full = reduce ? NOTCH_MOTION.reducedMs : NOTCH_MOTION.outMs
  return { from: v, ms: Math.max(80, Math.round(full * v)) }
}

/** The incoming view's timing. Reduce Motion: a short fade, no delay, no drift. */
export function inTiming(reduce: boolean): { delay: number; ms: number; rise: number } {
  return reduce ? { delay: 0, ms: NOTCH_MOTION.reducedMs, rise: 0 } : { delay: NOTCH_MOTION.inDelayMs, ms: NOTCH_MOTION.inMs, rise: NOTCH_MOTION.risePx }
}

/** The y values of a cubic-bezier string — a curve whose y leaves [0, 1] overshoots (or undershoots). */
export function overshoots(easing: string): boolean {
  const m = /cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/.exec(easing)
  if (!m) return false
  const y1 = Number(m[2]), y2 = Number(m[4])
  return y1 < 0 || y1 > 1 || y2 < 0 || y2 > 1
}

/** y of a cubic-bezier easing at time fraction x (0..1), by bisection on x. PURE. */
export function easeAt(easing: string, x: number): number {
  const m = /cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/.exec(easing)
  if (!m) return x
  const [x1, y1, x2, y2] = m.slice(1).map(Number)
  const k = Math.max(0, Math.min(1, x))
  const b = (a: number, c: number, t: number): number => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * c + t * t * t
  let lo = 0, hi = 1, t = k
  for (let i = 0; i < 40; i++) { t = (lo + hi) / 2; if (b(x1, x2, t) < k) lo = t; else hi = t }
  return b(y1, y2, t)
}

/**
 * How much of the panel is covered at `ms` into a swap: the old copy's opacity plus the new view's, capped at 1. The
 * owner's "never anything that disappears" as a number: notch-motion.test.ts asserts it never dips low.
 */
export function crossfadeCover(ms: number, reduce = false): number {
  const out = outFrom(1, reduce)
  const inn = inTiming(reduce)
  const old = 1 - easeAt(NOTCH_FADE_OUT, ms / out.ms)
  const neu = ms < inn.delay ? 0 : easeAt(NOTCH_EASE_OUT, (ms - inn.delay) / inn.ms)
  return Math.min(1, old + neu)
}

/**
 * Which question the slot is asking. A picked answer's "chosen" look (answerPop) is let go the moment this changes —
 * Publishing's review, 2026-11-28: answers are keyed by their label, so a next page with the same labels (Yes / No, then
 * Yes / No) reuses the same elements, no mutation fires, and the hold kept the next click dead for up to ackHoldMs.
 * Changes with: the view (slotKey), the held ask, the page of a multi-question ask, the ask's line, its options. Not with
 * "Sending…" / "Sent" on the same question. PURE.
 */
export function askIdentity(view: { kind: string }): string {
  const v = view as { kind: string; row?: { heldId?: string; line?: string; options?: readonly string[]; askStep?: { at: number; answered?: number }; replyStep?: { at: number } }; card?: { heldId?: string; question?: string; options?: readonly string[] } }
  const r = v.row, c = v.card
  return JSON.stringify([slotKey(view), r?.heldId ?? c?.heldId ?? null, r?.askStep?.at ?? null, r?.askStep?.answered ?? null, r?.replyStep?.at ?? null, r?.line ?? c?.question ?? null, (r?.options ?? c?.options ?? []).join('\u0001')])
}
