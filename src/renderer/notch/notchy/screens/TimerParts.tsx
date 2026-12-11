// What the Timer and Focus cards share, ported from the owner's approved Timer v2 / Focus v2 design
// (docs/design/notchy/mockups/timer-v2/, 2026-11-13: "the interactions are super clean"):
//   - the SET card's drag ruler (timer-v2.js makeRuler): one capsule tick per minute at a 10-px pitch, a numeral every
//     five above, both fading and smearing toward the edges (depth of field), ticks left of the mark bright and right
//     of it dim, the small triangle under the centre tick bobbing 1 px as a minute clicks in. Drag it (pointer or
//     wheel), it snaps to the whole minute under the triangle (no fling: owner, 2026-11-13); a tap goes to the minute
//     under the finger; it rubber-bands past 1 and 240. A Pomodoro draws the 5-minute break after the mark as white ticks.
//   - the RUNNING pill's progress stroke (progHTML): a 6-thick stroke inset 9 from the pill's edge, from the right
//     shoulder down, round the bottom and up to the left shoulder — the tint for what is left, a quiet grey after it,
//     draining 1 s linear per tick.
//   - the pause / play / ✕ glyphs with the SF replace effect, the bell and the moon, the digits that count one cell at a
//     time (kept from the passed timer v3: the design sets the text; the roll is the app's), and the local countdown.
// The colours: the reference's amber for the timer; for focus Apple's Focus indigo (systemIndigo dark, #5E5CE6) with
// the moon white on a filled indigo disc — the owner's one change to the design (2026-11-13: "I don't like the focus
// color. I would do something more like Apple's purple Do Not Disturb, like the moon kind of thing"), FocusShared.tsx.
// Reduced motion (the design has no rule of its own): the ruler snaps instead of springing, no bob, no fling; the
// stroke still drains (a progress, not a flourish); the glyph swap fades. `still`: the final frame, no listeners.
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { IslandFrame } from '../Island'
import { pillIslandRadius, pillLift } from '../../../../shared/notch-pill'
import { roundRectPath } from '../../../../shared/capsule-path'
import { clockText } from '../../../../shared/notchy-view'
import { POMODORO_BREAK_MIN, RULER_MAX, RULER_MIN, rulerLanding } from '../../../../shared/notchy-timer'
import './timerparts.css'

const SF = 'system-ui, -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif'
const EASE = 'cubic-bezier(.3,.7,.3,1)'

/** The reference's warm amber (timer-v2.css --amber). */
export const TIMER_TINT = { hex: '#F0A35A', rgb: [240, 163, 90] as const }

/* ---------- formats ---------- */
const pad = (n: number): string => String(n).padStart(2, '0')
/** The set card's readout: "15:00", "1:05:00" (timer-v2.js fmtMin). */
export const minutesText = (m: number): string => clockText(Math.round(m) * 60)
/** "14:44" — the Mac's clock, as the painter's clockOf writes it. */
export const clockOf = (ms: number): string => { const t = new Date(ms); return `${t.getHours()}:${pad(t.getMinutes())}` }
/** A ruler numeral: "15", "1:05" (timer-v2.js labelFor). */
const labelFor = (m: number): string => (m < 60 ? String(m) : `${Math.floor(m / 60)}:${pad(m % 60)}`)
/** The still frames' clock (timer-v2.js STILL_NOW: 14:31, so 13:12 left ends 14:44); headless renders and e2e are deterministic. */
export const STILL_NOW = new Date(2026, 10, 13, 14, 31, 0).getTime()

/* ---------- the ruler ---------- */
const W = 350, H = 66, CX = W / 2
/** px per minute: 0…30 fill the card with 15 centred, as in the reference. */
const PITCH = 10
/** The reference: capsule ticks 3 × 28, numerals 11.5 pt above, the triangle 10 × 7 under the centre tick. */
const LBL_Y = 16, T_TOP = 24, T_H = 28, TW = 3
const clamp = (x: number): number => Math.max(RULER_MIN, Math.min(RULER_MAX, x))
const rubber = (x: number): number => (x < RULER_MIN ? RULER_MIN - (RULER_MIN - x) * 0.3 : x > RULER_MAX ? RULER_MAX + (x - RULER_MAX) * 0.3 : x)

export interface RulerProps {
  /** Whole minutes. A new value from outside (a new view) springs the ruler to it. */
  value: number
  rgb: readonly [number, number, number]
  /** Draw the Pomodoro's break after the mark. */
  pomodoro?: boolean
  still: boolean
  reduce: boolean
  /** A whole minute clicked in (dragging, settling, or sent to). */
  onChange: (minutes: number) => void
}

export function Ruler({ value, rgb, pomodoro = false, still, reduce, onChange }: RulerProps): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // Mutable gesture state, as the design's closure: never a render per pointer move.
  const st = useRef({ v: value, raw: value, vel: 0, dragging: false, moved: 0, px: 0, pt: 0, raf: 0, wheelT: 0, tickAt: -1e9, lastInt: Math.round(value), target: null as number | null })
  const props = useRef({ rgb, pomodoro, reduce, onChange })
  props.current = { rgb, pomodoro, reduce, onChange }

  const draw = (now = performance.now()): void => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1
    if (canvas.width !== W * dpr) { canvas.width = W * dpr; canvas.height = H * dpr }
    const s = st.current
    const [tr, tg, tb] = props.current.rgb
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)
    const vr = Math.round(clamp(s.v))
    const pomo = props.current.pomodoro
    ctx.font = `500 11.5px ${SF}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'
    const m0 = Math.max(0, Math.floor(s.v - 19)), m1 = Math.min(RULER_MAX, Math.ceil(s.v + 19))
    for (let m = m0; m <= m1; m++) {
      const x = CX + (m - s.v) * PITCH
      const d = Math.abs(x - CX) / CX
      const edge = d < 0.6 ? 1 : Math.max(0, 1 - ((d - 0.6) / 0.4) * 0.92)
      const side = m <= s.v + 0.001 ? 1 : 0.4
      const a = edge * edge * side
      if (a <= 0.01) continue
      const isBreak = pomo && m > vr && m <= vr + POMODORO_BREAK_MIN
      ctx.globalAlpha = a
      ctx.filter = d > 0.68 ? `blur(${(((d - 0.68) / 0.32) * 2.4).toFixed(2)}px)` : 'none'
      ctx.fillStyle = isBreak ? 'rgba(255,255,255,.9)' : `rgb(${tr},${tg},${tb})`
      ctx.beginPath(); ctx.roundRect(x - TW / 2, T_TOP, TW, T_H, TW / 2); ctx.fill()
      if (m % 5 === 0 && !isBreak) ctx.fillText(labelFor(m), x, LBL_Y)
      if (isBreak && m === vr + 3) { ctx.font = `500 10px ${SF}`; ctx.fillText('break', x, LBL_Y); ctx.font = `500 11.5px ${SF}` }
    }
    ctx.filter = 'none'
    // The mark: a small triangle under the centre tick; it bobs 1 px when a minute clicks in.
    const bob = props.current.reduce ? 0 : Math.max(0, 1 - (now - s.tickAt) / 90)
    ctx.globalAlpha = 1; ctx.fillStyle = `rgb(${tr},${tg},${tb})`
    ctx.beginPath(); ctx.moveTo(CX, 57.5 + bob); ctx.lineTo(CX + 5, 64.5 + bob); ctx.lineTo(CX - 5, 64.5 + bob); ctx.closePath(); ctx.fill()
    if (bob > 0) requestAnimationFrame(() => draw())
  }
  const tickCheck = (): void => {
    const s = st.current
    const i = Math.round(clamp(s.v))
    if (i !== s.lastInt) { s.lastInt = i; s.tickAt = performance.now(); props.current.onChange(i) }
  }
  const stopAnim = (): void => { const s = st.current; if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0 } s.target = null }
  /** Settle onto a whole minute with the spring, carrying the finger's velocity in (reduced motion: at once). */
  const animateTo = (target: number, v0 = 0, response = 0.45): void => {
    stopAnim()
    const s = st.current
    target = clamp(Math.round(target))
    if (props.current.reduce) { s.v = target; s.raw = target; tickCheck(); draw(); return }
    s.target = target
    const w0 = (2 * Math.PI) / response, z = 0.75, k = w0 * w0, c = 2 * z * w0
    let vv = v0 * 1000, last = performance.now()
    const step = (now: number): void => {
      const dt = Math.min(0.032, (now - last) / 1000); last = now
      const acc = -k * (s.v - target) - c * vv
      vv += acc * dt; s.v += vv * dt
      tickCheck(); draw(now)
      if (Math.abs(s.v - target) < 0.0015 && Math.abs(vv) < 0.01) { s.v = target; s.raw = target; tickCheck(); draw(now); s.raf = 0; s.target = null; return }
      s.raf = requestAnimationFrame(step)
    }
    s.raf = requestAnimationFrame(step)
  }

  // A value from outside (a new view from main) while nothing is in hand: spring to it (the design's ruler.set).
  useLayoutEffect(() => {
    const s = st.current
    if (s.dragging || Math.round(clamp(s.v)) === value || s.target === value) { draw(); return }
    if (still) { s.v = value; s.raw = value; s.lastInt = value; draw(); return }
    animateTo(value, 0, 0.5)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, still])
  useLayoutEffect(() => { draw() }, [pomodoro, rgb[0], rgb[1], rgb[2]]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = canvasRef.current
    if (!el || still) return
    const canvas: HTMLCanvasElement = el
    const s = st.current
    const down = (e: PointerEvent): void => {
      e.stopPropagation()
      if (e.button !== 0) return
      // A scroll's settle still pending would spring the ruler under the finger 110 ms into the drag.
      window.clearTimeout(s.wheelT); s.wheelT = 0
      try { canvas.setPointerCapture(e.pointerId) } catch { /* a pointer the page no longer tracks: the drag still runs */ }
      stopAnim()
      s.dragging = true; s.moved = 0; s.px = e.clientX; s.pt = performance.now(); s.vel = 0; s.raw = s.v
      canvas.setAttribute('data-notchy-dragging', '')
    }
    const move = (e: PointerEvent): void => {
      if (!s.dragging) return
      // 2026-11-14 (owner: "when I use my cursor to try and change the time, sometimes it doesn't work"): the notch window
      // goes click-through when the pointer leaves its hit area, and a pointer-up made then never reaches the page. The
      // ruler stayed "in hand": the next plain hover dragged it, a value from outside was ignored, and the whole strip
      // under the notch kept the mouse. A move with no button down means the hand was lifted: land it now.
      if (e.buttons === 0) { lost(); return }
      const dx = e.clientX - s.px, t = performance.now(), dt = Math.max(1, t - s.pt)
      s.px = e.clientX; s.pt = t; s.moved += Math.abs(dx)
      s.raw -= dx / PITCH; s.v = rubber(s.raw)
      s.vel = 0.7 * s.vel + 0.3 * (-(dx / PITCH) / dt)
      tickCheck(); draw(t)
    }
    const up = (e: PointerEvent): void => {
      if (!s.dragging) return
      s.dragging = false
      canvas.removeAttribute('data-notchy-dragging')
      if (s.moved < 3) {
        // A tap: go to the minute under the finger.
        const r = canvas.getBoundingClientRect()
        const x = (e.clientX - r.left) * (W / r.width)
        animateTo(s.v + (x - CX) / PITCH, 0, 0.5); return
      }
      // Let go: it lands on the minute under the triangle — no fling (owner's live try, 2026-11-13: it slid 2–3 minutes
      // past where he let go). The spring only settles the last fraction of a minute, from rest.
      animateTo(rulerLanding(s.v), 0)
    }
    // The notch window gives the mouse back to the desk when the pointer leaves the island (NotchIndicator's hit
    // test): a capture lost mid-drag lands where it is rather than sticking to the pointer.
    function lost(): void { if (s.dragging) { s.dragging = false; canvas.removeAttribute('data-notchy-dragging'); animateTo(rulerLanding(s.v), 0) } }
    const wheel = (e: WheelEvent): void => {
      e.preventDefault(); e.stopPropagation(); stopAnim()
      const d = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      if (!s.wheelT) s.raw = s.v
      s.raw += (d / PITCH) * 0.6; s.raw = Math.max(RULER_MIN - 3, Math.min(RULER_MAX + 3, s.raw)); s.v = rubber(s.raw)
      tickCheck(); draw()
      window.clearTimeout(s.wheelT); s.wheelT = window.setTimeout(() => { s.wheelT = 0; animateTo(s.v, 0) }, 110)
    }
    // A click on the ruler is a drag or a tap on it, never a click on the island behind.
    const click = (e: MouseEvent): void => e.stopPropagation()
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('lostpointercapture', lost)
    canvas.addEventListener('wheel', wheel, { passive: false })
    canvas.addEventListener('click', click)
    return () => {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('lostpointercapture', lost)
      canvas.removeEventListener('wheel', wheel)
      canvas.removeEventListener('click', click)
      stopAnim(); window.clearTimeout(s.wheelT)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still])

  return <canvas ref={canvasRef} className="ruler" data-notchy-ruler role="slider" aria-label="Minutes" aria-valuemin={RULER_MIN} aria-valuemax={RULER_MAX} aria-valuenow={value} width={W} height={H} style={{ width: W, height: H }} />
}

/* ---------- the progress stroke along the pill's outline ---------- */
/**
 * The design (progHTML): a 6-thick stroke inset 9 from the pill's edge. Its top centre is the notch, so the path starts
 * at the right shoulder, runs down, round the bottom and up to the left shoulder; the tint from the start for what is
 * left, grey after it (`pathLength` 1: the dash is the fraction). `brk`: a Pomodoro break's white stroke.
 */
export function ProgressStroke({ h: full, frac, brk, still }: { h: number; frac: number; brk?: boolean; still: boolean }): JSX.Element {
  const frame = useContext(IslandFrame)
  // The pill (owner, 2026-11-15, the expanded focus card on his external display: "only a short violet line on the right
  // edge"): the card is lifted by the notch's band (Island.tsx pillLift), so the notch's open-topped U ran above the card
  // and only its sides' ends showed. There the stroke is the visible card's whole outline from the top centre, clockwise.
  const lift = frame.pill ? pillLift(full, frame.notch?.height ?? 32) : 0
  const h = full - lift
  const i = 9, r = 40 - i
  const d = frame.pill ? roundRectPath(350, h, pillIslandRadius(h, 40), i) : `M${350 - i} -8 V${h - 40} A${r} ${r} 0 0 1 ${350 - 40} ${h - i} H40 A${r} ${r} 0 0 1 ${i} ${h - 40} V-8`
  // The first paint lands at its value; only the ticks after it drain (the design's paint(true)).
  const [settled, setSettled] = useState(false)
  useEffect(() => { const t = window.setTimeout(() => setSettled(true), 50); return () => window.clearTimeout(t) }, [])
  const f = Math.max(0, Math.min(1, frac))
  return (
    <svg className="prog" viewBox={`0 0 350 ${h}`} width={350} height={h} aria-hidden>
      <path className="track" d={d} />
      <path className={`left${brk ? ' break' : ''}`} d={d} pathLength={1} style={{ strokeDasharray: `${f.toFixed(4)} 2`, transition: settled && !still ? 'stroke-dasharray 1s linear' : 'none' }} />
    </svg>
  )
}

/* ---------- glyphs (timer-v2.js) ---------- */
/** pause.fill: two bars 5 × 18 with a 5 gap (the reference's 12 × 40 in a 150 disc, at our 56). */
export const PauseGlyph = ({ cls = '' }: { cls?: string }): JSX.Element => <svg className={`pg pause ${cls}`} viewBox="0 0 15 18" width="15" height="18"><rect x="0" y="0" width="5" height="18" rx="1.6" fill="#fff" /><rect x="10" y="0" width="5" height="18" rx="1.6" fill="#fff" /></svg>
export const PlayGlyph = ({ cls = '' }: { cls?: string }): JSX.Element => <svg className={`pg play ${cls}`} viewBox="0 0 16 18" width="16" height="18"><path d="M1.8 1.4 C1.8 .6 2.6 .1 3.3 .5 L14.8 8.2 C15.5 8.6 15.5 9.4 14.8 9.8 L3.3 17.5 C2.6 17.9 1.8 17.4 1.8 16.6 Z" fill="#fff" /></svg>
/** The ✕: 2.8 thick, in the system red. */
export const XGlyph = (): JSX.Element => <svg viewBox="0 0 14 14" width="15" height="15"><path d="M1.5 1.5 L12.5 12.5 M12.5 1.5 L1.5 12.5" stroke="#FF453A" strokeWidth="2.8" strokeLinecap="round" /></svg>
/** The bell beside the end time (bell.fill, white .55). */
export const Bell = ({ size = 13 }: { size?: number }): JSX.Element => <svg viewBox="0 0 16 16" width={size} height={size}><path fill="rgba(255,255,255,.55)" d="M8 1.1c-.55 0-1 .45-1 1v.5C4.9 3.1 3.6 4.9 3.6 7v2.9l-1.2 1.9c-.2.35.05.8.45.8h10.3c.4 0 .65-.45.45-.8l-1.2-1.9V7c0-2.1-1.3-3.9-3.4-4.4v-.5c0-.55-.45-1-1-1z" /><path fill="rgba(255,255,255,.55)" d="M6.2 13.4a1.85 1.85 0 0 0 3.6 0z" /></svg>

/** SF Symbol replace effect: on a change the old glyph shrinks and blurs out while the new one grows in (200 ms). */
export function PausePlay({ paused, still }: { paused: boolean; still: boolean }): JSX.Element {
  const last = useRef(paused)
  const [swap, setSwap] = useState<{ prev: boolean; n: number } | null>(null)
  useLayoutEffect(() => {
    if (last.current === paused) return
    const prev = last.current
    last.current = paused
    if (still) return
    setSwap((s) => ({ prev, n: (s?.n ?? 0) + 1 }))
    const t = window.setTimeout(() => setSwap(null), 260)
    return () => window.clearTimeout(t)
  }, [paused, still])
  const inCls = swap ? 'in' : ''
  return (
    <>
      {swap && (swap.prev ? <PlayGlyph key={`out${swap.n}`} cls="out" /> : <PauseGlyph key={`out${swap.n}`} cls="out" />)}
      {paused ? <PlayGlyph key="play" cls={inCls} /> : <PauseGlyph key="pause" cls={inCls} />}
    </>
  )
}

/* ---------- numeric content transition: only the digit that changes moves (down and out, the new one in from above) ---------- */
function Digit({ ch, still, reduce }: { ch: string; still: boolean; reduce: boolean }): JSX.Element {
  const ref = useRef<HTMLSpanElement>(null)
  const last = useRef(ch)
  useLayoutEffect(() => {
    const was = last.current
    last.current = ch
    const cell = ref.current
    if (was === ch || still || !cell) return
    const cur = cell.firstElementChild as HTMLElement | null
    const out = document.createElement('span')
    out.className = 'out'
    out.textContent = was
    cell.appendChild(out)
    const a = out.animate(
      reduce ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'translateY(0)', opacity: 1, filter: 'blur(0)' }, { transform: 'translateY(40%)', opacity: 0, filter: 'blur(2px)' }],
      { duration: 300, easing: EASE, fill: 'forwards' },
    )
    a.onfinish = () => out.remove()
    const t = window.setTimeout(() => out.remove(), 400)
    cur?.animate(
      reduce ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: 'translateY(-40%)', opacity: 0, filter: 'blur(2px)' }, { transform: 'translateY(0)', opacity: 1, filter: 'blur(0)' }],
      { duration: 300, easing: EASE },
    )
    return () => { window.clearTimeout(t); out.remove() }
  }, [ch, still, reduce])
  return <span ref={ref} className={ch === ':' ? 'd colon' : 'd'}><span className="cur">{ch}</span></span>
}

/** Digits that count: each character in its own cell so only the one that changes moves. */
export function Num({ cls, text, still, reduce }: { cls: string; text: string; still: boolean; reduce: boolean }): JSX.Element {
  const chars = text.split('')
  // A different length (10:00 → 9:59) is a new set of cells, as the mockup rebuilds it.
  return <span className={`num ${cls}`}>{chars.map((ch, i) => <Digit key={`${chars.length}:${i}`} ch={ch} still={still} reduce={reduce} />)}</span>
}

/**
 * The local countdown: `base` seconds, down one a second while `run` (never when still, paused, or unmounted), floored
 * at 0. A new `data` object from main replaces it.
 */
export function useCountdown(data: object, base: number, run: boolean): number {
  const [remaining, setRemaining] = useState(base)
  const [seen, setSeen] = useState(data)
  if (seen !== data) { setSeen(data); setRemaining(base) }
  useEffect(() => {
    if (!run) return
    const id = window.setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000)
    return () => window.clearInterval(id)
  }, [run, data])
  return remaining
}

/**
 * When a running count ends ("14:44"): fixed while it runs (the count and the clock move together), kept while paused
 * (the design re-fixes it on resume). Still frames count from STILL_NOW.
 */
export function useEndClock(remaining: number, paused: boolean, still: boolean): string {
  const end = useRef(0)
  if (!paused || !end.current) end.current = (still ? STILL_NOW : Date.now()) + remaining * 1000
  return clockOf(end.current)
}

/* ---------- the running pill's body (buildRun) ---------- */
export interface RunPillProps {
  remaining: number
  total: number
  /** "Timer", "Focus", "Break". */
  label: string
  /** The bell, or the focus moon, before the end time. */
  glyph: JSX.Element
  paused: boolean
  /** A Pomodoro break: white stroke, the label white. */
  brk?: boolean
  still: boolean
  reduce: boolean
  pauseAction: string
  closeAction: string
  closeLabel: string
  onPause: () => void
  onClose: () => void
}
export const RUN_H = 150

export function RunPill(p: RunPillProps): JSX.Element {
  // No end time (owner, 2026-11-14, on Droppy's timer: "we don't actually need to say at what time we finish… you just need
  // to say it finishes in 10 minutes"): the glyph stays, the count is the time left.
  return (
    <>
      <button className="btn pause" data-notchy-action={p.pauseAction} aria-label={p.paused ? 'Resume' : 'Pause'} onClick={(e) => { e.stopPropagation(); p.onPause() }}>
        <PausePlay paused={p.paused} still={p.still} />
      </button>
      <div className="mid">
        <div className="end">{p.glyph}</div>
        {/* A countdown never rolls its digits (owner, 2026-11-15: "bounce every time the seconds change"). */}
        <div className="big" style={{ fontVariantNumeric: 'tabular-nums' }}><Num cls="" text={clockText(p.remaining)} still reduce={p.reduce} /></div>
        <div className={`lbl${p.brk ? ' break' : ''}`}>{p.label}</div>
      </div>
      <button className="btn close" data-notchy-action={p.closeAction} aria-label={p.closeLabel} onClick={(e) => { e.stopPropagation(); p.onClose() }}><XGlyph /></button>
      <ProgressStroke h={RUN_H} frac={p.total > 0 ? p.remaining / p.total : 0} brk={p.brk} still={p.still} />
    </>
  )
}
