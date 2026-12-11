// Next meeting (spec §2): the compact "5 min" pill, the card with Join, and the card at start time. Ported from
// docs/design/notchy/mockups/meetings.html (v3, passed): same geometry, colours and spring; the compact is the
// macOS 27 pill grammar (one glyph leading, one tinted value trailing), the card Apple's Mac AirDrop card with Join
// as the Accept capsule, blue on dark blue. At start time only Join's fill escalates to solid system blue — same
// geometry and label, so it reads as one component changing state.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Island } from '../Island'
import type { ScreenProps } from '../types'
import './meetings.css'

/* SF Symbols video.fill, the mockup's drawing: body ≈ 64 % of the width, corners ≈ 22 % of its height; the lens a
   rounded trapezoid ≈ 30 % of the width and ≈ 70 % of the body height, 1.5 pt from the body. */
const Video = ({ colour }: { colour: string }): JSX.Element => (
  <svg viewBox="0 0 26 18" fill={colour}>
    <rect x="0" y="1.5" width="17" height="15" rx="3.6" />
    <path d="M18.5 6 L24.2 2.8 L26 4 L26 14 L24.2 15.2 L18.5 12 Z" stroke={colour} strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
)

/** The countdown counts whole minutes, like Notion's "in 45 m" (a mm:ss would read as a clock time); it never goes under 1. */
function useMinutes(given: number, ticking: boolean): number {
  const [mins, setMins] = useState(given)
  // A new view.data from main replaces the local count.
  useEffect(() => { setMins(given) }, [given])
  const run = ticking && mins > 1
  useEffect(() => {
    if (!run) return
    const id = setInterval(() => setMins((m) => (m > 1 ? m - 1 : m)), 60_000)
    return () => clearInterval(id)
  }, [run])
  return mins
}

export function MeetingsScreen({ view, still, reduce, act }: ScreenProps<'meetings'>): JSX.Element {
  const d = view.data
  const now = view.state === 'now' || d.mins <= 0
  const mins = useMinutes(d.mins, !still && !now)
  const joinRef = useRef<HTMLButtonElement>(null)
  const mountedRef = useRef(false)
  // The fill escalates only once the card has settled: a 0.25 s crossfade, no layout change (mockup: delay 650 on
  // arrival). A card already open when the time comes crossfades at once. `still` draws the end state.
  const [live, setLive] = useState(now && still)
  useLayoutEffect(() => {
    const el = joinRef.current
    const arriving = !mountedRef.current
    mountedRef.current = true
    if (!now) { setLive(false); return }
    if (still || !el) { setLive(true); return }
    const a = el.animate(
      [{ backgroundColor: '#002A58', color: '#4BA5F1' }, { backgroundColor: '#0A84FF', color: '#ffffff' }],
      { duration: 250, delay: arriving ? 650 : 0, fill: 'forwards', easing: 'ease-in-out' },
    )
    a.onfinish = () => { setLive(true); a.cancel() }
    return () => { a.cancel() }
  }, [now, still])

  if (view.state === 'soon') {
    return (
      <Island testId="meetings.soon" box={{ w: 310, h: 32, r: 16 }} still={still} reduce={reduce} onClick={() => act('expand')}>
        <div className="ny-meetings cmp">
          <div className="lead"><Video colour="var(--blue)" /></div>
          <div className="trail">{mins} min</div>
        </div>
      </Island>
    )
  }
  return (
    <Island testId={`meetings.${view.state}`} box={{ w: 350, h: 186, r: 40 }} still={still} reduce={reduce} shadow>
      <div className={`ny-meetings x${live ? ' live' : ''}`}>
        <div className="glyph"><Video colour="var(--blue)" /></div>
        <div className="when">{now ? 'Now' : `${mins} min`}</div>
        <div className="title">{d.title}</div>
        <div className="sub">{d.start} – {d.end}<span className="dot">·</span>{d.app}</div>
        <button ref={joinRef} className="join" data-notchy-action="join" aria-label="Join" onClick={() => act('join')}>
          <Video colour="currentColor" />Join
        </button>
      </div>
    </Island>
  )
}
