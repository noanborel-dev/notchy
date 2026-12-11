// Meeting mode (spec §2 #13): Join on the meeting card also pauses music, turns on Do Not Disturb and holds the agents'
// pings until the meeting ends. Ported from docs/design/notchy/mockups/meetingmode.html (v5, passed), under the owner's
// "what you missed" rules: during, only the moon and a number in the compact
// (`joining`: video.fill leading, the moon arriving by blur-fade; `in`: moon + the held count, no elapsed time);
// `hover` one line "8 held until 11:30"; `broken` the one thing that breaks through, a red line; `after` / `more` the
// shared end card (MissedCard.tsx). The screen only draws; the Do Not Disturb is main's.
//
// Since the C2 restyle (docs/design/notchy/mockups/missed/missed.html v3, 2026-11-12) the compact's moon is the agents'
// 15 px line moon in white .7 and the held count Geist white .7; `hover` and the end card are the shared C2 glass
// pieces (MissedCard.tsx: HeldLine, MissedIsland — the island's resize workaround lives there).
import { useEffect, useRef } from 'react'
import { Island } from '../Island'
import type { ScreenProps } from '../types'
import { COMPACT } from './FocusShared'
import { HeldLine, LineMoon, MissedIsland, BrokenLine } from './MissedCard'
import './meetingmode.css'

/** video.fill, the same drawing as the meeting card: body ≈ 64 % of the width, lens a rounded trapezoid. */
const Video = ({ colour }: { colour: string }): JSX.Element => (
  <svg viewBox="0 0 26 18" fill={colour}><rect x="0" y="1.5" width="17" height="15" rx="3.6" /><path d="M18.5 6 L24.2 2.8 L26 4 L26 14 L24.2 15.2 L18.5 12 Z" stroke={colour} strokeWidth="1.5" strokeLinejoin="round" /></svg>
)


/** Keeps where a fade got to, then stops it: a state change mid-fade carries on from there rather than snapping. */
function settle(el: HTMLElement): void {
  for (const a of el.getAnimations()) { try { a.commitStyles() } catch { /* not rendered */ } a.cancel() }
}

export function MeetingModeScreen({ view, still, reduce, act }: ScreenProps<'meetingmode'>): JSX.Element {
  const d = view.data
  const isEnd = (view.state === 'after' || view.state === 'more') && !!d.ended

  // `joining`: the moon arrives once the pill is sharp (260 ms at 560, the mockup's) and stays; `in` straight from
  // main simply has it, from `joining` mid-fade it finishes the fade. Reduced motion keeps the fade, drops the blur.
  const moonRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const m = moonRef.current
    if (!m) return
    const blur = (px: number): Keyframe => (reduce ? {} : { filter: `blur(${px}px)` })
    if (view.state === 'joining') {
      if (still) { m.style.opacity = '1'; return }
      m.style.opacity = '0'
      m.animate([{ opacity: 0, ...blur(6) }, { opacity: 1, ...blur(0) }], { duration: 260, delay: 560, fill: 'forwards', easing: 'ease-out' })
      return () => settle(m)
    }
    const at = parseFloat(m.style.opacity || '1')
    if (!still && at < 1) {
      m.animate([{ opacity: at, ...blur(6 * (1 - at)) }, { opacity: 1, ...blur(0) }], { duration: 200, fill: 'forwards', easing: 'ease-out' })
      return () => settle(m)
    }
    m.style.opacity = '1'
  }, [view.state, still, reduce])

  if (isEnd && d.ended) {
    // A new view from main replaces the card's local fold and cleared rows (the card is keyed on it).
    return <MissedIsland testId={`meetingmode.${view.state}`} viewKey={`${view.state}|${JSON.stringify(d)}`} card={d.ended} open={view.state === 'more'} title="Ended" sub="While you were in it" act={act} still={still} reduce={reduce} />
  }
  if (view.state === 'hover') {
    return <HeldLine testId="meetingmode.hover" held={d.held} ends={d.until} still={still} reduce={reduce} onClick={() => act('expand')} />
  }
  if (view.state === 'broken') {
    // C2 (2026-11-12): the Do Not Disturb set is one family — the hover's island, one row, one white answer.
    return <BrokenLine testId="meetingmode.broken" broken={d.broken ?? { title: 'Something broke', detail: '' }} still={still} reduce={reduce} act={act} />
  }
  const inCall = view.state === 'in'
  return (
    <Island testId={`meetingmode.${view.state}`} box={COMPACT} still={still} reduce={reduce} onClick={() => act('expand')}>
      <div className="ny-meetingmode cmp">
        <div className="lead"><Video colour="var(--green)" /></div>
        <div ref={moonRef} className={`moon${inCall ? ' withnum' : ''}`}><LineMoon on alpha={0.7} /></div>
        {inCall && <div className="num">{d.held}</div>}
      </div>
    </Island>
  )
}
