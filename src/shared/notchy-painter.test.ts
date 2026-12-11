import type { NotchyView } from "./notchy-view"
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AIRPODS_CARD_MS, createNotchyPainter, expandedStateOf, FOCUS_SHRINK_MS, NOTCHY_ACTIONS, POPUP_MS, popupMsFor } from './notchy-painter'
import { decodeNotchyView, readNotchySettings, type NotchySettings } from './notchy-view'
import { fakeView } from './notchy-fake'

function rig(over: { settings?: Partial<NotchySettings>; dictating?: boolean; dnd?: boolean; now?: () => number} = {}) {
  const dndSet: boolean[] = []
  const painted: string[] = []
  const timers: { fn: () => void; ms: number; live: boolean }[] = []
  const st = { dictating: !!over.dictating, dnd: !!over.dnd, rested: 0 }
  const reached: string[] = []
  const p = createNotchyPainter({
    paint: (s) => painted.push(s),
    rest: () => { st.rested++ },
    // Notchy on (the default again since 0.1.74); a test that passes enabled: false is the user's own switch, so it gets off.
    settings: () => readNotchySettings({ enabled: true, enabledBy: 'user', ...(over.settings as object | undefined) }),
    dictating: () => st.dictating,
    dnd: () => st.dnd,
    setTimer: (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return t },
    clearTimer: (h) => { (h as { live: boolean }).live = false },
    log: () => {},
    now: over.now,
    setDnd: (on) => { dndSet.push(on); st.dnd = on },
  })
  p.onAction((a) => reached.push(a))
  const fire = () => { const t = timers.find((x) => x.live); if (t) { t.live = false; t.fn() } return t }
  return { p, painted, timers, st, fire, reached, dndSet }
}

describe('the Notchy painter', () => {
  it('paints a view on the notch', () => {
    const r = rig()
    expect(r.p.show(fakeView('meetings', 'card')!)).toBe(true)
    expect(decodeNotchyView(r.painted[0])?.screen).toBe('meetings')
  })
  it('never paints over a dictation', () => {
    const r = rig({ dictating: true })
    expect(r.p.show(fakeView('music', 'compact')!)).toBe(false)
    expect(r.painted).toEqual([])
  })
  it('a dictation drops what was shown, and a later clear does not hand the notch back over it', () => {
    const r = rig()
    r.p.show(fakeView('music', 'compact')!)
    r.p.dictationStarted()
    r.p.clear()
    expect(r.st.rested).toBe(0)
    expect(r.p.shown()).toBeNull()
  })
  it('respects Do Not Disturb, except focus and meeting mode', () => {
    const r = rig({ dnd: true })
    expect(r.p.show(fakeView('airpods', 'pro')!, { popup: true })).toBe(false)
    expect(r.p.show(fakeView('focus', 'focus')!)).toBe(true)
  })
  it('a switched-off feature never shows; volume needs the HUD switch', () => {
    expect(rig({ settings: { features: { music: false } as NotchySettings['features'] } }).p.show(fakeView('music', 'expanded')!)).toBe(false)
    expect(rig({ settings: { replaceVolumeHud: false } }).p.show(fakeView('volume', 'volume')!)).toBe(false)
  })
  it('a pop-up folds itself after POPUP_MS and gives the notch back; Pop-ups off holds it back', () => {
    const r = rig()
    r.p.show(fakeView('meetings', 'soon')!, { popup: true })
    expect(r.timers[0].ms).toBe(POPUP_MS)
    r.fire()
    expect(r.st.rested).toBe(1)
    expect(rig({ settings: { popups: false } }).p.show(fakeView('charging', 'plug')!, { popup: true })).toBe(false)
  })
  it('Reduce animation rides on every view', () => {
    const r = rig({ settings: { reduceAnimation: true } })
    r.p.show(fakeView('volume', 'volume')!, { sample: true })
    expect(decodeNotchyView(r.painted[0])?.reduce).toBe(true)
  })
  it('a click on a compact pill opens its card with the Home | Agents band', () => {
    const r = rig()
    r.p.show(fakeView('music', 'compact')!)
    r.p.act('expand')
    const v = decodeNotchyView(r.painted[1])
    expect(v?.state).toBe('expanded')
    expect(v?.home).toBe(true)
  })
  it('what reaches the Mac goes to the native bridge; an unknown action is refused', () => {
    const r = rig()
    r.p.show(fakeView('meetings', 'card')!)
    r.p.act('join')
    r.p.act('rm -rf')
    expect(r.reached).toEqual(['join'])
  })
  it('the dev walk goes through the same door: a dictation holds a step back', () => {
    const r = rig()
    r.p.startFake('music')
    expect(decodeNotchyView(r.painted[0])?.screen).toBe('music')
    r.st.dictating = true
    r.fire()
    expect(r.painted).toHaveLength(1)
    r.st.dictating = false
    r.fire()
    expect(decodeNotchyView(r.painted[1])?.screen).toBe('music')
  })
})

describe('popupMsFor', () => {
  it('the charging drop holds long enough to land; the rest hold POPUP_MS', () => {
    expect(popupMsFor(fakeView('charging', 'plug')!)).toBeGreaterThan(3_100)
    expect(popupMsFor(fakeView('charging', 'low')!)).toBe(POPUP_MS)
    expect(popupMsFor(fakeView('meetings', 'soon')!)).toBe(POPUP_MS)
  })
})

describe('expandedStateOf', () => {
  it('names each compact pill\'s card, and nothing for a card', () => {
    expect(expandedStateOf(fakeView('meetings', 'soon')!)).toBe('card')
    expect(expandedStateOf(fakeView('airpods', 'compact')!)).toBe('pro')
    expect(expandedStateOf(fakeView('music', 'expanded')!)).toBeNull()
  })
})

describe('the renderer and main agree on the actions', () => {
  it('every NotchyAction in notchy/types.ts is one main accepts, and back', () => {
    const src = readFileSync(join(__dirname, '../renderer/notch/notchy/types.ts'), 'utf8')
    const block = src.slice(src.indexOf('export type NotchyAction'), src.indexOf('export interface ScreenProps'))
    const names = [...block.matchAll(/'([a-z-]+)'/g)].map((m) => m[1])
    expect(new Set(names)).toEqual(new Set(NOTCHY_ACTIONS))
  })
})

describe('the volume screen and the HUD switch', () => {
  it('real moments need "Replace Apple\'s volume pop-up" (off by default until the hand test); the dev walk draws it anyway', () => {
    const r = rig()
    expect(r.p.show(fakeView('volume', 'volume')!, { popup: true })).toBe(false)
    expect(r.p.show(fakeView('volume', 'volume')!, { sample: true })).toBe(true)
    expect(rig({ settings: { features: { volume: false } as NotchySettings['features'] } }).p.show(fakeView('volume', 'volume')!, { sample: true })).toBe(false)
  })
})

describe('the timer, answered in main', () => {
  it('a preset, Play, then done when it runs out', () => {
    let t = 1_000_000
    const r = rig({ now: () => t })
    r.p.show(fakeView('timer', 'set')!)
    r.p.act('timer-preset', 1)
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ state: 'set', data: { total: 60, remaining: 60 } })
    r.p.act('timer-start')
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ state: 'expanded', data: { remaining: 60, paused: false } })
    const end = r.timers.find((x) => x.live && x.ms === 60_000)
    expect(end).toBeTruthy()
    t += 60_000
    end!.live = false; end!.fn()
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'timer', state: 'done', data: { remaining: 0 } })
    expect(r.reached).toEqual([])
  })
  it('✕ stops it and gives the notch back; nothing fires later', () => {
    const r = rig()
    r.p.startTimer(5)
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ state: 'running', data: { label: 'Timer', total: 300 } })
    r.p.act('timer-close')
    expect(r.p.shown()).toBeNull()
    expect(r.timers.filter((x) => x.live)).toHaveLength(0)
  })
})

describe('Home and its cards (spec §16)', () => {
  it('each part opens its own card with the pill; Home is the way back; lyrics springs and back', () => {
    const r = rig()
    const home = fakeView('home', 'everything')!
    r.p.show(home)
    r.p.act('open-meeting')
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'meetings', state: 'card', home: true })
    r.p.act('tab-home')
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'home', state: 'everything' })
    r.p.act('open-shelf')
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'airdrop', state: 'shelf', home: true })
    r.p.act('tab-home')
    r.p.act('open-music')
    const music = decodeNotchyView(r.painted.at(-1)!)
    expect(music).toMatchObject({ screen: 'music', state: 'expanded', home: true })
    r.p.show({ ...music!, state: 'spotify' } as never)
    r.p.act('lyrics')
    expect(decodeNotchyView(r.painted.at(-1)!)?.state).toBe('lyrics')
    r.p.act('lyrics')
    expect(decodeNotchyView(r.painted.at(-1)!)?.state).toBe('spotify')
  })
  it('a part that is not there opens nothing', () => {
    const r = rig()
    r.p.show({ screen: 'home', state: 'everything', data: {}, home: true })
    const n = r.painted.length
    r.p.act('open-meeting')
    expect(r.painted).toHaveLength(n)
  })
})

// Publishing's review of 05755a58, 2026-11-12: blocker 1 (a track change closed the agents card the user was reading;
// a pop-up's fold sent 'idle' over a newer notice) and blocker 2 (a pop-up covered the clipboard "copied" drawer).
describe('the Notchy painter and the rest of the notch (review blockers 1 and 2)', () => {
  function gated(allow: boolean) {
    const painted: string[] = []
    const timers: { fn: () => void; live: boolean }[] = []
    let rested = 0
    const p = createNotchyPainter({
      paint: (s) => painted.push(s), rest: () => { rested++ }, settings: () => readNotchySettings({ enabled: true }),
      dictating: () => false, dnd: () => false,
      momentMayShow: () => allow,
      setTimer: (fn) => { const t = { fn, live: true }; timers.push(t); return t },
      clearTimer: (h) => { (h as { live: boolean }).live = false }, log: () => {},
    })
    return { p, painted, timers, rested: () => rested }
  }

  it('a moment the Mac raised waits when the gate says no (an open card, a notice): nothing is painted', () => {
    const g = gated(false)
    expect(g.p.show(fakeView('music', 'compact')!, { auto: true })).toBe(false)
    expect(g.p.show(fakeView('airpods', 'pro')!, { popup: true, auto: true })).toBe(false)
    expect(g.painted).toEqual([])
  })

  it('a click is not a moment: the gate never holds back what the user asked for', () => {
    const g = gated(false)
    expect(g.p.show(fakeView('music', 'expanded')!)).toBe(true)
  })

  it('another paint takes the notch: the pop-up timer is cancelled and never sends idle over it', () => {
    const g = gated(true)
    g.p.show(fakeView('airpods', 'pro')!, { popup: true, auto: true })
    expect(g.timers.filter((t) => t.live)).toHaveLength(1)
    g.p.yieldNotch()
    expect(g.timers.filter((t) => t.live)).toHaveLength(0)
    g.p.clear()
    expect(g.rested()).toBe(0)
    expect(g.p.shown()).toBeNull()
  })

})

describe('closing, the agents notch\'s own rule (shared/notch-hold.ts)', () => {
  it('a card he clicked open closes on a click elsewhere and on Esc', () => {
    const r = rig()
    r.p.show(fakeView('home', 'everything')!)
    expect(r.p.closeFrom('outside')).toBe(true)
    expect(r.p.shown()).toBeNull()
    r.p.show(fakeView('home', 'everything')!)
    expect(r.p.closeFrom('esc')).toBe(true)
  })
  it('locked, nothing closes it; the lock rides on the view; a second click unlocks', () => {
    const r = rig()
    r.p.show(fakeView('home', 'everything')!)
    r.p.act('notch-lock')
    expect(decodeNotchyView(r.painted.at(-1)!)?.locked).toBe(true)
    expect(r.p.closeFrom('outside')).toBe(false)
    expect(r.p.closeFrom('esc')).toBe(false)
    r.p.act('open-meeting')
    expect(decodeNotchyView(r.painted.at(-1)!)?.locked).toBe(true)
    r.p.act('notch-lock')
    expect(r.p.closeFrom('outside')).toBe(true)
  })
  it('opening lyrics locks the notch; leaving them lets go of that lock only (2026-11-15)', () => {
    const r = rig()
    const player = { ...fakeView('music', 'spotify')!, state: 'spotify' } as NotchyView
    r.p.show(player)
    r.p.act('lyrics')
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ state: 'lyrics', locked: true })
    expect(r.p.closeFrom('outside')).toBe(false)
    r.p.act('lyrics')
    expect(decodeNotchyView(r.painted.at(-1)!)?.locked).toBeUndefined()
    expect(r.p.closeFrom('outside')).toBe(true)
  })
  // 2026-11-16 (owner: "when you click on the lock, nothing happens"): main repaints the lyrics at every line; a repaint
  // put the lock he had just turned off back on.
  it('the lock he turns off on the lyrics stays off through the next line\'s repaint', () => {
    const r = rig()
    r.p.show({ ...fakeView('music', 'spotify')!, state: 'spotify' } as NotchyView)
    r.p.act('lyrics')
    const lyrics = decodeNotchyView(r.painted.at(-1)!)!
    r.p.act('notch-lock')
    expect(decodeNotchyView(r.painted.at(-1)!)?.locked).toBeUndefined()
    const { locked: _l, ...line } = lyrics as NotchyView & { locked?: true }
    r.p.show(line as NotchyView)
    expect(decodeNotchyView(r.painted.at(-1)!)?.locked).toBeUndefined()
  })
  it('a lock he set himself stays when the lyrics close', () => {
    const r = rig()
    r.p.show({ ...fakeView('music', 'spotify')!, state: 'spotify' } as NotchyView)
    r.p.act('notch-lock')
    r.p.act('lyrics')
    r.p.act('lyrics')
    expect(decodeNotchyView(r.painted.at(-1)!)?.locked).toBe(true)
    // And pressing the lock while lyrics are up makes that lock his.
    const r2 = rig()
    r2.p.show({ ...fakeView('music', 'spotify')!, state: 'spotify' } as NotchyView)
    r2.p.act('lyrics')
    r2.p.act('notch-lock') // off
    r2.p.act('notch-lock') // on, his
    r2.p.act('lyrics')
    expect(decodeNotchyView(r2.painted.at(-1)!)?.locked).toBe(true)
  })
  it('a pop-up that came by itself goes on a click elsewhere too', () => {
    const r = rig()
    r.p.show(fakeView('airpods', 'pro')!, { popup: true })
    expect(r.p.closeFrom('outside')).toBe(true)
  })
})

describe('the last tab, focus and meeting mode (owner\'s live try, 2026-11-13)', () => {
  it('focus from Home opens the set card (timer-v2); Start at the ruler\'s minutes: DND on, the running pill; End early: DND off and the card goes', () => {
    let t = 1_000_000
    const r = rig({ now: () => t })
    r.p.show({ screen: 'home', state: 'everything', data: {}, home: true })
    r.p.act('open-focus')
    expect(r.dndSet).toEqual([])
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'focus', state: 'set', home: true, data: { total: 1500, remaining: 1500, mode: 'focus' } })
    r.p.act('focus-start', 50)
    expect(r.dndSet).toEqual([true])
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'focus', state: 'expanded', home: true, data: { total: 3000, remaining: 3000, mode: 'focus', phase: 'focus', paused: false } })
    t += 60_000
    expect(r.p.focusNow()?.remaining).toBe(2940)
    r.p.act('focus-end')
    expect(r.dndSet).toEqual([true, false])
    expect(r.p.shown()).toBeNull()
  })
  // Owner, 2026-11-13 (his 24:59 screenshot): the big card "as soon as you click it, and then after 2 or 3 seconds it
  // goes to the side" — the small focus (FocusMini.tsx), notch-sized, which then stays while the focus runs.
  it('focus starts on the big card, then shrinks to the small one after FOCUS_SHRINK_MS, from voice or Start alike', () => {
    const r = rig()
    r.p.startFocus(25)
    expect(r.dndSet).toEqual([true])
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'focus', state: 'expanded', data: { total: 1500, mode: 'focus' } })
    const t = r.timers.find((x) => x.live && x.ms === FOCUS_SHRINK_MS)
    expect(t).toBeTruthy()
    t!.live = false; t!.fn()
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'focus', state: 'focus' })
  })
  it('the small focus stays through a click elsewhere, and a card closing comes back to it', () => {
    const r = rig()
    r.p.startFocus(25)
    const t = r.timers.find((x) => x.live && x.ms === FOCUS_SHRINK_MS)!
    t.live = false; t.fn()
    expect(r.p.closeFrom('outside')).toBe(false)
    expect(r.p.shown()).toMatchObject({ screen: 'focus', state: 'focus' })
    // He opens Home (Do Not Disturb never holds what he opens), then clicks away: back to the small focus, not empty.
    expect(r.p.show({ screen: 'home', state: 'everything', data: {}, home: true })).toBe(true)
    r.p.closeFrom('outside')
    expect(r.p.shown()).toMatchObject({ screen: 'focus', state: 'focus' })
    expect(r.st.rested).toBe(0)
    // Ended: nothing stays.
    r.p.endFocus()
    expect(r.p.focusRest()).toBeNull()
  })
  it('a locked big card is not shrunk under him', () => {
    const r = rig()
    r.p.startFocus(25)
    r.p.act('notch-lock')
    const t = r.timers.find((x) => x.live && x.ms === FOCUS_SHRINK_MS)!
    t.live = false; t.fn()
    expect(r.p.shown()).toMatchObject({ screen: 'focus', state: 'expanded' })
  })
  it('a Pomodoro rolls work → break → work on main\'s clock until ✕, DND on throughout; the pill says Break', () => {
    let t = 1_000_000
    const r = rig({ now: () => t })
    r.p.show({ screen: 'home', state: 'everything', data: {}, home: true })
    r.p.act('open-focus')
    r.p.act('pomodoro-start', 25)
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'focus', state: 'expanded', data: { total: 1500, mode: 'pomodoro', phase: 'focus' } })
    const leg1 = r.timers.find((x) => x.live && x.ms === 25 * 60_000)!
    expect(leg1).toBeTruthy()
    t += 25 * 60_000; leg1.live = false; leg1.fn()
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'focus', state: 'break', data: { total: 300, remaining: 300, phase: 'break' } })
    expect(r.dndSet).toEqual([true])
    const leg2 = r.timers.find((x) => x.live && x.ms === 5 * 60_000)!
    t += 5 * 60_000; leg2.live = false; leg2.fn()
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'focus', state: 'expanded', data: { total: 1500, phase: 'focus' } })
    expect(r.p.focusNow()).toMatchObject({ mode: 'pomodoro', phase: 'focus', remaining: 1500 })
    // The compact (a click elsewhere folded the pill; the voice path) opens as the break pill during a break.
    expect(expandedStateOf({ screen: 'focus', state: 'focus', data: { total: 300, remaining: 100, held: 0, ends: '', phase: 'break' } })).toBe('break')
    r.p.act('focus-end')
    expect(r.dndSet).toEqual([true, false])
    expect(r.timers.filter((x) => x.live)).toHaveLength(0)
  })
  it('Start from the timer\'s ruler carries its minutes', () => {
    const r = rig()
    r.p.show({ screen: 'home', state: 'everything', data: {}, home: true })
    r.p.act('open-timer')
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'timer', state: 'set', data: { total: 900 } })
    r.p.act('timer-start', 42)
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'timer', state: 'expanded', home: true, data: { total: 2520, remaining: 2520, paused: false } })
  })
  it('a timer from Home with none running opens the set card', () => {
    const r = rig()
    r.p.show({ screen: 'home', state: 'everything', data: {}, home: true })
    r.p.act('open-timer')
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'timer', state: 'set', home: true })
  })
  it('Join opens the link and starts meeting mode until the meeting ends', () => {
    const r = rig()
    r.p.show(fakeView('meetings', 'card')!)
    r.p.act('join')
    expect(r.reached).toEqual(['join'])
    expect(r.dndSet).toEqual([true])
    expect(decodeNotchyView(r.painted.at(-1)!)).toMatchObject({ screen: 'meetingmode', state: 'joining' })
    r.p.endMeetingMode()
    expect(r.dndSet).toEqual([true, false])
  })
})

describe('what you missed at the end of focus / meeting mode', () => {
  it('moments held by DND make the end card; nothing waited, no card', () => {
    let t = 1_000_000
    const r = rig({ now: () => t })
    r.p.show({ screen: 'home', state: 'everything', data: {}, home: true })
    r.p.act('open-focus')
    r.p.act('focus-start', 25)
    expect(r.p.show(fakeView('airpods', 'pro')!, { popup: true, auto: true })).toBe(false)
    t += 25 * 60_000
    r.p.act('focus-end')
    const v = decodeNotchyView(r.painted.at(-1)!)
    expect(v).toMatchObject({ screen: 'focus', state: 'ended' })
    expect(v?.screen === 'focus' && v.data.ended?.rest.map((x) => x.title)).toEqual(['AirPods Pro connected'])
    const quiet = rig()
    quiet.p.show({ screen: 'home', state: 'everything', data: {}, home: true })
    quiet.p.act('open-focus')
    quiet.p.act('focus-start', 25)
    quiet.p.act('focus-end')
    expect(quiet.p.shown()).toBeNull()
  })
  // Owner, 2026-11-13: "you just click focus mode and then you remove it a second later, and it just shows the 3 agents
  // as the thing that you missed, even though you've had those open for like 20 minutes".
  it('focus on and off a second later shows no card, and nothing waited', () => {
    let t = 1_000_000
    const r = rig({ now: () => t })
    r.p.toggleFocus()
    expect(r.dndSet).toEqual([true])
    t += 1_000
    r.p.toggleFocus()
    expect(r.dndSet).toEqual([true, false])
    expect(r.p.shown()).toBeNull()
    expect(r.painted).toEqual([])
  })
  it('the moon / Home toggle is the same focus: on with no clock, off ends it with its card, and it ends a timed one', () => {
    let t = 1_000_000
    const r = rig({ now: () => t })
    r.p.toggleFocus()
    expect(r.p.focusOn()).toBe(true)
    expect(r.p.show(fakeView('airpods', 'pro')!, { popup: true, auto: true })).toBe(false)
    t += 10 * 60_000
    r.p.toggleFocus()
    expect(r.p.focusOn()).toBe(false)
    const v = decodeNotchyView(r.painted.at(-1)!)
    expect(v).toMatchObject({ screen: 'focus', state: 'ended' })
    expect(v?.screen === 'focus' && v.data.ended?.rest.map((x) => x.title)).toEqual(['AirPods Pro connected'])
    // A timed focus is turned off by the same toggle.
    r.p.startFocus(25)
    expect(r.p.focusOn()).toBe(true)
    r.p.toggleFocus()
    expect(r.p.focusOn()).toBe(false)
    expect(r.dndSet.at(-1)).toBe(false)
    // Home's Focus toggle sends 'focus-toggle': the same switch.
    r.p.show({ screen: 'home', state: 'everything', data: {}, home: true })
    r.p.act('focus-toggle')
    expect(r.p.focusOn()).toBe(true)
  })
})

// Owner, 2026-11-13: "you're adjusting your volume… it just shows you your volume thing, but then it never goes back".
describe('a pop-up over an open card gives the card back', () => {
  it('the volume pop-up folds back to the music card he had open, not to idle', () => {
    const r = rig({ settings: { replaceVolumeHud: true } })
    r.p.show(fakeView('music', 'spotify')!)
    r.p.show(fakeView('volume', 'volume')!, { popup: true })
    expect(r.p.shown()?.screen).toBe('volume')
    r.fire()
    expect(r.p.shown()?.screen).toBe('music')
    expect(r.st.rested).toBe(0)
  })
  // 2026-11-15 (log: "Notchy view held back {screen:volume, state:brightness, dnd:true, popup:true}"): in focus the keys
  // showed nothing. The HUD passes Do Not Disturb and gives the focus pill back; AirPods still wait.
  it('in focus (Do Not Disturb) the volume/brightness HUD shows and folds back to the focus pill', () => {
    const r = rig({ settings: { replaceVolumeHud: true } })
    r.p.show({ screen: 'home', state: 'everything', data: {}, home: true })
    r.p.act('open-focus')
    r.p.act('focus-start', 25)
    expect(r.st.dnd).toBe(true)
    const before = r.p.shown()
    expect(before?.screen).toBe('focus')
    expect(r.p.show(fakeView('volume', 'brightness')!, { popup: true, auto: true })).toBe(true)
    expect(r.p.shown()?.screen).toBe('volume')
    { const t = r.timers.filter((x) => x.live).at(-1)!; t.live = false; t.fn() } // the HUD's own hold, not the focus clock
    expect(r.p.shown()?.screen).toBe('focus')
    expect(r.p.show(fakeView('airpods', 'pro')!, { popup: true, auto: true })).toBe(false)
  })
  it('a run of key presses still returns to the card under the first one', () => {
    const r = rig({ settings: { replaceVolumeHud: true } })
    r.p.show(fakeView('music', 'spotify')!)
    r.p.show(fakeView('volume', 'volume')!, { popup: true })
    r.p.show(fakeView('volume', 'volume')!, { popup: true })
    r.timers.filter((t) => t.live).forEach((t) => { t.live = false; t.fn() })
    expect(r.p.shown()?.screen).toBe('music')
  })
  it('with nothing open, it folds to rest as before; another paint in between drops the memory', () => {
    const r = rig({ settings: { replaceVolumeHud: true } })
    r.p.show(fakeView('volume', 'volume')!, { popup: true })
    r.fire()
    expect(r.st.rested).toBe(1)
    r.p.show(fakeView('music', 'spotify')!)
    r.p.show(fakeView('volume', 'volume')!, { popup: true })
    r.p.yieldNotch()
    r.fire()
    expect(r.p.shown()).toBeNull()
  })
})

describe('Home\'s Focus toggle is the one quick focus (owner, 2026-11-13: "an easy focus mode toggle that just automatically puts you in focus mode")', () => {
  it('focus-toggle from Home: Do Not Disturb on with no clock, Home stays up, focusOn lights it; again: off', () => {
    const r = rig()
    r.p.show(fakeView('home', 'everything')!)
    r.p.act('focus-toggle')
    expect(r.dndSet.at(-1)).toBe(true)
    expect(r.p.focusOn()).toBe(true)
    expect(r.p.shown()?.screen).toBe('home')
    r.p.act('focus-toggle')
    expect(r.dndSet.at(-1)).toBe(false)
    expect(r.p.focusOn()).toBe(false)
  })
})

// Owner, 2026-11-13: the AirPods card closed at 2 s, before the buds had even landed — "have them spin until they are in your ears".
describe('the AirPods card stays for the lift-out and a full turn', () => {
  it('holds the card AIRPODS_CARD_MS, the pill the usual pop-up time', () => {
    expect(popupMsFor(fakeView('airpods', 'pro')!)).toBe(AIRPODS_CARD_MS)
    expect(popupMsFor(fakeView('airpods', 'max')!)).toBe(AIRPODS_CARD_MS)
    // The lift-out lands (2.25 s) and the pair turns a few seconds; at most 6 s (owner: "5 or 6 seconds, not 10").
    expect(AIRPODS_CARD_MS).toBeGreaterThan(2250 + 2000)
    expect(AIRPODS_CARD_MS).toBeLessThanOrEqual(6000)
    expect(popupMsFor(fakeView('airpods', 'compact')!)).toBe(POPUP_MS)
  })
})

// The side bubbles (owner, 2026-11-14, shared/notchy-bubbles.ts): a click opens that thing's card, even with no Notchy view
// up (an agents card or the list is the main view then).
describe('the side bubbles open their cards', () => {
  const NOW = 1_800_000_000_000
  it('focus → the running focus card, his until a click elsewhere', () => {
    const r = rig({ now: () => NOW })
    r.p.startFocus(25)
    r.p.yieldNotch() // an agents card took the notch
    r.p.act('bubble-focus')
    expect(r.p.shown()).toMatchObject({ screen: 'focus', state: 'expanded', home: true })
    expect(r.p.closeFrom('outside')).toBe(true)
  })
  it('timer → the timer card; nothing while no timer runs', () => {
    const r = rig({ now: () => NOW })
    r.p.act('bubble-timer')
    expect(r.p.shown()).toBeNull()
    r.p.startTimer(5)
    r.p.yieldNotch()
    r.p.act('bubble-timer')
    expect(r.p.shown()).toMatchObject({ screen: 'timer', state: 'expanded', data: { remaining: 300 } })
    expect(r.p.clocks().timer?.endsAt).toBe(NOW + 300_000)
  })
  it('music → the player, from Home\'s song', () => {
    const song = { title: 'Blue Hour', artist: 'Nova Coast', elapsed: 72, duration: 228, playing: true, source: 'spotify' as const }
    const painted: string[] = []
    const p = createNotchyPainter({
      paint: (s) => painted.push(s), rest: () => {}, settings: () => readNotchySettings({ enabled: true }), dictating: () => false, dnd: () => false,
      setTimer: () => null, clearTimer: () => {}, log: () => {},
      home: () => ({ screen: 'home', state: 'everything', data: { music: song }, home: true }),
    })
    p.act('bubble-music')
    expect(p.shown()).toMatchObject({ screen: 'music', state: 'spotify', data: { title: 'Blue Hour' }, home: true })
  })
})
