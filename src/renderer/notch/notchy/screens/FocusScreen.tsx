// Focus timer (spec §2 #13): a focus session where the agents keep working but their pings wait until it ends. Under
// the owner's "what you missed" rules: the compact ALWAYS shows the moon
// and the countdown (`focus`); `hover` one line "8 held · ends 11:30"; `broken` the one thing that breaks through, a
// red line; `ended` / `more` the shared end card (MissedCard.tsx). Since 2026-11-13 the cards are the owner's approved
// Focus v2 (docs/design/notchy/mockups/timer-v2/): `set` / `set-pomodoro` the drag ruler with a Focus | Pomodoro switch
// above (the 25 / 50 / 1 h / 2 h picks under it went 2026-11-14, owner: "it's unnecessary"; a Pomodoro draws its
// 5-minute break after the mark as white ticks), "Start Focus" / "Start Pomodoro" and the readout; `expanded` the running pill whose border is
// the progress, the moon + end time, the bold countdown, "Focus"; `break` the same pill in a Pomodoro break — a white
// stroke and "Break". Everything in Apple's Focus indigo with the white moon on its disc (FocusShared.tsx, the owner's
// one change). The screen only draws; the Do Not Disturb it stands for is main's, and the Pomodoro's legs are main's
// clock (notchy-timer.ts focusNextLeg). The set card holds its minutes and mode until Start sends them
// (`focus-start` / `pomodoro-start`, index = minutes). The countdown ticks locally from what main sent.
import { useEffect, useState } from 'react'
import { Island } from '../Island'
import type { ScreenProps } from '../types'
import { clockText } from '../../../../shared/notchy-view'
import { DEFAULT_FOCUS_MIN, type FocusMode } from '../../../../shared/notchy-timer'
import { COMPACT, FOCUS_RGB, MoonBadge } from './FocusShared'
import { HeldLine, LineMoon, MissedIsland, BrokenLine } from './MissedCard'
import { Num, RUN_H, Ruler, RunPill, minutesText, useCountdown } from './TimerParts'
import { Frost, GLASS_UNDER, HOME_DIM, HOME_WASH, useGlass } from './MusicGlass'
import { FocusMini } from './FocusMini'
import { focusEndParts, msToNextMinute } from '../../../../shared/focus-end-time'
import './focus.css'

/** The design's islands: the set card 198 tall (the switch above the ruler; 234 with the picks, gone 2026-11-14), the running pill 150. */
const SET_BOX = { w: 350, h: 198, r: 40 } as const
const RUN_BOX = { w: 350, h: RUN_H, r: 40 } as const

export function FocusScreen({ view, still, reduce, act }: ScreenProps<'focus'>): JSX.Element {
  const d = view.data
  const glass = useGlass()
  const total = Math.max(1, d.total)
  const isEnd = (view.state === 'ended' || view.state === 'more') && !!d.ended
  const running = view.state === 'focus' || view.state === 'expanded' || view.state === 'break'

  const remaining = useCountdown(d, d.remaining, running && !d.paused && !still)
  // The set card's own minutes and mode (the design's buildSet): the view seeds them; a new view from main puts them back.
  const seedMode: FocusMode = d.mode ?? (view.state === 'set-pomodoro' ? 'pomodoro' : 'focus')
  const seedMinutes = Math.max(1, Math.round((d.total || DEFAULT_FOCUS_MIN * 60) / 60))
  const [minutes, setMinutes] = useState(seedMinutes)
  const [mode, setMode] = useState<FocusMode>(seedMode)
  // Keyed on what the view SAYS, not the object: a pop-up over the card (volume, AirPods) paints the same view back as a
  // new object, and that put a dragged ruler back to the start (2026-11-14, "sometimes it doesn't work").
  const dKey = JSON.stringify(d)
  const [seen, setSeen] = useState(dKey)
  if (seen !== dKey) { setSeen(dKey); setMinutes(seedMinutes); setMode(seedMode) }

  // The set card's clock, for its end time: it moves with the wall clock while the card is open (one wake per minute).
  const onSet = view.state === 'set' || view.state === 'set-pomodoro'
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!onSet || still) return
    let t = 0
    const tick = (): void => { setNow(Date.now()); t = window.setTimeout(tick, msToNextMinute(Date.now()) + 50) }
    t = window.setTimeout(tick, msToNextMinute(Date.now()) + 50)
    return () => window.clearTimeout(t)
  }, [onSet, still])

  const cls = `ny-focus${reduce ? ' reduce' : ''}${glass ? ' glass' : ''}`
  const v2 = `ny-tv2 focus${reduce ? ' reduce' : ''}${glass ? ' glass' : ''}`
  if (isEnd && d.ended) {
    // A new view from main replaces the card's local fold and cleared rows (the card is keyed on it).
    return <MissedIsland testId={`focus.${view.state}`} viewKey={`${view.state}|${JSON.stringify(d)}`} card={d.ended} open={view.state === 'more'} title="Ended" sub="While you were in it" act={act} still={still} reduce={reduce} />
  }
  if (view.state === 'hover') {
    return <HeldLine testId="focus.hover" held={d.held} ends={d.ends} still={still} reduce={reduce} onClick={() => act('expand')} />
  }
  if (view.state === 'broken') {
    // C2 (2026-11-12): the Do Not Disturb set is one family — the hover's island, one row, one white answer.
    return <BrokenLine testId="focus.broken" broken={d.broken ?? { title: 'Something broke', detail: '' }} still={still} reduce={reduce} act={act} />
  }
  if (view.state === 'set' || view.state === 'set-pomodoro') {
    const pomodoro = mode === 'pomodoro'
    return (
      <Island testId={`focus.${view.state}`} box={SET_BOX} still={still} reduce={reduce} shadow={glass ? GLASS_UNDER : true} notchCover glass>
        {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
        <div className={`${v2} set`}>
          <div className={`seg${pomodoro ? ' pomo' : ''}`} role="tablist">
            <div className="thumb" />
            <button type="button" role="tab" aria-selected={!pomodoro} className={pomodoro ? undefined : 'on'} data-notchy-mode="focus" onClick={(e) => { e.stopPropagation(); setMode('focus') }}>Focus</button>
            <button type="button" role="tab" aria-selected={pomodoro} className={pomodoro ? 'on' : undefined} data-notchy-mode="pomodoro" onClick={(e) => { e.stopPropagation(); setMode('pomodoro') }}>Pomodoro</button>
          </div>
          <Ruler value={minutes} rgb={FOCUS_RGB} pomodoro={pomodoro} still={still} reduce={reduce} onChange={setMinutes} />
          <div className="foot">
            <button className="start" data-notchy-action={pomodoro ? 'pomodoro-start' : 'focus-start'} aria-label={pomodoro ? 'Start Pomodoro' : 'Start focus'} onClick={(e) => { e.stopPropagation(); act(pomodoro ? 'pomodoro-start' : 'focus-start', minutes) }}>{pomodoro ? 'Start Pomodoro' : 'Start Focus'}</button>
            {/* The end clock time, between Start and the duration (owner, 2026-11-16: "in between Start Focus and the time,
                could you have it in the middle, which is like end time… It moves as you adjust the time."). This one spot
                overrides the 2026-11-14 "no end time anywhere" (FocusMini.tsx, notch.md); the running cards still have none. */}
            {(() => { const e = focusEndParts(now, minutes); return <div className="ends" data-notchy-ends><span className="lbl">Ends</span><span className="t">{e.time}</span>{e.period && <span className="ap">{e.period}</span>}</div> })()}
            <div className="read" data-notchy-readout>{minutesText(minutes)}</div>
          </div>
        </div>
      </Island>
    )
  }
  if (view.state === 'expanded' || view.state === 'break') {
    const brk = d.phase === 'break' || view.state === 'break'
    return (
      <Island testId={`focus.${view.state}`} box={RUN_BOX} still={still} reduce={reduce} shadow={glass ? GLASS_UNDER : true} notchCover glass>
        {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
        <div className={`${v2} run`}>
          <RunPill remaining={remaining} total={total} label={brk ? 'Break' : 'Focus'} glyph={<MoonBadge size={13} />} paused={!!d.paused} brk={brk} still={still} reduce={reduce}
            pauseAction="focus-pause" closeAction="focus-end" closeLabel="End focus" onPause={() => act('focus-pause')} onClose={() => act('focus-end')} />
        </div>
      </Island>
    )
  }
  // The running focus at rest: notch-sized, a little taller (FocusMini.tsx, the owner's 2026-11-13 spec). Was the 310-wide
  // moon + count wing.
  return <FocusMini remaining={remaining} total={total} paused={!!d.paused} brk={d.phase === 'break'} still={still} reduce={reduce} act={act} />
}
