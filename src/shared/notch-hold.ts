// What may close the open notch (2026-11-09, worktree-stays-open-lock). ONE rule for every surface the notch opens.
//
// Owner, 2026-11-09: "you still don't have the lock like we discussed… You still don't have the thing where when you
// click on a session or whatever, it stays open until you click elsewhere." The day's first fix (0c77c971) covered only
// a needs-you card he opened; the list, a working or finished card, the Apps grid and a drop-down he had clicked still
// went when the pointer left. So the decision is no longer per surface:
//
//   1. THE LOCK. While it is on, nothing closes the notch: not the pointer leaving, a click elsewhere, Esc, a dictation
//      or a notice taking the notch, a card being answered. A close the user ASKED for on the notch itself (×, Later,
//      Send on a card that has nothing left) shows the list instead, so the notch stays open. Only a second click on the
//      lock ends it; it is never saved, so a restart starts unlocked.
//   2. CLICKED OPEN. A surface he clicked open, or clicked in (a drop-down he pressed a button on included), stays until a
//      click elsewhere or Esc. The pointer leaving never closes it.
//   3. Anything else (came down by itself, opened by voice) keeps its older rules — the caller's own code ('legacy').
//
// Words he has not sent are never thrown away by a click elsewhere (`holdsWords`: a Hey Notchy reply being written): that
// stays on its older rules too.
//
// PURE. notch-hold.test.ts, one block per surface. Used by agent-hub.ts (hubClosePanel, hubClickedAway, hubForgetPanel).

/** Every surface the open notch shows. The rule does not depend on it; it is there for the log and for the tests. */
export type HoldSurface = 'list' | 'card' | 'dropdown' | 'apps' | 'hey' | 'newTask' | 'route' | 'question'

/** How it came up: a click on the notch (or a click in it since), or by itself (a drop-down, a dictation, an answer). */
export type HoldOpener = 'click' | 'self'

/**
 * Why something wants it closed.
 * - pointer: the pointer left it (the page's leave, or main's watch)
 * - outside: a click somewhere other than the notch
 * - esc: the Esc key (anywhere — the notch window never has focus)
 * - taken: a dictation, a notice or a drawer takes the notch
 * - x: its × (or the Hey card's ✕)
 * - later: "Later" / "Not now"
 * - answered: answered, sent or done
 * - gone: it closed for a reason of its own (its session moved on, its timer, Open in Claude)
 */
export type CloseCause = 'pointer' | 'outside' | 'esc' | 'taken' | 'x' | 'later' | 'answered' | 'gone'

/** keep: nothing closes. close: close it now. list: show the list instead (locked). legacy: the caller's older rules. */
export type HoldVerdict = 'keep' | 'close' | 'list' | 'legacy'

export function holdVerdict(o: {
  surface: HoldSurface
  openedBy: HoldOpener
  locked: boolean
  cause: CloseCause
  /** Unsent words that a close would lose (not words kept in a draft map). */
  holdsWords?: boolean
}): HoldVerdict {
  if (o.locked) {
    // Asked for on the notch itself: the notch stays open, on the list. A card answered keeps showing its session.
    if (o.cause === 'x' || o.cause === 'later') return 'list'
    if (o.cause === 'answered') return o.surface === 'card' || o.surface === 'dropdown' ? 'keep' : 'list'
    return 'keep'
  }
  if (o.openedBy === 'click') {
    if (o.cause === 'pointer') return 'keep'
    if (o.holdsWords) return 'legacy'
    if (o.cause === 'outside' || o.cause === 'esc') return 'close'
  }
  return 'legacy'
}

/**
 * Notch actions that are NOT a click by him (the page reporting a leave, a read, typing, a press's first half, the pointer
 * on the command key's card). Every other action on the notch is a click on it, and makes what is open "clicked open"
 * (rule 2).
 */
const NOT_CLICKS = new Set(['panel-close', 'card-read', 'reply-draft', 'new-task-draft', 'box-keys', 'dnd-down', 'question-words', 'command-key-listen', 'switch-drop-open'])
export function actionIsClick(action: string): boolean { return !NOT_CLICKS.has(action) }

/**
 * The lock's look (docs/design/NOTCH.md). Owner's picks, 2026-11-09: "Top right, by the close" — a small round button
 * just left of the ✕ (the list, with no ✕, has it in the same corner), filled #2E5697 while locked, no fill and an ink-45
 * padlock when not; and "Blue edge" — while locked, a 2px blue inset line along the open notch's bottom.
 */
export const LOCK_INK_REST = 'rgba(255,255,255,.45)' // ink-45 on the dark notch
export const LOCK_FILL = '#2E5697' // the round button, locked
export const LOCK_EDGE = 'inset 0 -2px 0 #2E5697' // a light edge along the bottom, never a border
