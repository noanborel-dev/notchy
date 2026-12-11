// Notchy's screens in the notch window (spec §3D). The notch window spans the display's width; this draws its own
// island flush with the hardware notch, centred, on top of the ordinary shape (which rests as the bare housing while a
// Notchy view is up — NotchIndicator). Each screen is ported from its passed mockup (screens/*). Switching screens
// remounts, and the new island springs from the box the old one left (Island.tsx, the handoff) — Home ↔ a part's card
// is one shape morphing; a new state of the same screen springs from where the island is.
//
// Never over a dictation: NotchIndicator drops the view the moment a dictation state arrives (main brings it back at the
// end, shared/return-after-dictation.ts), and main never paints
// one during it (shared/notchy-view.ts notchyMayShow). A click here only sends an action to main; nothing activates a
// Notchy window (notch-never-activates-wiring.test.ts).
import { tintIsLight, type NotchyGlassTint } from '../../../shared/notchy-glass-tint'
import './screens/light-tint.css'
import { forwardRef, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { floatsUnderNotch, homeFloatTop } from '../../../shared/notch-pill'
import type { NotchyScreen, NotchyView } from '../../../shared/notchy-view'
import { IslandFrame, HomeEdit } from './Island'
import { TabsPill } from './TabsPill'
import type { NotchyAction, ScreenProps } from './types'
import { HomeScreen } from './screens/HomeScreen'
import { MusicScreen } from './screens/MusicScreen'
import { AirPodsScreen } from './screens/AirPodsScreen'
import { ChargingScreen } from './screens/ChargingScreen'
import { VolumeScreen } from './screens/VolumeScreen'
import { MeetingsScreen } from './screens/MeetingsScreen'
import { AirDropScreen } from './screens/AirDropScreen'
import { TimerScreen } from './screens/TimerScreen'
import { FocusScreen } from './screens/FocusScreen'
import { MeetingModeScreen } from './screens/MeetingModeScreen'
import { SettingsScreen } from '../settings/SettingsScreen'

const SCREENS: { [S in NotchyScreen]: ComponentType<ScreenProps<S>> } = {
  home: HomeScreen,
  music: MusicScreen,
  airpods: AirPodsScreen,
  charging: ChargingScreen,
  volume: VolumeScreen,
  meetings: MeetingsScreen,
  airdrop: AirDropScreen,
  timer: TimerScreen,
  focus: FocusScreen,
  meetingmode: MeetingModeScreen,
}

/** How long the last view stays drawn while the island folds home. */
const LEAVE_MS = 700

const reducedMotionOn = (): boolean => { try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { return false } }

const PASSED_TINT: NotchyGlassTint = { wash: 1, dim: 1, shadow: false }

export interface NotchyStageProps {
  view: NotchyView | null
  /** The hardware notch on this display (NotchIndicator's band): the island hangs from it. */
  notch: { width: number; height: number }
  act: (action: NotchyAction, index?: number, text?: string) => void
  /** Headless renders and e2e: the final frame. */
  still?: boolean
  /** macOS's glass is available under the notch (NotchIndicator glassKind !== 'none'). */
  glass?: boolean
  /** A dictation has the notch: nothing of Notchy's is drawn, not even the fold home (spec §2, "Covering a dictation"). */
  gone?: boolean
  /** How much of the frost's dark wash and dim a card keeps (shared/notchy-glass-tint.ts, from Settings → Notch → Glass). */
  glassTint?: NotchyGlassTint
  /** Talk to any card (talk.html): the voice row under the card while the key is held — live bars, then the words. */
  voice?: { bars: number[]; words: string | null } | null
  /** The Home tab under a card; off, the row keeps only its round buttons (2026-11-13). */
  tabsPill?: boolean
  /**
   * A display with no notch (shared/notch-pill.ts, owner 2026-11-14): the island floats this far down, under the menu
   * bar, every corner round and without the notch's band on top. Null: it hangs from the hardware notch, as ever.
   */
  pillTop?: number | null
  /** What's New's notch-home demo only: no row under the card (no lock, no Edit, no tabs). The app never sets it. */
  bare?: boolean
}

export const NotchyStage = forwardRef<HTMLDivElement, NotchyStageProps>(function NotchyStage({ view, notch, act, still = false, gone = false, glass = false, voice = null, glassTint = PASSED_TINT, tabsPill = true, pillTop = null, bare = false }, ref) {
  const [leaving, setLeaving] = useState<NotchyView | null>(null)
  const lastRef = useRef<NotchyView | null>(null)
  useEffect(() => {
    if (view) { lastRef.current = view; setLeaving(null); return }
    const last = lastRef.current
    lastRef.current = null
    if (!last || still || gone) return
    setLeaving(last)
    const t = window.setTimeout(() => setLeaving(null), LEAVE_MS)
    return () => window.clearTimeout(t)
  }, [view, still, gone])
  const shown = gone ? null : view ?? leaving
  const reduce = !!shown?.reduce || reducedMotionOn()
  // Home on a notched Mac floats under the notch like the pill's (owner, 2026-11-14, "B Floats below";
  // shared/notch-pill.ts homeFloatTop): a rounded card HOME_FLOAT_GAP under the hardware notch, nothing joined to it.
  // 2026-11-16, owner (photo of the Spotify lyrics card joined to the notch by a black band): "can you fix the black,
  // it makes it look ugly, so maybe just have it hanging below like the Home already is on the notch." The music card
  // (player and lyrics, Apple Music and Spotify) floats the same way; its compact pill stays round the notch.
  const floats = pillTop === null && floatsUnderNotch(shown)
  const top = floats ? homeFloatTop(notch.height) : pillTop
  // Home's Edit lives in the row under the card (the sliders beside the lock), so its state lives here.
  const [homeEdit, setHomeEdit] = useState(false)
  const isHome = shown?.screen === 'home' && shown.state !== 'music'
  useEffect(() => { if (!isHome) setHomeEdit(false) }, [isHome])
  // Settings open in Home's island (plan Task 4): the gear opens it, the gear or the Home tab closes it, and it closes
  // whenever Home is not what is up (the notch folded, a pop-up came, a dictation took it).
  const [settingsOpen, setSettingsOpen] = useState(false)
  useEffect(() => { if (!isHome) setSettingsOpen(false) }, [isHome])
  const stageAct = useMemo(() => (a: NotchyAction, index?: number, text?: string) => { if (a === 'tab-home') setSettingsOpen(false); act(a, index, text) }, [act])
  const editCtx = useMemo(() => ({ edit: homeEdit, setEdit: setHomeEdit }), [homeEdit])
  const toggleEdit = useMemo(() => isHome ? () => { act('home-edit', undefined, homeEdit ? 'off' : 'on'); setHomeEdit(!homeEdit) } : undefined, [isHome, homeEdit, act])
  // 2026-11-15, owner: "remove the blue lock line on the bottom, it makes it hard to see the focus line, same for timer":
  // focus and timer draw their own progress ring along the edge, so the lock's blue bottom edge stays off there.
  const frame = useMemo(() => ({ tabs: shown?.home && !voice && !bare ? (t: number) => <TabsPill top={t} on={settingsOpen ? null : 'home'} peek act={stageAct} still={still} reduce={reduce} locked={!!shown?.locked} segments={tabsPill} edit={toggleEdit && !settingsOpen ? { on: homeEdit, toggle: toggleEdit } : undefined} gear={isHome ? { on: settingsOpen, toggle: () => setSettingsOpen((o) => !o) } : undefined} /> : null, leaving: !view && !!leaving, glass, locked: !!shown?.locked && shown?.screen !== 'focus' && shown?.screen !== 'timer', voice, notch: { width: notch.width, height: notch.height }, pill: top !== null, rise: floats ? top ?? 0 : 0 }), [shown?.home, shown?.locked, shown?.screen, act, view, leaving, still, reduce, glass, voice, notch.width, notch.height, tabsPill, top, floats, toggleEdit, homeEdit, bare, isHome, settingsOpen])
  if (!shown) return null
  const Screen = SCREENS[shown.screen] as ComponentType<ScreenProps<NotchyScreen>>
  return (
    <div
      ref={ref}
      data-notchy-screen={shown.screen}
      data-notchy-state={shown.state}
      data-notchy-leaving={frame.leaving ? '' : undefined}
      data-ny-tint={glass && tintIsLight(glassTint) ? 'light' : undefined}
      data-ny-frost={glass && tintIsLight(glassTint) ? (glassTint.wash === 0 ? 'less' : 'more') : undefined}
      data-notchy-pill={top !== null ? '' : undefined}
      data-notchy-floats={floats ? '' : undefined}
      style={{ position: 'absolute', left: 0, right: 0, top: top ?? 0, height: 0, pointerEvents: frame.leaving ? 'none' : 'auto', ['--ny-notch-w' as string]: `${notch.width}px`, ['--ny-notch-h' as string]: `${notch.height}px`, ['--ny-glass-wash' as string]: String(glassTint.wash), ['--ny-glass-dimk' as string]: String(glassTint.dim), ...(glassTint.shadow ? { textShadow: '0 1px 3px rgba(0,0,0,.45)' } : {}) }}
    >
      <IslandFrame.Provider value={frame}>
        <HomeEdit.Provider value={editCtx}>
          {settingsOpen && isHome
            ? <SettingsScreen key="settings" notchH={notch.height} still={still} reduce={reduce} />
            : <Screen key={shown.screen} view={shown as never} still={still} reduce={reduce} act={act} />}
        </HomeEdit.Provider>
      </IslandFrame.Provider>
    </div>
  )
})
