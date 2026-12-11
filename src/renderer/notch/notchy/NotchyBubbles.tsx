// The side bubbles (owner, 2026-11-14, look C: .claude/notch-looks/droppy-2026-11-13/set1-C-closed.png / -open.png):
// when several Notchy things are live, the notch shows one and each other one is a small round black bubble beside it.
// Which bubbles show is shared/notchy-bubbles.ts (pure, tested); this only draws them and sends a click to main.
//
// LEFT: a ring draining with the time left — Apple's Focus indigo with the moon for a focus (white in a Pomodoro break),
// the timer's own orange and glyph for a timer. RIGHT: the song's art in a circle, or the drawn cover without art (as
// Notchy's music screens draw it). 34 pt, 8 pt from the island's side, on the closed notch's or pill's row — and on that
// row beside an open card. The pill's soft shadow. In: a fade and a 0.94 → 1 scale over 200 ms; "Reduce animation" (or
// the system's) shows them at once and the ring steps without easing. No text in them.
//
// The island's sides are read off the page (`anchor`): it springs, so for a moment after a change the read runs every
// frame, then twice a second. A click here only sends an action; nothing activates a Notchy window.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { BUBBLE_ACTION, BUBBLE_SIZE, ringFraction, type Bubbles, type LiveClock, type NotchyLive } from '../../../shared/notchy-bubbles'
import { sideKinds, sideRow } from '../../../shared/side-bubbles'
import { FOCUS, Moon } from './screens/FocusShared'
import { TimerSym } from './screens/TimerScreen'
import { FakeCover } from './screens/FakeCover'
import type { NotchyAction } from './types'

const TIMER_ORANGE = '#FF9F0A'
/** The pill's own shadow (NotchIndicator's shape filter). */
const SHADOW = 'drop-shadow(0 10px 14px rgba(0,0,0,.45))'
/** After a change the island springs (≈1 s): the read follows it every frame this long, then every POLL_MS. */
const FOLLOW_MS = 1600
const POLL_MS = 500

const reducedMotionOn = (): boolean => { try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { return false } }

function Ring({ clock, colour, now, reduce, size, children }: { clock: LiveClock; colour: string; now: number; reduce: boolean; size: number; children: JSX.Element }): JSX.Element {
  const k = size / BUBBLE_SIZE, sw = 3 * k, r = 12.5 * k, c = size / 2, L = 2 * Math.PI * r
  const frac = ringFraction(clock, now)
  return (
    <>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ position: 'absolute', inset: 0 }}>
        <circle cx={c} cy={c} r={r} fill="none" stroke={colour} strokeOpacity=".26" strokeWidth={sw} />
        <circle data-bubble-ring={frac.toFixed(3)} cx={c} cy={c} r={r} fill="none" stroke={colour} strokeWidth={sw} strokeLinecap="round"
          strokeDasharray={L.toFixed(2)} strokeDashoffset={(L * (1 - frac)).toFixed(2)} transform={`rotate(-90 ${c} ${c})`}
          style={{ transition: reduce ? 'none' : 'stroke-dashoffset 1s linear' }} />
      </svg>
      <div className="ny-bubble-glyph" style={{ position: 'absolute', left: '50%', top: '50%', width: 13 * k, height: 13 * k, transform: 'translate(-50%, -50%)', display: 'grid', placeItems: 'center' }}>{children}</div>
    </>
  )
}

export interface NotchyBubblesProps {
  bubbles: Bubbles
  live: NotchyLive
  /** The floating pill's top (a display with no notch), or null under a hardware notch. */
  pillTop: number | null
  bandHeight: number
  /** The island's left and right edges on the page now, or null when nothing is measurable. */
  anchor: () => { left: number; right: number } | null
  /** Changes whenever what the notch draws changes (a new view or state): the read follows the spring again. */
  track: string
  act: (a: NotchyAction) => void
  /** A transition for `left` (2026-11-15): the idle pill's bubbles slide in round its centre and part for the switch on the pill's own spring. */
  glide?: string
}


export function NotchyBubbles(p: NotchyBubblesProps): JSX.Element | null {
  const { left, right } = p.bubbles
  // Notchy draws only its own bubbles (focus or timer on the left, the song on the right): the source app's agent
  // rings and app alerts were left behind (2026-11-30).
  const shown = left !== null || right !== null
  const reduce = p.live.reduce || reducedMotionOn()
  const [box, setBox] = useState<{ left: number; right: number } | null>(null)
  const [now, setNow] = useState(() => Date.now())

  // Follow the island's sides: every frame for FOLLOW_MS after a change, then a slow poll while a bubble shows.
  useLayoutEffect(() => {
    if (!shown) return
    let alive = true
    let raf = 0
    const read = (): void => {
      const a = p.anchor()
      if (!a) return
      setBox((b) => (b && Math.abs(b.left - a.left) < 0.5 && Math.abs(b.right - a.right) < 0.5 ? b : { left: a.left, right: a.right }))
    }
    const until = performance.now() + FOLLOW_MS
    const frame = (): void => { if (!alive) return; read(); if (performance.now() < until) raf = requestAnimationFrame(frame) }
    frame()
    const poll = window.setInterval(read, POLL_MS)
    return () => { alive = false; cancelAnimationFrame(raf); window.clearInterval(poll) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, p.track, left, right])

  // The ring drains once a second while one shows.
  const ticking = left !== null
  useEffect(() => {
    if (!ticking) return
    setNow(Date.now())
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [ticking])

  if (!shown || !box) return null
  const row = sideRow({ anchor: box, pillTop: p.pillTop, bandHeight: p.bandHeight, ...sideKinds({ tones: [], notchy: p.bubbles, apps: false }) })
  const at = { top: row.top, size: row.size, left: row.x.focus ?? row.x.timer ?? 0, right: row.x.music ?? 0 }
  const base = (x: number): CSSProperties => ({
    position: 'absolute', left: x, top: at.top, width: at.size, height: at.size, borderRadius: '50%', background: '#000',
    filter: SHADOW, pointerEvents: 'auto', cursor: 'default', padding: 0, border: 0, overflow: 'visible',
    animation: reduce ? undefined : 'ny-bubble-in 200ms cubic-bezier(.2,.8,.2,1) both',
    transition: p.glide && !reduce ? `left ${p.glide}` : undefined,
  })
  const click = (a: NotchyAction) => (e: MouseEvent): void => { e.stopPropagation(); p.act(a) }
  const f = p.live.focus
  const t = p.live.timer
  const m = p.live.music
  return (
    <div data-notchy-bubbles style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 0, pointerEvents: 'none', zIndex: 30 }}>
      <style>{'@keyframes ny-bubble-spin{to{transform:rotate(360deg)}}@keyframes ny-bubble-in{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:scale(1)}}.ny-bubble-art svg,.ny-bubble-art img{width:100%;height:100%;display:block;object-fit:cover}.ny-bubble-glyph svg{display:block}.ny-app-glyph svg,.ny-app-glyph img{width:100%;height:100%;max-width:100%;max-height:100%}'}</style>
      {left === 'focus' && f && (
        <div key="focus" data-notchy-bubble="focus" role="button" aria-label="Focus" style={base(at.left)} onClick={click(BUBBLE_ACTION.focus)}>
          <Ring clock={f} colour={f.brk ? '#FFFFFF' : FOCUS} now={now} reduce={reduce} size={at.size}><Moon colour="#FFFFFF" /></Ring>
        </div>
      )}
      {left === 'timer' && t && (
        <div key="timer" data-notchy-bubble="timer" role="button" aria-label="Timer" style={base(at.left)} onClick={click(BUBBLE_ACTION.timer)}>
          <Ring clock={t} colour={TIMER_ORANGE} now={now} reduce={reduce} size={at.size}><TimerSym /></Ring>
        </div>
      )}
      {right === 'music' && m && (
        <div key="music" data-notchy-bubble="music" data-bubble-art={m.art ? 'art' : m.browser ? 'glyph' : 'drawn'} role="button" aria-label="Now playing" style={base(at.right)} onClick={click(BUBBLE_ACTION.music)}>
          {/* Smooth, not rest-stepped (owner, 2026-11-14: "it's very clear that it's low FPS"): a plain div's transform animation runs on Chromium's compositor thread — no main-thread repaint, unlike the SVG rings rest-motion.ts steps — so full rate is cheap. Spins like a record while it plays, as the live player's vinyl does (owner, 2026-11-14); the bubble only shows while playing. Rest-rate steps, still under reduced motion. */}
          <div className="ny-bubble-art" style={{ position: 'absolute', inset: 3, borderRadius: '50%', overflow: 'hidden', animation: reduce || (m.browser && !m.art) ? undefined : 'ny-bubble-spin 6s linear infinite', willChange: 'transform' }}>
            {m.art ? <img src={m.art} alt="" draggable={false} />
              : m.browser
                ? /* A browser or video with no artwork (2026-11-15): a neutral play glyph, not the drawn record (that is a song's). */
                  <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="12" fill="#2a2a2e" /><path d="M10 8.2v7.6l6-3.8z" fill="#fff" /></svg>
                : <FakeCover />}
          </div>
        </div>
      )}
    </div>
  )
}
