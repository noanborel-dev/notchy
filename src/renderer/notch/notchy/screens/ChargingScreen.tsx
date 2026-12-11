// Charging (spec §2 #3): the Apple Watch / MagSafe charging sequence redrawn in the notch — the ring drops out of the
// notch, pops, hollows, the arc sweeps to the level and lands in a glow, the ring unwinds, then the island pulls up
// into Apple's island charging pill ("Charging  75% [battery]"). Ported from docs/design/notchy/mockups/charging.html
// (v4, passed 2026-11-11): the same timeline, frame for frame — the mockup's render(t) runs here on a frame loop that
// stops the moment the last piece settles (no timer at idle), and Island draws the shape with the mockup's own springs.
// The hold and the fold home are the shell's (NotchyStage `leaving`), as for every pop-up.
import { useLayoutEffect, useRef, useState } from 'react'
import { Island, type Box } from '../Island'
import type { ScreenProps } from '../types'
import { springLinear } from '../../../../shared/notchy-view'
import './charging.css'

const NOTCH_W = 185
const NOTCH_H = 32
const PILL_W = 376
const DROP_H = 136
/** The drop at full height: r = 10 + 42 (the mockup's radius rides the height). */
const DROP_BOX: Box = { w: NOTCH_W, h: DROP_H, r: 52 }
const PILL_BOX: Box = { w: PILL_W, h: NOTCH_H, r: 16 }
const C = 2 * Math.PI * 36

// ---- the mockup's curves ----
function spring(t: number, response: number, damping: number): number {
  if (t <= 0) return 0
  const z = damping
  const wn = (2 * Math.PI) / response
  if (z >= 1) return 1 - Math.exp(-wn * t) * (1 + wn * t) // critically damped
  const wd = wn * Math.sqrt(1 - z * z)
  return 1 - Math.exp(-z * wn * t) * (Math.cos(wd * t) + ((z * wn) / wd) * Math.sin(wd * t))
}
const clamp = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)
const smooth = (x: number): number => { x = clamp(x); return x * x * (3 - 2 * x) }
const easeOutExpo = (x: number): number => { x = clamp(x); return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x) } // ≈ cubic-bezier(.16,1,.3,1)
const easeIn = (x: number): number => { x = clamp(x); return x * x * x }
function kf(t: number, pts: [number, number][]): number {
  if (t <= pts[0][0]) return pts[0][1]
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) { const a = pts[i - 1], b = pts[i]; return a[1] + (b[1] - a[1]) * smooth((t - a[0]) / (b[0] - a[0])) }
  }
  return pts[pts.length - 1][1]
}
/** A curve over Island's 1 s spring as a CSS linear() easing, sampled like springLinear (90 steps). */
function linearOf(f: (t: number) => number): string {
  const n = 90
  const pts: string[] = []
  for (let i = 0; i <= n; i++) pts.push(f(i / n).toFixed(4))
  pts[n] = '1'
  return `linear(${pts.join(',')})`
}

// ---- the timeline: the drop (Watch sequence), then the pill ----
const T_MORPH = 1.92 // the drop pulls up into the pill, after the unwind
const T_HOLLOW = 0.78
/** The pop waits for room: the first time the island is ≥ 124 px tall (≈ 0.18 s on the 0.42 / 0.72 spring). */
const T_POP = ((): number => { for (let tt = 0; tt < 0.6; tt += 0.005) if (NOTCH_H + (DROP_H - NOTCH_H) * spring(tt, 0.42, 0.72) >= 124) return tt; return 0.18 })()
/** Pill-phase origin: the width starts 60 ms after the height pulls up. */
const pillOrigin = (drop: boolean): number => (drop ? T_MORPH + 0.06 : 0)
/** When the last piece of content has settled (the bloom's end after a drop, the battery's fade-in without): the loop stops. */
const settleT = (drop: boolean): number => pillOrigin(drop) + (drop ? 1.1 : 0.3)
/** The mockup's `?still` frame per state. */
const STILL_T: Record<ScreenProps<'charging'>['view']['state'], number> = { plug: 1.3, ring: 1.3, compact: 1.0, low: 1.0, full: 3.3 }
const LEAD: Record<ScreenProps<'charging'>['view']['state'], string> = { plug: 'Charging', ring: 'Charging', compact: 'Charging', low: 'Low Battery', full: 'Charged' }

// The shape's springs, as the mockup drives them. The drop: height (and radius with it) on 0.42 / 0.72. The morph:
// height on 0.38 / 0.85, the width on 0.5 / 0.75 starting 60 ms later. No drop: the width on 0.5 / 0.75, the radius
// 10 → 16 over 300 ms (smooth).
const EASE_DROP = springLinear(0.42, 0.72, 1.0, 90)
const EASE_MORPH_H = springLinear(0.38, 0.85, 1.0, 90)
const EASE_MORPH_W = linearOf((t) => spring(t - 0.06, 0.5, 0.75))
const EASE_PILL_W = springLinear(0.5, 0.75, 1.0, 90)
const EASE_PILL_R = linearOf((t) => smooth(t / 0.3))

type Phase = 'drop' | 'pill'

export function ChargingScreen({ view, still, reduce }: ScreenProps<'charging'>): JSX.Element {
  const { state } = view
  const drop = !!view.data.drop
  const low = state === 'low'
  const levelRef = useRef(clamp(view.data.level / 100))
  levelRef.current = clamp(view.data.level / 100)
  const [phase, setPhase] = useState<Phase>(() => (drop && !reduce && (!still || STILL_T[state] < T_MORPH) ? 'drop' : 'pill'))

  const dropEl = useRef<HTMLDivElement>(null)
  const pillEl = useRef<HTMLDivElement>(null)
  const discg = useRef<SVGGElement>(null)
  const hole = useRef<SVGCircleElement>(null)
  const track = useRef<SVGCircleElement>(null)
  const arc = useRef<SVGCircleElement>(null)
  const glow = useRef<SVGCircleElement>(null)
  const halo = useRef<SVGCircleElement>(null)
  const boltg = useRef<SVGGElement>(null)
  const battwrap = useRef<HTMLDivElement>(null)
  const bloom = useRef<HTMLDivElement>(null)
  const level = useRef<SVGRectElement>(null)
  const edge = useRef<SVGRectElement>(null)
  const lead = useRef<HTMLDivElement>(null)
  const pct = useRef<HTMLDivElement>(null)
  const lastT = useRef(0)

  // The mockup's render(t), minus the shape (Island's) — every number as written there.
  const render = (t: number, withDrop: boolean): void => {
    lastT.current = t
    const LEVEL = levelRef.current
    const P = pillOrigin(withDrop)
    const d = dropEl.current
    if (withDrop && d && discg.current && hole.current && track.current && arc.current && glow.current && halo.current && boltg.current) {
      const pop = spring(t - T_POP, 0.42, 0.72) // the Watch's pop with slight overshoot
      const popS = 0.6 + 0.4 * pop, popA = clamp((t - T_POP) / 0.10)
      const hollow = smooth((t - T_HOLLOW) / 0.25) // the disc hollows from the centre out
      const unwind = easeIn((t - 1.55) / 0.40) // 1.55–1.95: the ring unwinds from its tail
      const fadeW = 1 - clamp((t - 1.55) / 0.40) // track and disc go over the same window
      // the exit: whatever is still drawn scales, blurs and fades in 120 ms as the island pulls up
      const ex = clamp((t - T_MORPH) / 0.12)
      d.style.opacity = (1 - ex).toFixed(3)
      d.style.transform = `scale(${(1 - 0.15 * ex).toFixed(4)})`
      d.style.filter = `blur(${(6 * ex).toFixed(2)}px)`
      discg.current.setAttribute('transform', `scale(${popS.toFixed(4)})`)
      discg.current.style.opacity = (popA * fadeW).toFixed(3)
      hole.current.setAttribute('r', (33 * hollow).toFixed(2))
      track.current.style.opacity = (0.28 * hollow * fadeW).toFixed(3)
      const drawn = easeOutExpo((t - T_HOLLOW) / 0.36) * LEVEL // clockwise from 12 o'clock, 360 ms
      const startF = unwind * LEVEL
      const arcA = hollow > 0 ? 1 - clamp((unwind - 0.7) / 0.3) : 0 // fades only over the last 30 % of the unwind
      // MagSafe's glow: the arc lands in a soft halo, then settles to a crisp line
      const glowA = hollow > 0 ? (0.14 + 0.31 * (1 - smooth((t - 1.03) / 0.40))) * fadeW : 0 // lands at 0.45, settles to a 0.14 halo (owner: "hard to see")
      const startFrac = Math.min(startF, drawn), endFrac = drawn
      const len = Math.max(0, endFrac - startFrac) * C
      const dash = `${len.toFixed(3)} ${(C + 2).toFixed(3)}`, rot = `rotate(${(-90 + startFrac * 360).toFixed(3)})`
      arc.current.setAttribute('stroke-dasharray', dash); arc.current.setAttribute('transform', rot); arc.current.style.opacity = arcA.toFixed(3)
      glow.current.setAttribute('stroke-dasharray', dash); glow.current.setAttribute('transform', rot); glow.current.style.opacity = glowA.toFixed(3)
      const ang = ((-90 + endFrac * 360) * Math.PI) / 180
      halo.current.setAttribute('cx', (36 * Math.cos(ang)).toFixed(2))
      halo.current.setAttribute('cy', (36 * Math.sin(ang)).toFixed(2))
      halo.current.style.opacity = (0.25 * kf(t, [[0.78, 0], [0.86, 1], [1.08, 1], [1.23, 0]])).toFixed(3)
      boltg.current.setAttribute('transform', `scale(${popS.toFixed(4)})`)
      boltg.current.style.opacity = (popA * (1 - clamp((t - 1.50) / 0.12))).toFixed(3)
    } else if (d) {
      d.style.opacity = '0'
    }

    // ---------- the pill ----------
    const u = t - P // pill-phase time
    let battA: number, battBlur: number, battS: number, textA: number, textBlur: number, fill: number, edgeA: number, bloomA: number
    if (withDrop) {
      battA = smooth((u - 0.19) / 0.25); battBlur = 6 * (1 - battA); battS = 0.9 + 0.1 * battA // battery first
      bloomA = kf(u, [[0.19, 0], [0.34, 1], [1.04, 0]])
      const fp = easeOutExpo((u - 0.29) / 0.36) // the MagSafe sweep, echoed in the glyph
      fill = fp * LEVEL
      edgeA = fp > 0 ? 0.7 * (1 - clamp((u - 0.65) / 0.20)) : 0
      textA = smooth((u - 0.34) / 0.24); textBlur = 8 * (1 - textA)
    } else {
      battA = smooth((u - 0.04) / 0.20); battBlur = 6 * (1 - battA); battS = 1
      bloomA = 0; fill = LEVEL; edgeA = 0
      textA = battA; textBlur = 8 * (1 - textA)
    }
    if (battwrap.current) {
      battwrap.current.style.opacity = battA.toFixed(3)
      battwrap.current.style.filter = `blur(${battBlur.toFixed(2)}px)`
      battwrap.current.style.transform = `scale(${battS.toFixed(4)})`
    }
    if (bloom.current) bloom.current.style.opacity = bloomA.toFixed(3)
    level.current?.setAttribute('width', (29 * fill).toFixed(2))
    if (edge.current) { edge.current.setAttribute('x', (29 * fill - 1.5).toFixed(2)); edge.current.setAttribute('opacity', edgeA.toFixed(3)) }
    for (const el of [lead.current, pct.current]) {
      if (!el) continue
      el.style.opacity = textA.toFixed(3); el.style.filter = `blur(${textBlur.toFixed(2)}px)`
    }
  }

  // A new level from main repaints the frame we are on (the pill's % and fill); the sequence itself is not replayed.
  useLayoutEffect(() => { render(lastT.current, drop) /* eslint-disable-line react-hooks/exhaustive-deps */ }, [view.data.level])

  // Each state plays its own sequence from t = 0 (the mockup's ?state=…): still = its final frame, reduce = the pill at
  // once with a 200 ms crossfade, else the frame loop until everything has settled.
  useLayoutEffect(() => {
    const p = pillEl.current
    if (p) for (const a of p.getAnimations()) a.cancel()
    if (still) { setPhase(drop && STILL_T[state] < T_MORPH ? 'drop' : 'pill'); render(STILL_T[state], drop); return }
    if (reduce) {
      // no drop, no stretch: the island is 376 wide at once; only the content crossfades (200 ms)
      setPhase('pill')
      render(drop ? 3.3 : 1.0, drop)
      if (dropEl.current) dropEl.current.style.opacity = '0'
      p?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out', fill: 'backwards' })
      return
    }
    setPhase(drop ? 'drop' : 'pill')
    render(0, drop)
    const end = settleT(drop)
    let morphed = !drop
    let start: number | null = null
    let raf = requestAnimationFrame(function frame(now) {
      if (start === null) start = now
      const t = Math.min((now - start) / 1000, end)
      render(t, drop)
      if (!morphed && t >= T_MORPH) { morphed = true; setPhase('pill') }
      if (t < end) raf = requestAnimationFrame(frame)
    })
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, drop, still, reduce])

  const box = phase === 'drop' ? DROP_BOX : PILL_BOX
  const easing = phase === 'drop' ? { w: EASE_DROP, h: EASE_DROP } : drop ? { w: EASE_MORPH_W, h: EASE_MORPH_H } : { w: EASE_PILL_W, h: EASE_PILL_R }
  return (
    <Island testId={`charging.${state}`} box={box} still={still} reduce={reduce} easing={easing} delay={0} contentIn={false}>
      <div className={`ny-charging${low ? ' low' : ''}`}>
        {/* the drop: the Apple Watch charging sequence, redrawn in the notch */}
        <div className="layer drop" ref={dropEl} aria-hidden="true">
          <svg width="185" height="136" viewBox="0 0 185 136">
            <defs>
              <filter id="ny-chg-halo-blur" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="4" /></filter>
              <filter id="ny-chg-glow-blur" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="6" /></filter>
            </defs>
            <g transform="translate(92.5 84)">
              <circle className="track" ref={track} r="36" />
              <g ref={discg}>
                <circle className="disc" r="40" />
                <circle className="hole" ref={hole} r="0" />
              </g>
              <circle className="halo" ref={halo} r="10" cx="0" cy="-36.5" />
              <circle className="glow" ref={glow} r="36" />
              <circle className="arc" ref={arc} r="36" />
              {/* SF bolt.fill proportions: 30 tall, 0.62 wide, tilted */}
              <g ref={boltg}>
                <path className="boltglow" d="M5.6 -15 L-10.25 3 H-1.6 L-5.6 15 L10.25 -3 H1.6 Z" />
                <path className="bolt" d="M5.6 -15 L-10.25 3 H-1.6 L-5.6 15 L10.25 -3 H1.6 Z" />
              </g>
            </g>
          </svg>
        </div>

        {/* the pill: Apple's island charging layout */}
        <div className="layer pill" ref={pillEl}>
          <div className="lead" ref={lead}>{LEAD[state]}</div>
          <div className="trail">
            <div className="pct" ref={pct}>{Math.round(clamp(view.data.level / 100) * 100)}%</div>
            <div className="battwrap" ref={battwrap}>
              <div className="bloom" ref={bloom} />
              <svg className="batt" width="33" height="15" viewBox="0 0 33 15" aria-hidden="true">
                <defs>
                  <linearGradient id="ny-chg-bg" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#60FAB2" /><stop offset="1" stopColor="#61FE3F" /></linearGradient>
                  <clipPath id="ny-chg-case-clip"><rect x="0" y="0" width="29" height="15" rx="4.8" /></clipPath>
                </defs>
                <rect className="case" x="0" y="0" width="29" height="15" rx="4.8" />
                <g clipPath="url(#ny-chg-case-clip)">
                  <rect ref={level} x="0" y="0" height="15" fill={low ? '#FF5C56' : 'url(#ny-chg-bg)'} />
                  <rect ref={edge} y="0" width="1.5" height="15" fill="#D8FFE0" opacity="0" />
                </g>
                <rect className="nub" x="30.5" y="4.75" width="2" height="5.5" rx="1" />
              </svg>
            </div>
          </div>
        </div>
      </div>
    </Island>
  )
}
