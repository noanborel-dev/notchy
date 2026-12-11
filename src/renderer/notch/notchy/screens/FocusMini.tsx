// The running focus, small (owner, 2026-11-13, with his 24:59 screenshot: "after 2 or 3 seconds it goes to the side, and
// it should just show you a pause and a stop button on the left. Then the time left… essentially it should be the size of
// the actual MacBook's notch"). 2026-11-14 (owner, drawing over Droppy's timer, then picking look C, "today, trimmed"): the
// buttons and the count move UP into the wings beside the camera, so the notch stays barely taller than the hardware one,
// and there is no end time ("we don't actually need to say at what time we finish"). Pause + stop in the left wing, the
// time left in purple in the right wing, and the purple line round the island's sides and bottom, draining as the focus
// runs. Mock-up: .claude/notch-looks/droppy-2026-11-13/set2-C.png. Only draws; main owns the clock and Do Not Disturb.
import { useContext, useEffect, useState } from 'react'
import { Island, IslandFrame } from '../Island'
import { clockText } from '../../../../shared/notchy-view'
import { FOCUS } from './FocusShared'
import { capsulePath } from '../../../../shared/capsule-path'
import { Num, PausePlay, XGlyph } from './TimerParts'
import type { NotchyAction } from '../types'

/** Each wing beside the hardware notch: the two buttons on the left, the count on the right (and the line's sides). */
export const MINI_WING = 78
/** Under the hardware notch: only the purple line's bottom, with a hair of black above it. */
export const MINI_STRIP = 10
/** The count's purple: lighter than the line's (#5E5CE6 on black is hard to read at 17 px; the mock-up's #8F8DFF). */
const COUNT = '#8F8DFF'
const R = 16
/** The pill's focus/timer width: pause, end and the count together, no camera band (owner, 2026-11-15: "make it way
 * less wide when you're on a timer or focus… it could literally be half the size"; it was 2 wings + the band, ~330). */
export const PILL_RUN_W = 172
/** The count's fixed box: tabular figures in a box that never changes width, so nothing moves but the digits (owner,
 * 2026-11-15: "the focus and the normal timer bounce every time the seconds change; super distracting"). */
export const COUNT_W = 60

/** The mini island's box round a notch (pure: e2e and the test read it). */
export function focusMiniBox(notch: { width: number; height: number }): { w: number; h: number; r: number } {
  return { w: Math.round(notch.width + 2 * MINI_WING), h: Math.round(notch.height + MINI_STRIP), r: R }
}

export function FocusMini(p: { remaining: number; total: number; paused: boolean; brk: boolean; still: boolean; reduce: boolean; act: (a: NotchyAction) => void }): JSX.Element {
  const frame = useContext(IslandFrame)
  const notch = frame.notch ?? { width: 185, height: 32 }
  // The floating pill (displays without a notch, shared/notch-pill.ts): there is no camera to sit beside, so the timer
  // is the pill itself, widened into the wings, one row tall (a taller box would be lifted by the pill's band rule and
  // clip the row), with the purple line draining round the whole capsule.
  const pill = !!frame.pill
  const box = pill ? { w: PILL_RUN_W, h: Math.round(notch.height), r: Math.round(notch.height / 2) } : focusMiniBox(notch)
  const frac = p.total > 0 ? Math.max(0, Math.min(1, p.remaining / p.total)) : 0
  const [settled, setSettled] = useState(false)
  useEffect(() => { const t = window.setTimeout(() => setSettled(true), 50); return () => window.clearTimeout(t) }, [])
  const { w, h } = box
  const i = 1.5, r = R - i
  // The pill: the whole capsule from its top centre, clockwise. The notch: down the right side from above the screen's edge, round the bottom, up the left: the line drains from its end.
  const d = pill ? capsulePath(w, h, i) : `M${w - i} -4 V${h - R} A${r} ${r} 0 0 1 ${w - R} ${h - i} H${R} A${r} ${r} 0 0 1 ${i} ${h - R} V-4`
  const colour = p.brk ? 'rgba(255,255,255,.9)' : FOCUS
  const btn: React.CSSProperties = { all: 'unset', width: 22, height: 22, borderRadius: 11, display: 'grid', placeItems: 'center', cursor: 'default', background: 'rgba(255,255,255,.12)' }
  // The wings' middle: beside the camera, in the hardware notch's own height.
  const mid = Math.round(notch.height / 2)
  return (
    <Island testId="focus.focus" box={box} still={p.still} reduce={p.reduce} onClick={() => p.act('expand')}>
      <div data-notchy-focus-mini style={{ position: 'absolute', inset: 0, fontFamily: '"Geist",-apple-system,system-ui,sans-serif' }}>
        <div style={{ position: 'absolute', left: 12, top: mid - 11, display: 'flex', gap: 6 }}>
          <button type="button" style={btn} data-notchy-action="focus-pause" aria-label={p.paused ? 'Resume focus' : 'Pause focus'} onClick={(e) => { e.stopPropagation(); p.act('focus-pause') }}>
            <span style={{ display: 'block', transform: 'scale(.55)' }}><PausePlay paused={p.paused} still={p.still} /></span>
          </button>
          <button type="button" style={btn} data-notchy-action="focus-end" aria-label="End focus" onClick={(e) => { e.stopPropagation(); p.act('focus-end') }}>
            <span style={{ display: 'block', transform: 'scale(.7)' }}><XGlyph /></span>
          </button>
        </div>
        <div data-notchy-focus-count style={{ position: 'absolute', right: 13, top: mid - 12, height: 24, width: COUNT_W, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', whiteSpace: 'nowrap', color: p.brk ? '#fff' : COUNT, fontSize: 17, fontWeight: 700, fontVariantNumeric: 'tabular-nums', letterSpacing: '-.01em', pointerEvents: 'none' }}>
          <Num cls="" text={clockText(p.remaining)} still reduce={p.reduce} />
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', overflow: 'visible' }}>
          <path d={d} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth={3} />
          <path data-notchy-focus-line d={d} fill="none" stroke={colour} strokeWidth={3} strokeLinecap="round" pathLength={1}
            style={{ strokeDasharray: `${frac.toFixed(4)} 2`, transition: settled && !p.still ? 'stroke-dasharray 1s linear' : 'none' }} />
        </svg>
      </div>
    </Island>
  )
}
