import { describe, it, expect } from 'vitest'
import { homeDisplay, displayChangeAction, createDisplayFollower, FOLLOW_CONFIRM_POLLS, FOLLOW_AFTER_IDLE_MS, type DisplayInfo , placeTick, PLACE_TRIES_MAX, type PlaceWatch } from './notch-display'

// Owner, 2026-09-28: "The UI stays on the main screen or the screen where
// it was launched, even after disconnecting a display and switching to
// the MacBook. The notch does not appear on the MacBook after
// disconnecting the external display." Nothing in main listened for a
// display change; the indicator window was placed once.

// A MacBook Pro's built-in panel (1512×982 logical, the notched 14") and
// a 2560×1440 external to its left, as macOS reports them.
const builtIn: DisplayInfo = { id: 1, internal: true, bounds: { x: 0, y: 0, width: 1512, height: 982 } }
const external: DisplayInfo = { id: 2, internal: false, bounds: { x: -2560, y: -458, width: 2560, height: 1440 } }
const external2: DisplayInfo = { id: 3, internal: false, bounds: { x: 1512, y: 0, width: 1920, height: 1080 } }

// SUPERSEDED 2026-09-28 (round 5): home was the built-in display. Owner:
// "The notch currently switches only when dictating in another window… I
// want it to always follow the display or cursor location… I do not want
// the app to switch between devices while dictating."
describe('which display the notch lives on when nothing is happening', () => {
  it('the display under the cursor — built-in or not', () => {
    expect(homeDisplay([external, builtIn], { x: -1000, y: 200 }, 1)?.id).toBe(2)
    expect(homeDisplay([external, builtIn], { x: 300, y: 200 }, 2)?.id).toBe(1)
  })

  it('cursor off every display: the main one', () => {
    expect(homeDisplay([external, external2], { x: 99_999, y: 99_999 }, 2)?.id).toBe(2)
  })

  it('no displays (mid-reconfiguration): none', () => {
    expect(homeDisplay([], { x: 0, y: 0 }, 1)).toBeNull()
  })
})

describe('following the cursor between displays', () => {
  const idle = (cursorDisplayId: number, over: Partial<{ state: string; nudging: boolean; idleForMs: number; windowDisplayId: number }> = {}) =>
    ({ state: 'idle', nudging: false, idleForMs: 10_000, windowDisplayId: 1, cursorDisplayId, ...over })

  it('moves once the cursor has stayed on another display for a moment', () => {
    const f = createDisplayFollower()
    for (let i = 1; i < FOLLOW_CONFIRM_POLLS; i++) expect(f.tick(idle(2))).toBeNull()
    expect(f.tick(idle(2))).toBe(2)
  })

  it('does not move for a cursor that only crossed over and came back', () => {
    const f = createDisplayFollower()
    expect(f.tick(idle(2))).toBeNull()
    expect(f.tick(idle(1))).toBeNull()
    expect(f.tick(idle(2))).toBeNull()
  })

  it('never moves during a dictation — recording, polishing, the result still showing', () => {
    for (const state of ['recording', 'stopping', 'processing', 'done', 'raw', 'clipboard', 'error']) {
      const f = createDisplayFollower()
      for (let i = 0; i < FOLLOW_CONFIRM_POLLS + 2; i++) expect(f.tick(idle(2, { state })), state).toBeNull()
    }
  })

  it('waits for the fold home to finish after a dictation', () => {
    const f = createDisplayFollower()
    for (let i = 0; i < FOLLOW_CONFIRM_POLLS + 2; i++) expect(f.tick(idle(2, { idleForMs: FOLLOW_AFTER_IDLE_MS - 1 }))).toBeNull()
    // …and then still has to see the cursor stay put, like any move.
    for (let i = 1; i < FOLLOW_CONFIRM_POLLS; i++) expect(f.tick(idle(2))).toBeNull()
    expect(f.tick(idle(2))).toBe(2)
  })

  it('leaves the typing reminder where it is showing', () => {
    const f = createDisplayFollower()
    for (let i = 0; i < FOLLOW_CONFIRM_POLLS + 2; i++) expect(f.tick(idle(2, { nudging: true }))).toBeNull()
  })

  it('nothing to do when the cursor is already on the notch\u2019s display', () => {
    const f = createDisplayFollower()
    for (let i = 0; i < FOLLOW_CONFIRM_POLLS + 2; i++) expect(f.tick(idle(1))).toBeNull()
  })
})

describe('what a display change does to the notch', () => {
  const onExternal = { x: -2560, y: -458, width: 2560 }

  it('the reported case: its display was unplugged — move it home', () => {
    expect(displayChangeAction({ windowBounds: onExternal, displays: [builtIn], state: 'idle' })).toBe('rehome')
  })

  it('unplugged mid-dictation — still move it, there is nowhere else to be', () => {
    expect(displayChangeAction({ windowBounds: onExternal, displays: [builtIn], state: 'recording' })).toBe('rehome')
  })

  it('idle, its display still there: go to the cursor\u2019s display all the same', () => {
    expect(displayChangeAction({ windowBounds: onExternal, displays: [builtIn, external], state: 'idle' })).toBe('rehome')
  })

  it('mid-dictation on a display that is still there: stay, and re-read the geometry', () => {
    expect(displayChangeAction({ windowBounds: onExternal, displays: [builtIn, external], state: 'processing' })).toBe('refit')
  })

  it('a resolution change leaves the window the old width: that display is gone as far as the notch is concerned', () => {
    const resized = { ...builtIn, bounds: { ...builtIn.bounds, width: 1800, height: 1169 } }
    expect(displayChangeAction({ windowBounds: { x: 0, y: 0, width: 1512 }, displays: [resized], state: 'recording' })).toBe('rehome')
  })
})

describe('placeTick', () => {
  const o = { top: 0, height: 760, displays: 'a' }
  const off = { ...o, at: { y: -28, height: 760 } }
  const home = { ...o, at: { y: 0, height: 760 } }
  it('a window in place stays', () => expect(placeTick(null, home).put).toBe(false))
  it('a window off the top goes back', () => expect(placeTick(null, off).put).toBe(true))
  it('if macOS keeps it off, one try', () => {
    const first = placeTick(null, off)
    expect(placeTick(first.watch, off).put).toBe(false)
  })
  it('a second drift on the same displays is put back too', () => {
    const first = placeTick(null, off)
    const back = placeTick(first.watch, home)
    expect(placeTick(back.watch, off).put).toBe(true)
  })
  // 2026-11-09: still put back past the cap (every drawing's capture moves it); only the log line is capped.
  it('capped in the log, so a window that keeps drifting cannot fill it, and still put back every time', () => {
    let w: PlaceWatch | null = null
    let puts = 0, logs = 0
    for (let i = 0; i < PLACE_TRIES_MAX + 10; i++) { const r = placeTick(w, off); if (r.put) puts++; if (r.log) logs++; w = placeTick(r.watch, home).watch }
    expect(logs).toBe(PLACE_TRIES_MAX)
    expect(puts).toBe(PLACE_TRIES_MAX + 10)
  })
  it('new displays start again', () => {
    const first = placeTick(null, off)
    expect(placeTick(first.watch, { ...off, displays: 'b' }).put).toBe(true)
  })
})

// 2026-11-15 (a friend's live try: the Agents drop-down from the green ring opened off to one side of the notch). Every
// drop-down is centred on the window, the housing on the display: a window moved sideways or resized must be put back too.
describe('placeTick: the window spans its display', () => {
  const o = { top: 0, height: 760, left: 0, width: 1512, displays: 'a' }
  it('in place: x, width, y and height all match', () => expect(placeTick(null, { ...o, at: { x: 0, y: 0, width: 1512, height: 760 } }).put).toBe(false))
  it('moved sideways: put back', () => expect(placeTick(null, { ...o, at: { x: 160, y: 0, width: 1512, height: 760 } }).put).toBe(true))
  it('narrower than its display: put back', () => expect(placeTick(null, { ...o, at: { x: 0, y: 0, width: 1192, height: 760 } }).put).toBe(true))
  it('on a display to the left (negative x): in place when it spans it', () => expect(placeTick(null, { ...o, left: -1920, width: 1920, at: { x: -1920, y: 0, width: 1920, height: 760 } }).put).toBe(false))
})
