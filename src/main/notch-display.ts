// Which display the notch lives on, and what a display change does to it.
// Pure; index.ts listens to `screen` and `powerMonitor` and carries it out.
//
// Owner, 2026-09-28: "The UI stays on the main screen or the screen where
// it was launched, even after disconnecting a display and switching to
// the MacBook. The notch does not appear on the MacBook after
// disconnecting the external display." Main placed the indicator window
// once, at launch, and moved it only when a recording started; nothing
// listened for a display being added, removed or changed, so an
// unplugged display took the notch with it.
//
// HOME is where it waits: the display under the cursor, else the main
// one. SUPERSEDED 2026-09-28 (round 5): it was the built-in display, for
// its hardware notch. Owner, on 0.1.30: "The notch currently switches only
// when dictating in another window… I want it to always follow the
// display or cursor location… I do not want the app to switch between
// devices while dictating." So at rest it follows the cursor between
// displays (createDisplayFollower), and during a dictation it never moves.

export interface Rect { x: number; y: number; width: number; height: number }
export interface DisplayInfo { id: number; internal: boolean; bounds: Rect }

const contains = (b: Rect, p: { x: number; y: number }) =>
  p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height

export function homeDisplay(
  displays: DisplayInfo[],
  cursor: { x: number; y: number },
  primaryId: number,
): DisplayInfo | null {
  if (displays.length === 0) return null
  return displays.find((d) => contains(d.bounds, cursor))
    ?? displays.find((d) => d.id === primaryId)
    ?? displays[0]
}

/**
 * 'rehome': place it on homeDisplay(). 'refit': leave it on its display
 * (a dictation is showing there) and just re-read that display's geometry.
 *
 * The window spans its display exactly (x, y and width), so a display
 * "still being there" means one with those bounds. A resolution change
 * gives the same display new bounds, and the window then no longer fits
 * it — that is handled as a move, which is what it needs.
 */
export function displayChangeAction(input: {
  windowBounds: { x: number; y: number; width: number }
  displays: DisplayInfo[]
  state: string
}): 'rehome' | 'refit' {
  const w = input.windowBounds
  const stillThere = input.displays.some((d) => d.bounds.x === w.x && d.bounds.y === w.y && d.bounds.width === w.width)
  if (!stillThere) return 'rehome'
  return input.state === 'idle' ? 'rehome' : 'refit'
}

/**
 * macOS reports one reconfiguration as a burst — removed, then metrics
 * changed on each remaining display, sometimes twice. Acting once, after
 * it settles, avoids moving the window three times in 50ms.
 */
export const DISPLAY_SETTLE_MS = 250

// ── FOLLOWING THE CURSOR ──────────────────────────────────────────────
//
// Electron reports no global mouse movement, so index.ts polls the cursor
// (`screen.getCursorScreenPoint()` — one synchronous AppKit read) every
// FOLLOW_POLL_MS, and only while more than one display is attached. At
// four reads a second it costs nothing measurable, and on a single
// display it does not run at all.

/** How often the cursor's display is read, with more than one display. */
export const FOLLOW_POLL_MS = 250

/**
 * Consecutive reads the cursor must spend on another display before the
 * notch moves — half a second. A pointer sweeping across a display on
 * its way somewhere else does not drag the notch along.
 */
export const FOLLOW_CONFIRM_POLLS = 2

/**
 * After a dictation ends, how long before the notch may move: the result
 * is held on screen and then folds home (~440ms), and a move in the
 * middle of that would jump it across displays mid-animation.
 */
export const FOLLOW_AFTER_IDLE_MS = 600

export function createDisplayFollower() {
  let pendingId: number | null = null
  let count = 0
  return {
    /** The display to move the notch to now, or null to leave it. */
    tick(input: {
      /** main's tracked state — anything but 'idle' is a dictation. */
      state: string
      /** The typing reminder is showing; it stays where it is. */
      nudging: boolean
      idleForMs: number
      windowDisplayId: number | null
      cursorDisplayId: number | null
    }): number | null {
      const eligible = input.state === 'idle'
        && !input.nudging
        && input.idleForMs >= FOLLOW_AFTER_IDLE_MS
        && input.cursorDisplayId !== null
        && input.cursorDisplayId !== input.windowDisplayId
      if (!eligible) {
        pendingId = null
        count = 0
        return null
      }
      if (pendingId !== input.cursorDisplayId) {
        pendingId = input.cursorDisplayId
        count = 0
      }
      count++
      if (count < FOLLOW_CONFIRM_POLLS) return null
      pendingId = null
      count = 0
      return input.cursorDisplayId
    },
  }
}

/**
 * The notch window off the top of its display (2026-11-04, "the notch is too high up"). Put back once per drift: a tick that
 * finds it in place arms the next one. If macOS keeps it off, one try and no more, so a timer cannot fight it forever; and
 * PLACE_TRIES_MAX per display configuration are LOGGED, so a window that keeps drifting cannot fill the log. Since
 * 2026-11-09 it is still put back after that: every drawing's capture moves it (index.ts watchIndicatorPlace), and capping
 * the puts left the notch up for good after the 20th drawing of a session.
 */
export const PLACE_TRIES_MAX = 20
export interface PlaceWatch { displays: string; tries: number; armed: boolean }
// 2026-11-15 (a friend's live try: the Agents drop-down from the green ring "not centred under the notch, off to one
// side"): the window spans its display exactly, and everything the notch draws is centred on the WINDOW's centre — the
// housing is the display's. A window off by x or width moves every drop-down off the housing by half the difference,
// while at rest (the band empty, the rings beside it) nothing shows it. This watched y and height only, so a sideways move
// or a resize stayed for good. `left` / `width` are checked when given (index.ts always gives them).
export function placeTick(was: PlaceWatch | null, o: { at: { x?: number; y: number; width?: number; height: number }; top: number; height: number; left?: number; width?: number; displays: string }): { put: boolean; log: boolean; watch: PlaceWatch } {
  const watch: PlaceWatch = was && was.displays === o.displays ? was : { displays: o.displays, tries: 0, armed: true }
  const spans = (o.left === undefined || o.at.x === o.left) && (o.width === undefined || o.at.width === o.width)
  if (o.at.y === o.top && o.at.height === o.height && spans) return { put: false, log: false, watch: { ...watch, armed: true } }
  if (!watch.armed) return { put: false, log: false, watch }
  const tries = watch.tries + 1
  return { put: true, log: tries <= PLACE_TRIES_MAX, watch: { ...watch, tries, armed: false } }
}
