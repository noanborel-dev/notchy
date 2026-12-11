// Main's one door for Notchy's screens onto the notch (spec 2026-11-11 §3C, "decides when a moment may show").
// Every paint goes through show(): the feature's switch, then notchyMayShow (never over a dictation; under Do Not
// Disturb only focus and meeting mode, which ARE the DND; no pop-up when Pop-ups is off). A pop-up folds itself after
// POPUP_MS. A click comes back through act(): what the notch itself answers (expand, close, the Agents tab) is here;
// everything that reaches the Mac (media keys, the calendar link, the timer, AirDrop) goes to the handler the native
// bridge registers (piece 1, src/main/notchy/), and is logged until it does.
//
// The clock and the paint are injected, so this runs under vitest (notchy-painter.test.ts). The dev fake source walks
// NOTCHY_SCENARIOS through the same door (startFake), so it obeys the same rules a real event does.
import { type FocusData, encodeNotchyView, notchyFeatureOn, notchyMayShow, readNotchySettings, NOTCHY_STATES, type NotchySettings, type NotchyView } from './notchy-view'
import { nextScenario, scenarioById } from './notchy-fake'
import { holdVerdict } from './notch-hold'
import { heldMomentOf, missedCardFrom, type HeldMoment } from './notchy-missed'
import { DEFAULT_FOCUS_MIN, DEFAULT_TIMER, focusNextLeg, focusStarted, leftOf, timerAfter, timerData, type FocusClock, type FocusMode, type TimerClock } from './notchy-timer'
import { bubbleCardState } from './notchy-bubbles'

/** How long a pop-up stays (owner allowed AirPods / charging / volume pop-ups "~2 s", spec §3F). */
export const POPUP_MS = 2_000
/**
 * The AirPods card's hold (owner, 2026-11-13: "spin for a max of like 5 or 6 seconds, not 10"): the Pro's 2.25 s lift-out,
 * then the turn for under 4 s. The card already pops the instant macOS moves the sound to them (the helper's `pop`, the
 * same millisecond as the volume event's transport turning bluetooth in his log) — the in-ear moment he described.
 */
export const AIRPODS_CARD_MS = 6_000

/**
 * A pop-up's hold. The charging drop runs ~3.1 s before the pill settles (charging.html: the morph at 1.92 s, the bloom
 * done ≈3.0 s), so it holds the mockup's ≈3 s of pill after that; everything else POPUP_MS. PURE.
 */
export function popupMsFor(v: NotchyView): number {
  if (v.screen === 'charging' && v.data.drop) return 6_000
  // The AirPods card (owner, 2026-11-13: "it does not spin… it just disappears as soon as the AirPods are to the left of
  // the case. Is there a way to have them spin until they are in your ears"): the 2 s pop-up ended inside the Pro's
  // 2.25 s lift-out. It now stays for the lift-out and one full 8 s turn. The Mac cannot tell when they are in his ears,
  // it pops when the sound switches to them; a click on the card keeps it, and its × or a click elsewhere closes it.
  if (v.screen === 'airpods' && v.state !== 'compact') return AIRPODS_CARD_MS
  return POPUP_MS
}

/** The clicks a Notchy screen sends (renderer notchy/types.ts NotchyAction, kept in step by notchy-painter.test.ts). */
export const NOTCHY_ACTIONS = [
  'expand', 'collapse', 'close', 'play-pause', 'next', 'previous', 'join', 'decline',
  'timer-pause', 'timer-close', 'timer-start', 'timer-repeat', 'timer-stop', 'timer-preset', 'focus-end', 'focus-toggle', 'focus-pause', 'later', 'show',
  // Focus v2 (timer-v2, 2026-11-13): Start from the set card, index = the ruler's minutes; which one says the mode.
  'focus-start', 'pomodoro-start',
  'airdrop-pick', 'airdrop-accept', 'airdrop-decline', 'shelf-open', 'missed-main', 'missed-other', 'broken-open', 'broken-fix', 'tab-home', 'notch-lock', 'calendar-allow',
  // Home's parts (spec §16) and the Spotify card's lyrics button (music-home-lyrics.html v6).
  'open-music', 'open-meeting', 'open-shelf', 'open-timer', 'open-focus', 'lyrics',
  // A click on the song: main opens the app playing it, and the card goes so the app is seen (owner, 2026-11-13).
  'open-player',
  // The song's bar dragged (owner, 2026-11-13): index = the second to play from. Main seeks the player.
  'seek',
  // Home's quick toggles (2026-11-14: AirDrop, Mute, Dark; Focus left the tile) reach the Mac (main).
  'open-airdrop', 'toggle-mute', 'toggle-dark',
  // The Today list (text = the words; index = the row) and the layout (text = the order "music,date,…" / 'all' | 'pages'): main saves them in Settings and repaints Home.
  'todo-add', 'todo-toggle', 'todo-remove', 'home-order', 'home-layout',
  // Home's Edit / Done (owner, 2026-11-13: "when I click on add or edit, I don't see anything" — and Edit, the page's own
  // state, left no line in his log): only logged, so a try says whether the click landed. text = 'on' | 'off'.
  'home-edit',
  // Home's music tile with nothing playing (2026-11-13): Play starts the app; Apple Music's playlists are listed on
  // ask and one is played by its index in main's list.
  'music-play', 'music-playlists', 'music-playlist',
  // The side bubbles (owner, 2026-11-14, shared/notchy-bubbles.ts): a click opens that thing's card, whatever is up.
  'bubble-focus', 'bubble-timer', 'bubble-music',
  // The music card's two extras (owner, 2026-11-14): Shuffle flips the player's shuffle; the Queue view asks main to read up next.
  'shuffle', 'music-queue',
] as const
export type NotchyActionName = (typeof NOTCHY_ACTIONS)[number]
export const isNotchyAction = (a: unknown): a is NotchyActionName => typeof a === 'string' && (NOTCHY_ACTIONS as readonly string[]).includes(a)

/** The open card a compact pill grows into on a click (the mockups' own pairs). Null: it has no bigger state. PURE. */
export function expandedStateOf(v: NotchyView): string | null {
  const pairs: Partial<Record<string, string>> = {
    'music.compact': 'expanded', 'airpods.compact': v.screen === 'airpods' && v.data.model === 'max' ? 'max' : 'pro',
    'meetings.soon': 'card', 'timer.running': 'expanded', 'focus.focus': 'expanded', 'focus.hover': 'expanded',
  }
  // A Pomodoro in its break opens as the break pill (white stroke, "Break"), the same card in its other leg.
  if (v.screen === 'focus' && v.data.phase === 'break' && (v.state === 'focus' || v.state === 'hover')) return 'break'
  return pairs[`${v.screen}.${v.state}`] ?? null
}

export interface PainterDeps {
  /** ms since 1970 (the timer's clock). */
  now?: () => number
  paint: (state: string) => void
  /** Hand the notch back to whatever rests there (main: broadcast 'idle', then the agents hub repaints). */
  rest: () => void
  settings: () => NotchySettings
  dictating: () => boolean
  dnd: () => boolean
  /**
   * May a moment the Mac raised by itself (a track, AirPods, a charger, a meeting) paint now? main answers with
   * notchy-moment.ts notchyMayShow — never over an open agents card, a notice or the clipboard drawer, never in Do Not
   * Disturb unless it is focus/meeting mode. Absent (tests, the dev walk): allowed. Publishing's review of 05755a58,
   * blocker 1 (2026-11-12): without it a track change closed the card the user was reading.
   */
  momentMayShow?: (view: NotchyView, popup: boolean) => boolean
  /** Home as it is now (notchy-moments.ts homeView, from main's feed): the Home tab and the way back. */
  home?: () => NotchyView | null
  /** Notchy's ONE Do Not Disturb (agentDnd): focus and meeting mode turn it on, and off when they end (spec §2 #13). */
  setDnd?: (on: boolean) => void
  setTimer: (fn: () => void, ms: number) => unknown
  clearTimer: (h: unknown) => void
  log: (msg: string, data?: Record<string, unknown>) => void
}

/** A focus shorter than this has nothing to report: no "what you missed" card (owner, 2026-11-13). */
export const MISSED_MIN_SECONDS = 60
/**
 * The running focus card shrinks to the small one after this (owner, 2026-11-13: "I would like that to be the pop-up as
 * soon as you click it, and then after 2 or 3 seconds it goes to the side").
 */
export const FOCUS_SHRINK_MS = 2500

export function createNotchyPainter(d: PainterDeps) {
  let shown: NotchyView | null = null
  // What a pop-up came down over (a card he had open, with its hold): the fold puts it back instead of 'idle'. Owner,
  // 2026-11-13: "you're adjusting your volume… it just shows you your volume thing, but then it never goes back".
  let under: { view: NotchyView; held: boolean; locked: boolean; autoLocked: boolean } | null = null
  // True only while a pop-up is being painted, so main can tell a pop-up from a card (paintingPopup).
  let poppingUp = false
  let popupTimer: unknown = null
  let fakeTimer: unknown = null
  let fakeAt: string | null = null
  let reach: ((a: NotchyActionName, view: NotchyView, index?: number, text?: string) => void) | null = null
  // The timer (notchy-timer.ts): one at a time; its end is the one setTimeout.
  let timer: TimerClock | null = null
  // The last Home shown: the way back when main has no fresher one (the dev walk, e2e).
  let lastHome: NotchyView | null = null
  // The open notch's hold (shared/notch-hold.ts, the agents notch's ONE rule — owner's first live try, 2026-11-13: "any
  // click on a Notchy card kept the notch open… I had to go to Agents to close it"): what he clicked open, or clicked in,
  // stays until a click elsewhere or Esc; the lock keeps it through anything. Memory only, like the agents lock.
  let heldByClick = false
  let locked = false
  // The lock the lyrics put on (2026-11-15): opening lyrics locks the notch open like the lock button; leaving the lyrics
  // lets go of it — only of this one, never of a lock he set himself.
  let autoLocked = false
  let timerEnd: unknown = null
  const now = (): number => (d.now ? d.now() : Date.now())

  const stopPopup = (): void => { if (popupTimer !== null) { d.clearTimer(popupTimer); popupTimer = null } }

  /**
   * `sample`: the dev walk and e2e draw the volume screen as a picture, holding no key back, so "Replace Apple's volume
   * pop-up" (which governs the key helper) does not keep it off the notch; its feature switch still does.
   */
  function show(view: NotchyView, o: { popup?: boolean; holdMs?: number; sample?: boolean; auto?: boolean } = {}): boolean {
    const s = d.settings()
    if (!notchyFeatureOn(o.sample ? { ...s, replaceVolumeHud: true } : s, view.screen)) return false
    if (!notchyMayShow({ screen: view.screen, dictating: d.dictating(), dnd: d.dnd(), popup: !!o.popup, popupsOn: s.popups, opened: !o.popup && !o.auto })) {
      // Held by Do Not Disturb during focus or meeting mode: it goes on the end card (what you missed), not lost.
      if (d.dnd() && (focus || meeting || quickSince !== null) && o.auto) { const h = heldMomentOf(view, now()); if (h) heldMoments.push(h) }
      d.log('Notchy view held back', { screen: view.screen, state: view.state, dictating: d.dictating(), dnd: d.dnd(), popup: !!o.popup })
      return false
    }
    // `auto`: the Mac raised it, nobody clicked. It waits for a notch at rest (dropped, never queued).
    if (o.auto && d.momentMayShow && !d.momentMayShow(view, !!o.popup)) {
      d.log('Notchy moment held back', { screen: view.screen, state: view.state, popup: !!o.popup })
      return false
    }
    // A pop-up over an open card remembers it (and keeps remembering through a run of key presses); anything else that
    // paints replaces what was there for good.
    const wasShown = shown
    if (o.popup) { if (shown && popupTimer === null) under = { view: shown, held: heldByClick, locked, autoLocked } }
    else under = null
    stopPopup()
    // One line per new screen or state (a lyrics line or a clock tick repaints the same one): what he was shown, for the log.
    if (!shown || shown.screen !== view.screen || shown.state !== view.state) d.log('Notchy shown', { screen: view.screen, state: view.state, by: o.popup ? 'popup' : o.auto ? 'mac' : o.sample ? 'sample' : 'click' })
    if (view.screen === 'home') lastHome = view
    // Raised by the Mac or the dev walk (auto, sample, a pop-up): not his. Anything else came from a click on the notch.
    heldByClick = !(o.auto || o.sample || o.popup)
    if (!heldByClick) locked = false
    const lyricsUp = view.screen === 'music' && view.state === 'lyrics'
    // Only when the lyrics COME UP. 2026-11-16 (owner: "when you click on the lock, nothing happens"): main repaints the
    // lyrics card at every line (notchyFollowLyrics), and each repaint put the lock back on — his unlock lasted until
    // the next line, so the lock looked dead.
    const lyricsWereUp = wasShown?.screen === 'music' && wasShown.state === 'lyrics'
    if (lyricsUp && !lyricsWereUp && heldByClick && !locked) { locked = true; autoLocked = true }
    else if (!lyricsUp && autoLocked) locked = false
    if (!locked || !lyricsUp) autoLocked = false
    const v0 = locked ? { ...view, locked: true as const } : (({ locked: _l, ...rest }) => rest as NotchyView)(view as NotchyView & { locked?: true })
    shown = s.reduceAnimation ? { ...v0, reduce: true } : (({ reduce: _r, ...rest }) => rest as NotchyView)(v0)
    const hold = o.holdMs ?? (o.popup ? popupMsFor(view) : 0)
    poppingUp = !!o.popup && hold > 0
    try { d.paint(encodeNotchyView(shown)) } finally { poppingUp = false }
    if (hold > 0) popupTimer = d.setTimer(() => {
      popupTimer = null
      const back = under
      under = null
      if (!back) { clear(); return }
      show(back.view)
      heldByClick = back.held
      if (back.locked) locked = true
      if (back.autoLocked) autoLocked = true
    }, hold)
    return true
  }

  function clear(): void {
    stopPopup()
    under = null
    if (!shown) return
    shown = null
    locked = false
    autoLocked = false
    heldByClick = false
    // While a focus runs, a card closing goes back to the small focus, not to an empty notch.
    if (focus && showFocusRest()) return
    d.rest()
  }

  /**
   * A click somewhere other than the notch, or Esc (main's onGlobalInput / Esc handler): the shared hold rule decides.
   * Clicked open → it closes; locked → it stays; came by itself (a pop-up) → it goes too, a click elsewhere is a "not now".
   */
  function closeFrom(cause: 'outside' | 'esc'): boolean {
    if (!shown) return false
    // The small running focus is the notch at rest while focus runs: a click elsewhere never takes it away.
    if (shown.screen === 'focus' && shown.state === 'focus' && focus) return false
    const verdict = holdVerdict({ surface: 'card', openedBy: heldByClick ? 'click' : 'self', locked, cause })
    if (verdict === 'keep' || verdict === 'list') return false
    d.log('Notchy closed', { cause, screen: shown.screen, state: shown.state })
    clear()
    return true
  }

  /**
   * Something else took the notch (main's broadcast of any state that is not Notchy's: a dictation, the clipboard
   * drawer, a notice, an agents card): what Notchy showed is gone, and its pop-up timer is cancelled so its fold can
   * never send 'idle' over the newer paint (Publishing's review of 05755a58, blocker 1, 2026-11-12).
   */
  function yieldNotch(): void {
    stopPopup()
    under = null
    shown = null
  }
  const dictationStarted = yieldNotch

  /** What is up now with its holds, for the way back after a dictation (shared/return-after-dictation.ts). */
  function snapshot(): { view: NotchyView; held: boolean; locked: boolean; autoLocked: boolean; popup: boolean } | null {
    if (!shown) return null
    const { locked: _l, reduce: _r, ...view } = shown as NotchyView & { locked?: true; reduce?: true }
    return { view: view as NotchyView, held: heldByClick, locked, autoLocked, popup: popupTimer !== null }
  }

  /** Back after a dictation: shown as he left it, with its hold and lock (the lyrics' own lock included). */
  function restore(b: { view: NotchyView; held: boolean; locked: boolean; autoLocked: boolean }): boolean {
    if (!show(b.view)) return false
    heldByClick = b.held
    if (b.locked && !locked) { locked = true; autoLocked = b.autoLocked; if (shown) { shown = { ...shown, locked: true }; d.paint(encodeNotchyView(shown)) } }
    else if (b.locked) autoLocked = b.autoLocked
    return true
  }

  /** `text`: the words of a new Today line, or Home's order / layout (Home v2); never logged. */
  function act(action: unknown, index?: number, text?: string): void {
    if (!isNotchyAction(action)) { d.log('Notchy action refused', { action: String(action).slice(0, 40) }); return }
    // A side bubble (shared/notchy-bubbles.ts): it hangs beside whatever is up — an agents card, the list, another Notchy
    // card — so it needs no Notchy view under it. Its card opens as a click opens any card: his, until a click elsewhere.
    if (action === 'bubble-focus' || action === 'bubble-timer' || action === 'bubble-music') { openBubble(action); return }
    const v = shown
    if (!v) return
    heldByClick = true
    // Home's Focus toggle (owner, 2026-11-13: "an easy focus mode toggle that just automatically puts you in focus mode"):
    // the ONE quick focus, the same as the agents moon (toggleFocus: DND on with no clock; off ends whatever focus runs,
    // with its end card). From Home, Home stays up and redraws with the toggle lit from focusOn().
    if (action === 'focus-toggle' && v.screen === 'home') {
      toggleFocus()
      // The end card took the notch (something waited): it stays. Else Home is redrawn with the toggle's new state.
      if (shown !== v) return
      const h = d.home?.() ?? lastHome
      if (h) show(h)
      return
    }
    if (action === 'notch-lock') {
      locked = !locked
      // His press makes the lock his: leaving the lyrics no longer lets it go.
      autoLocked = false
      d.log('Notchy lock', { on: locked, screen: v.screen })
      shown = locked ? { ...v, locked: true } : (({ locked: _l, ...rest }) => rest as NotchyView)(v as NotchyView & { locked?: true })
      d.paint(encodeNotchyView(shown))
      return
    }
    // To Agents in one move (owner's third try, 2026-11-13: "it opens up super weirdly, it glitches in"): the list
    // replaces the card directly — no 'idle' painted between them (that folded the notch shut and grew it again).
    // Home is the way back (spec §16: no back buttons): the pill's Home, from any card.
    if (action === 'tab-home') { const h = d.home?.() ?? lastHome; if (h) show(h); return }
    const opened = openFromHome(action, v)
    // Home's song opens the card; main reads the player's shuffle and queue for it (it answers with a repaint).
    if (opened) { show(opened); if (action === 'open-music') reach?.('music-queue', opened); return }
    if (action === 'expand') {
      const st = expandedStateOf(v)
      if (st && (NOTCHY_STATES[v.screen] as readonly string[]).includes(st)) show({ ...v, state: st, home: true } as NotchyView)
      return
    }
    if (v.screen === 'timer' && timerAction(action, v, index)) return
    if (focusAction(action, v, index)) return
    // Join: the link opens (the native bridge) AND meeting mode starts (spec §2 #9: music paused, DND, pings held).
    if (action === 'join') {
      const m = v.screen === 'meetings' ? v.data : v.screen === 'home' ? v.data.meeting : undefined
      reach?.(action, v, index)
      if (m) startMeetingMode(m.title, m.endsAt)
      return
    }
    if (action === 'open-timer' && v.screen === 'home' && !v.data.timer) { show({ screen: 'timer', state: 'set', data: timerData(timer ?? DEFAULT_TIMER, now()), home: true }); return }
    // No focus running: the set card (the ruler, Focus | Pomodoro, the picks), as the timer's; Start begins it.
    if (action === 'open-focus' && v.screen === 'home' && !v.data.focus) { show({ screen: 'focus', state: 'set', data: focusSetData('focus'), home: true }); return }
    if (action === 'collapse' || action === 'close' || action === 'later' || action === 'timer-close') {
      // An ✕ or Later on the card while locked: the notch stays open, on Home (the shared rule's 'list').
      if (locked && !autoLocked && action !== 'later') { const h = d.home?.() ?? lastHome; if (h) show(h); return }
      if (reach && action !== 'collapse' && action !== 'close') reach(action, v, index)
      clear()
      return
    }
    d.log('Notchy action', { action, screen: v.screen, state: v.state, index })
    reach?.(action, v, index, text)
  }

  /** A side bubble's card: the running focus (its break pill in a Pomodoro break), the running timer, the song. */
  function openBubble(action: 'bubble-focus' | 'bubble-timer' | 'bubble-music'): void {
    d.log('Notchy bubble', { action })
    if (action === 'bubble-focus') {
      const f = focusData()
      if (f) show({ ...bubbleCardState('focus', { brk: f.phase === 'break' }), data: f, home: true } as NotchyView)
      return
    }
    if (action === 'bubble-timer') {
      if (timer && timer.endsAt !== null) show({ ...bubbleCardState('timer', {}), data: timerData(timer, now()), home: true } as NotchyView)
      return
    }
    const h = d.home?.()
    const m = h?.screen === 'home' ? h.data.music : undefined
    if (m) show({ ...bubbleCardState('music', { spotify: m.source === 'spotify' }), data: m, home: true } as NotchyView)
  }

  /**
   * A part of Home opening its own card (spec §16), or Spotify's lyrics button: the card to show, or null. The card
   * keeps the pill (`home`), whose Home is the way back.
   */
  function openFromHome(action: NotchyActionName, v: NotchyView): NotchyView | null {
    if (action === 'lyrics' && v.screen === 'music') return { ...v, state: v.state === 'lyrics' ? 'spotify' : 'lyrics' }
    // Home's own player (the Spotify card on Home) has the lyrics button too (owner, 2026-11-13: "I should see the
    // lyrics"): it opens the song's card straight into its lyrics, with the pill back to Home.
    if (action === 'lyrics' && v.screen === 'home' && v.data.music?.lyrics) return { screen: 'music', state: 'lyrics', data: v.data.music, home: true }
    if (v.screen !== 'home') return null
    const h = v.data
    if (action === 'open-music' && h.music) return { screen: 'music', state: h.music.source === 'spotify' ? 'spotify' : 'expanded', data: h.music, home: true }
    if (action === 'open-meeting' && h.meeting) return { screen: 'meetings', state: h.meeting.mins <= 0 ? 'now' : 'card', data: h.meeting, home: true }
    if (action === 'open-shelf' && h.shelf?.length) return { screen: 'airdrop', state: 'shelf', data: { file: h.shelf[0], shelf: h.shelf }, home: true }
    if (action === 'open-timer' && h.timer) return { screen: 'timer', state: 'expanded', data: h.timer, home: true }
    if (action === 'open-focus' && h.focus) return { screen: 'focus', state: 'expanded', data: h.focus, home: true }
    return null
  }

  /** The timer's own clicks, answered here (the clock is main's). True when it was one. */
  function timerAction(action: NotchyActionName, v: NotchyView, index?: number): boolean {
    if (v.screen !== 'timer') return false
    if (action === 'timer-close' || action === 'timer-stop') { stopTimer(); timer = null; clear(); return true }
    if (action !== 'timer-start' && action !== 'timer-repeat' && action !== 'timer-pause' && action !== 'timer-preset') return false
    const base: TimerClock = timer ?? { ...DEFAULT_TIMER, label: v.data.label, total: v.data.total, left: v.data.remaining }
    const next = timerAfter(base, action, now(), index)
    if (!next) return true
    timer = next
    armTimer()
    const state = action === 'timer-preset' ? 'set' : v.state === 'running' ? 'running' : 'expanded'
    show({ ...v, state, data: timerData(next, now()) } as NotchyView)
    return true
  }
  function stopTimer(): void { if (timerEnd !== null) { d.clearTimer(timerEnd); timerEnd = null } }
  function armTimer(): void {
    stopTimer()
    if (!timer || timer.endsAt === null) return
    timerEnd = d.setTimer(() => {
      timerEnd = null
      if (!timer) return
      const t = timer
      timer = { ...t, endsAt: null, left: 0 }
      // Done comes down even when something else is up; a dictation or DND holds it back (the one door).
      show({ screen: 'timer', state: 'done', data: { ...timerData(t, now()), remaining: 0 } })
    }, Math.max(0, leftOf(timer, now()) * 1000))
  }

  // ── Focus and meeting mode (spec §2 #8, #9, #13): Notchy's ONE Do Not Disturb while they run ──
  let focus: FocusClock | null = null
  let focusStartedAt = 0
  let heldMoments: HeldMoment[] = []
  let focusEnd: unknown = null
  /**
   * The quick focus toggle (owner, 2026-11-13: "an easy focus mode toggle that just automatically puts you in focus mode",
   * and it must be "the same focus mode that will be in agents"): the agents moon and Home's Focus toggle both land here.
   * No clock: DND on until he turns it off. When it started, so the end card counts only what came after.
   */
  let quickSince: number | null = null
  const FOCUS_HELD = { held: 0, ends: '' }
  const clockOf = (ms: number): string => { const t = new Date(ms); return `${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}` }
  const focusData = (): FocusData | null => focus ? { total: focus.total, remaining: leftOf(focus, now()), paused: focus.endsAt === null, held: FOCUS_HELD.held, ends: focus.endsAt ? clockOf(focus.endsAt) : FOCUS_HELD.ends, mode: focus.mode, phase: focus.phase } : null
  /** The set card's data: the ruler at 25 (DEFAULT_FOCUS_MIN) in the mode asked for; nothing runs yet. */
  const focusSetData = (mode: FocusMode): FocusData => ({ total: DEFAULT_FOCUS_MIN * 60, remaining: DEFAULT_FOCUS_MIN * 60, held: 0, ends: '', mode })
  /** The running pill's state for the leg that runs: a Pomodoro's break is its own frame. */
  const focusRunState = (): 'expanded' | 'break' => (focus?.phase === 'break' ? 'break' : 'expanded')
  /**
   * Start a focus session: DND on. From a voice command (`card` unset) the compact moon and countdown; from the set
   * card's Start (timer-v2) the card morphs into the running pill, keeping its Home pill.
   */
  function startFocus(minutes = DEFAULT_FOCUS_MIN, mode: FocusMode = 'focus', o: { card?: boolean; home?: boolean; /** Home v2's toggle: start it and leave what is up alone. */ quiet?: boolean } = {}): void {
    const f0 = focusStarted(minutes, mode, now())
    if (!f0) return
    focus = f0
    // A timed focus started from inside a quick one keeps counting from when the quiet began.
    focusStartedAt = quickSince ?? now()
    if (quickSince === null) heldMoments = []
    quickSince = null
    d.setDnd?.(true)
    armFocus()
    if (o.quiet) return
    const f = focusData()
    // Started from anywhere (the set card's Start, a voice command): the big running card first, then the small one.
    if (f) show({ screen: 'focus', state: focusRunState(), data: f, ...(o.home || o.card ? { home: true as const } : {}) })
    armShrink()
  }
  let shrinkTimer: unknown = null
  function armShrink(): void {
    if (shrinkTimer !== null) d.clearTimer(shrinkTimer)
    shrinkTimer = d.setTimer(() => {
      shrinkTimer = null
      // Only the big card he was just shown, and never while he locked the notch open on it.
      if (!focus || locked || shown?.screen !== 'focus' || (shown.state !== 'expanded' && shown.state !== 'break')) return
      showFocusRest()
    }, FOCUS_SHRINK_MS)
  }
  /** The small running focus (FocusMini.tsx), or null when no timed focus runs: the notch's resting form meanwhile. */
  function focusRest(): NotchyView | null {
    const f = focusData()
    return f ? { screen: 'focus', state: 'focus', data: f } : null
  }
  /** Put the small focus up as the notch's resting form: nobody clicked it, so it is not "his" card. */
  function showFocusRest(): boolean {
    const v = focusRest()
    if (!v) return false
    const ok = show(v)
    if (ok) heldByClick = false
    return ok
  }
  function armFocus(): void {
    if (focusEnd !== null) { d.clearTimer(focusEnd); focusEnd = null }
    if (!focus || focus.endsAt === null) return
    focusEnd = d.setTimer(() => {
      focusEnd = null
      if (!focus) return
      // A Pomodoro rolls into its next leg (work → 5-minute break → work…) until ✕ ends it; DND stays on through the
      // break — the simplest Apple-like reading of the design's loop, which never lets the pings through mid-session.
      const next = focusNextLeg(focus, now())
      if (!next) { endFocus(); return }
      focus = next
      armFocus()
      const f = focusData()
      if (!f) return
      // Whatever focus frame is up follows the leg: the running pill flips to Break and back; the compact just recounts.
      if (shown?.screen === 'focus' && (shown.state === 'expanded' || shown.state === 'break')) show({ ...shown, state: focusRunState(), data: f } as NotchyView)
      else if (shown?.screen === 'focus') show({ ...shown, data: f } as NotchyView)
    }, Math.max(0, leftOf(focus, now()) * 1000))
  }
  /** Focus ends (its time, or "End early"): DND off; what waited is the agents hub's to repaint (spec §2 #13). */
  function endFocus(): void {
    if (focusEnd !== null) { d.clearTimer(focusEnd); focusEnd = null }
    if (shrinkTimer !== null) { d.clearTimer(shrinkTimer); shrinkTimer = null }
    if (!focus && quickSince !== null) { endQuickFocus(); return }
    if (!focus) return
    const f = focus
    focus = null
    d.setDnd?.(false)
    // How long he was in it: a Pomodoro's legs add up to the wall clock since Start; a plain focus is its spent time.
    const ended = endCard(f.mode === 'pomodoro' ? (now() - focusStartedAt) / 1000 : f.total - leftOf(f, now()), focusStartedAt)
    if (ended) show({ screen: 'focus', state: 'ended', data: { total: f.total, remaining: 0, held: 0, ends: '', ended } })
    else if (shown?.screen === 'focus') clear()
  }
  /** The end card from what waited since `since` (agents and held moments), or null; the held list starts over. */
  function endCard(seconds: number, since: number): import('./notchy-view').MissedCard | null {
    // Owner, 2026-11-13: "you just click focus mode and then you remove it a second later, and it just shows the 3 agents
    // as the thing that you missed". Under a minute, nothing could have been missed: no card.
    if (seconds < MISSED_MIN_SECONDS) { heldMoments = []; return null }
    const card = missedCardFrom({ minutes: seconds / 60, agents: null, held: heldMoments })
    heldMoments = []
    return card
  }
  /** The moon / Home's Focus toggle: on starts the quiet with no clock; off ends whatever focus runs, with its end card. */
  function toggleFocus(): void {
    if (focus || quickSince !== null) { endFocus(); return }
    if (meeting) { endMeetingMode(); return }
    if (d.dnd()) { d.setDnd?.(false); return } // DND left on by an older build: just off, nothing was counted
    quickSince = now()
    heldMoments = []
    d.setDnd?.(true)
    d.log('Notchy quick focus on')
  }
  function endQuickFocus(): void {
    const since = quickSince
    quickSince = null
    d.setDnd?.(false)
    if (since === null) return
    const ended = endCard((now() - since) / 1000, since)
    d.log('Notchy quick focus off', { seconds: Math.round((now() - since) / 1000), card: !!ended })
    if (ended) show({ screen: 'focus', state: 'ended', data: { total: Math.round((now() - since) / 1000), remaining: 0, held: 0, ends: '', ended } })
  }
  /** Focus on in any form (a timed one, a Pomodoro, the quick toggle): Home's Focus toggle reads it. */
  const focusOn = (): boolean => focus !== null || quickSince !== null

  function focusAction(action: NotchyActionName, v: NotchyView, index?: number): boolean {
    if (action === 'focus-end') { endFocus(); return true }
    // Home's Focus toggle: the same quick focus as the agents moon.
    if (action === 'focus-toggle') { toggleFocus(); return true }
    // Start from the set card (timer-v2): index is the ruler's minutes, the action name the mode.
    if (action === 'focus-start' || action === 'pomodoro-start') {
      if (focus) return true
      startFocus(index, action === 'pomodoro-start' ? 'pomodoro' : 'focus', { card: true, home: !!v.home })
      return true
    }
    if (action === 'focus-pause' && focus) {
      const next = timerAfter(focus, 'timer-pause', now())
      if (next) { focus = { ...focus, ...next }; armFocus() }
      const f = focusData()
      if (f && shown?.screen === 'focus') show({ ...shown, data: f } as NotchyView)
      return true
    }
    return false
  }

  let meeting: { title: string; endsAt?: number; timer: unknown; startedAt: number } | null = null
  /** Join pressed: meeting mode — DND on, the compact call pill until the meeting ends. */
  function startMeetingMode(title: string, endsAt?: number): void {
    if (meeting) d.clearTimer(meeting.timer)
    d.setDnd?.(true)
    const ms = endsAt ? Math.max(60_000, endsAt - now()) : 60 * 60_000
    heldMoments = []
    meeting = { title, endsAt, timer: d.setTimer(() => endMeetingMode(), ms), startedAt: now() }
    show({ screen: 'meetingmode', state: 'joining', data: { meeting: title, held: 0, until: endsAt ? clockOf(endsAt) : '' } })
  }
  function endMeetingMode(): void {
    if (!meeting) return
    const m = meeting
    d.clearTimer(m.timer)
    meeting = null
    d.setDnd?.(false)
    const ended = endCard((now() - m.startedAt) / 1000, m.startedAt)
    if (ended) show({ screen: 'meetingmode', state: 'after', data: { meeting: m.title, held: 0, until: '', ended } })
    else if (shown?.screen === 'meetingmode') clear()
  }

  /** Start a timer from outside (a voice command, the Home card): the running pill. */
  function startTimer(minutes: number, label = 'Timer'): void {
    const set = timerAfter({ ...DEFAULT_TIMER, label }, 'timer-preset', now(), minutes)
    if (!set) return
    timer = timerAfter(set, 'timer-start', now())
    armTimer()
    if (timer) show({ screen: 'timer', state: 'running', data: timerData(timer, now()) })
  }

  /** The native bridge (piece 1) takes the actions that reach the Mac: media keys, Join, the timer, AirDrop. */
  function onAction(fn: (a: NotchyActionName, view: NotchyView, index?: number, text?: string) => void): void { reach = fn }

  /**
   * The dev walk (NOTCHY_NOTCHY_FAKE): `1` walks every scenario, `<screen>` walks that screen's states, `<screen>.<state>`
   * holds one. Through show(), so a dictation or DND holds it back like a real event; a held-back step just waits for
   * the next tick.
   */
  function startFake(spec: string): void {
    stopFake()
    const only = spec !== '1' && spec !== 'true' ? spec : null
    const one = only && only.includes('.') ? scenarioById(only) : null
    const step = (): void => {
      let s = one ?? nextScenario(fakeAt)
      if (!one && only) { for (let i = 0; i < 64 && !s.id.startsWith(only + '.'); i++) s = nextScenario(s.id) }
      fakeAt = s.id
      show(s.view, { sample: true })
      fakeTimer = d.setTimer(step, one ? 5_000 : s.holdMs)
    }
    step()
  }
  function stopFake(): void { if (fakeTimer !== null) { d.clearTimer(fakeTimer); fakeTimer = null } }

  /** The timer as Home shows it when nothing else is live: the one running, or a fresh one ready to set. */
  const timerNow = (): ReturnType<typeof timerData> => timerData(timer ?? DEFAULT_TIMER, now())

  return { /** The clocks as they are (the side bubbles' rings, shared/notchy-bubbles.ts). */ clocks: (): { timer: TimerClock | null; focus: FocusClock | null } => ({ timer, focus }), paintingPopup: (): boolean => poppingUp, show, clear, closeFrom, act, dictationStarted, yieldNotch, snapshot, restore, onAction, startFake, stopFake, startTimer, timerNow, startFocus, endFocus, toggleFocus, focusOn, focusRest, showFocusRest, focusNow: focusData, startMeetingMode, endMeetingMode, shown: (): NotchyView | null => shown }
}

export type NotchyPainter = ReturnType<typeof createNotchyPainter>

export { readNotchySettings }
