// Timer (spec §2): the compact ring and countdown (`running`, timer.html v3, passed), and since 2026-11-13 the owner's
// approved Timer v2 (docs/design/notchy/mockups/timer-v2/, "the interactions are super clean"): `set` is a drag ruler
// across the card with "Start Timer" bottom-left and the big thin readout bottom-right; `expanded` is the running pill
// whose OUTLINE is the progress — pause left, ✕ right, the bell + end time, the bold countdown, the label. `done` is the
// passed card with the `timer` symbol and Repeat / Stop. Every word and number comes from view.data except the ruler's
// value, which the card holds until Start sends it (`timer-start`, index = minutes) — the design's own rule; the
// countdown ticks locally once a second while running (never when still, paused, or unmounted), and a new view from
// main replaces it. The cards are glass islands on Home's wash and dim (the house frost, MusicGlass.tsx); black
// otherwise. The compact stays black.
import { useContext, useEffect, useRef, useState } from 'react'
import { Island, IslandFrame, type Box } from '../Island'
import type { ScreenProps } from '../types'
import { clockText, springLinear } from '../../../../shared/notchy-view'
import { COUNT_W } from './FocusMini'
import { Bell, Num, RUN_H, Ruler, RunPill, TIMER_TINT, minutesText, useCountdown } from './TimerParts'
import { Frost, GLASS_UNDER, HOME_DIM, HOME_WASH, useGlass } from './MusicGlass'
import './timer.css'

const ORANGE = '#FF9F0A'
/** The island's height spring (response 0.5 s, damping 0.75): the done jiggle rides it. */
const EASE_H = springLinear(0.5, 0.75, 1.0, 90)

// 48-pt ears either side of the notch when compact; 350 wide when open: the design's 160 (set) / 150 (running); done as passed (177).
const BOX = {
  running: { w: 281, h: 32, r: 16 },
  expanded: { w: 350, h: RUN_H, r: 40 },
  set: { w: 350, h: 160, r: 40 },
  done: { w: 350, h: 177, r: 40 },
} satisfies Record<string, Box>

/** The Clock timer's minimal ring: dim track, bright arc for what is left, drawn from 12 o'clock (20 pt, 2.4 stroke). */
function Ring({ frac }: { frac: number }): JSX.Element {
  const size = 20, sw = 2.4, r = size / 2 - sw / 2, c = size / 2, L = 2 * Math.PI * r
  return (
    <svg className="ring" viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
      <circle cx={c} cy={c} r={r} fill="none" stroke={ORANGE} strokeOpacity=".28" strokeWidth={sw} />
      <circle cx={c} cy={c} r={r} fill="none" stroke={ORANGE} strokeWidth={sw} strokeLinecap="round" strokeDasharray={L.toFixed(2)} strokeDashoffset={(L * (1 - frac)).toFixed(2)} transform={`rotate(-90 ${c} ${c})`} />
    </svg>
  )
}

/* SF Symbol `timer`, drawn: the mockup masks Apple's exported glyph, which is never committed (docs/design/notchy/README.md).
   An honest silhouette at the same size and weight — the ring open from 10 to 12 o'clock, the stub at 12, the hand to
   the upper left with its hub — traced from the mask's outline, not its art. */
export const TimerSym = (): JSX.Element => (
  <svg viewBox="0 0 152 152" fill="none" stroke={ORANGE} strokeWidth="14" strokeLinecap="round">
    <path d="M76 19 A57 57 0 1 1 33 38" />
    <path d="M76 19 V40" />
    <path d="M50 50 L73 73" />
    <circle cx="73" cy="73" r="6" fill={ORANGE} strokeWidth="12" />
  </svg>
)

export function TimerScreen({ view, still, reduce, act }: ScreenProps<'timer'>): JSX.Element {
  const d = view.data
  const glass = useGlass()
  // A display with no notch (shared/notch-pill.ts): there is no hardware notch to stand in for.
  const pill = !!useContext(IslandFrame).pill
  // The mockup accepts `compact` as an alias of running; the view model only sends `running`.
  const state: keyof typeof BOX = (view.state as string) === 'compact' ? 'running' : view.state
  const total = Math.max(1, d.total)

  const remaining = useCountdown(d, d.remaining, (state === 'expanded' || state === 'running') && !d.paused && !still)
  // The ruler's minutes: the view's length until the ruler is dragged; a new view from main puts it back.
  const [minutes, setMinutes] = useState(Math.max(1, Math.round(total / 60)))
  // Keyed on what the view says, not the object (FocusScreen.tsx: a pop-up painting the same view back reset a drag).
  const dKey = JSON.stringify(d)
  const [seen, setSeen] = useState(dKey)
  if (seen !== dKey) { setSeen(dKey); setMinutes(Math.max(1, Math.round(total / 60))) }

  // The done alert: one small jiggle anchored at the top edge so it stays flush with the notch; the island stays black.
  const wrapRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = wrapRef.current
    if (state !== 'done' || still || reduce || !el) return
    const t = window.setTimeout(() => {
      el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.025)', offset: 0.3 }, { transform: 'scale(1)' }], { duration: 900, easing: EASE_H })
    }, 600)
    return () => { window.clearTimeout(t); for (const a of el.getAnimations()) a.cancel() }
  }, [state, still, reduce])

  const frac = Math.min(1, remaining / total)
  const cls = `ny-timer${reduce ? ' reduce' : ''}${glass ? ' glass' : ''}`
  const v2 = `ny-tv2${reduce ? ' reduce' : ''}${glass ? ' glass' : ''}`
  const shadow = glass ? GLASS_UNDER : true
  const testId = `timer.${state}`

  let island: JSX.Element
  if (state === 'running') {
    island = (
      <Island testId={testId} box={BOX.running} still={still} reduce={reduce} onClick={() => act('expand')}>
        <div className={`${cls} cmp`}>
          <Ring frac={frac} />
          {/* Still on every tick, tabular, a fixed box (FocusMini.tsx COUNT_W; owner 2026-11-15: the seconds "bounce"). */}
          <div className="count" style={{ fontVariantNumeric: 'tabular-nums', minWidth: COUNT_W, textAlign: 'right', whiteSpace: 'nowrap' }}><Num cls="" text={clockText(remaining)} still reduce={reduce} /></div>
        </div>
      </Island>
    )
  } else if (state === 'set') {
    island = (
      <Island testId={testId} box={BOX.set} still={still} reduce={reduce} shadow={shadow} notchCover glass>
        {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
        <div className={`${v2} set`}>
          <Ruler value={minutes} rgb={TIMER_TINT.rgb} still={still} reduce={reduce} onChange={setMinutes} />
          <button className="start" data-notchy-action="timer-start" aria-label="Start timer" onClick={(e) => { e.stopPropagation(); act('timer-start', minutes) }}>Start Timer</button>
          <div className="read" data-notchy-readout>{minutesText(minutes)}</div>
        </div>
      </Island>
    )
  } else if (state === 'done') {
    island = (
      <Island testId={testId} box={BOX.done} still={still} reduce={reduce} shadow={shadow} notchCover glass>
        {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
        <div className={`${cls} dn`}>
          <div className="sym"><TimerSym /></div>
          <div className="title">Done</div>
          <div className="sub">{d.label}</div>
          <button className="pill repeat" data-notchy-action="timer-repeat" aria-label="Repeat" onClick={() => act('timer-repeat')}>Repeat</button>
          <button className="pill stop" data-notchy-action="timer-stop" aria-label="Stop" onClick={() => act('timer-stop')}>Stop</button>
        </div>
      </Island>
    )
  } else {
    island = (
      <Island testId={testId} box={BOX.expanded} still={still} reduce={reduce} shadow={shadow} notchCover glass>
        {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
        <div className={`${v2} run`}>
          <RunPill remaining={remaining} total={total} label={d.label} glyph={<Bell />} paused={!!d.paused} still={still} reduce={reduce}
            pauseAction="timer-pause" closeAction="timer-close" closeLabel="Close" onPause={() => act('timer-pause')} onClose={() => act('timer-close')} />
        </div>
      </Island>
    )
  }
  return (
    <>
      {/* The hardware notch, always there under the island, so a spring's undershoot never shrinks its outline (round 3). */}
      {!pill && <div aria-hidden style={{ position: 'absolute', left: '50%', top: 0, transform: 'translateX(-50%)', width: 'var(--ny-notch-w, 185px)', height: 'var(--ny-notch-h, 32px)', background: '#000', borderRadius: '0 0 10px 10px', pointerEvents: 'none' }} />}
      <div ref={wrapRef} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 0, transformOrigin: '50% 0' }}>
        {island}
      </div>
    </>
  )
}
