// Side bubbles (owner, 2026-11-14, look C of .claude/notch-looks/droppy-2026-11-13/set1-C-*.png, then "Yes, build
// them"): when several Notchy things are live at once, the notch shows one of them and each other one gets a small round
// black bubble beside it — "every time they're playing music and you're maybe doing something else and you don't want
// your music to show everywhere, you can just have the album cover on the side".
//
// The rules, decided (docs/engineering/notch.md, "Side bubbles"):
//   - Two at most, one per side. LEFT: a running focus (purple ring, the moon; white in a Pomodoro break) or else a
//     running timer (its own orange ring and glyph). RIGHT: the song playing (its art in a circle).
//   - A bubble shows only when its thing is live AND the notch's main view is showing something else. Home shows every
//     live thing as a tile already, so nothing hangs beside Home (closest to the mock-up, which has none there).
//   - Never during a dictation, never with Notchy off, never at idle with nothing live.
//   - 34 pt black circles, 8 pt from the island's side, on the closed notch's or pill's row; they stay on that row
//     beside an open card (set1-C-open.png).
//
// Main owns the clocks and now-playing (notchy-painter.ts, notchy-moments.ts) and sends `NotchyLive`; the renderer
// (notchy/NotchyBubbles.tsx) decides with `notchyBubbles` against what it shows. PURE; notchy-bubbles.test.ts.
import { type MusicData, type NotchyScreen, type NotchySettings } from './notchy-view'
import type { FocusClock, TimerClock } from './notchy-timer'

/** A clock as the bubble draws it: `endsAt` while running (ms since 1970), else the seconds `left` (paused). */
export interface LiveClock { total: number; left: number; endsAt: number | null }

/** What is live right now, as main knows it. Sent on the `indicator:notchy-live` channel when it changes. */
export interface NotchyLive {
  /** Settings → Notch → Notchy (`readNotchySettings(...).enabled`); off: no bubble, ever. */
  enabled: boolean
  /** Settings → Notchy, "Reduce animation": no scale-in, no ring motion. */
  reduce: boolean
  /** A timed focus or Pomodoro (the quick focus toggle has no clock, so no ring). `brk`: a Pomodoro break (white). */
  focus: (LiveClock & { brk: boolean }) | null
  /** A timer while it runs (a paused or finished one is not "running"; Home drops a paused one too). */
  timer: LiveClock | null
  /** The song playing: its art (absent → the drawn cover, as Notchy draws music without art). */
  music: { title: string; artist: string; art?: string; /** A browser or video, not a music app: no art → a play glyph. */ browser?: boolean } | null
}

export const NO_LIVE: NotchyLive = { enabled: false, reduce: false, focus: null, timer: null, music: null }

/** Main's state, as the bubbles need it. PURE. */
export function notchyLiveOf(o: { settings: NotchySettings; focus: FocusClock | null; timer: TimerClock | null; music: MusicData | null; other?: { art?: string } | null }): NotchyLive {
  const s = o.settings
  const f = o.focus
  const t = o.timer
  return {
    enabled: s.enabled,
    reduce: s.reduceAnimation,
    focus: f && s.features.focus ? { total: f.total, left: f.left, endsAt: f.endsAt, brk: f.phase === 'break' } : null,
    timer: t && s.features.timer && t.endsAt !== null ? { total: t.total, left: t.left, endsAt: t.endsAt } : null,
    // The music app's song while it plays; else a browser or video playing (2026-11-15: the bubble vanished when YouTube
    // played) — its artwork if MediaRemote gave any, else a neutral play glyph. Nothing playing: no bubble.
    music: !s.features.music ? null
      : o.music && o.music.playing ? { title: o.music.title, artist: o.music.artist, ...(o.music.art ? { art: o.music.art } : {}) }
      : o.other ? { title: '', artist: '', browser: true, ...(o.other.art ? { art: o.other.art } : {}) }
      : null,
  }
}

/** A short key that changes only when what is drawn would: main sends only on a change (art by its length, not its bytes). PURE. */
export function liveKey(l: NotchyLive): string {
  const c = (k: LiveClock | null): string => (k ? `${k.total}/${k.endsAt ?? `p${k.left}`}` : '-')
  return [l.enabled ? 1 : 0, l.reduce ? 1 : 0, c(l.focus), l.focus?.brk ? 'b' : '', c(l.timer), l.music ? `${l.music.title}\u0000${l.music.artist}\u0000${l.music.art?.length ?? 0}${l.music.browser ? '\u0000b' : ''}` : '-'].join('|')
}

/** The renderer's states a bubble never shows over: a dictation from the press to its result (spec §2, "Covering a dictation"). */
export const BUBBLE_HIDDEN_STATES: ReadonlySet<string> = new Set(['recording', 'handsfree', 'stopping', 'processing', 'landing', 'pasting', 'done', 'doneCheck', 'raw', 'clipboard', 'copied', 'error', 'noVoice'])

export type LeftBubble = 'focus' | 'timer'
export type RightBubble = 'music'
export interface Bubbles { left: LeftBubble | null; right: RightBubble | null }
export const NO_BUBBLES: Bubbles = { left: null, right: null }

/**
 * Which bubbles show. `showing`: the Notchy screen the notch's main view is drawing, or null for anything else (an agents
 * card or the list, the rings, a notice, the bare notch). `state`: the indicator's own state (a dictation hides them). PURE.
 */
export function notchyBubbles(o: { live: NotchyLive | null; showing: NotchyScreen | null; state: string }): Bubbles {
  const l = o.live
  if (!l || !l.enabled) return NO_BUBBLES
  if (BUBBLE_HIDDEN_STATES.has(o.state)) return NO_BUBBLES
  // Home is the dashboard of every live thing (its player, its Timer & Focus tiles): a bubble beside it says it twice.
  if (o.showing === 'home') return NO_BUBBLES
  const left: LeftBubble | null = l.focus && o.showing !== 'focus' ? 'focus' : l.timer && o.showing !== 'timer' ? 'timer' : null
  const right: RightBubble | null = l.music && o.showing !== 'music' ? 'music' : null
  return { left, right }
}

/** Seconds left on a live clock now. PURE. */
export const leftNow = (c: LiveClock, now: number): number => (c.endsAt !== null ? Math.max(0, (c.endsAt - now) / 1000) : Math.max(0, c.left))
/** The ring's fraction left, 0–1. PURE. */
export const ringFraction = (c: LiveClock, now: number): number => Math.max(0, Math.min(1, leftNow(c, now) / Math.max(1, c.total)))

/** A click on a bubble: the action main answers by opening that thing's card (notchy-painter.ts act). */
export const BUBBLE_ACTION = { focus: 'bubble-focus', timer: 'bubble-timer', music: 'bubble-music' } as const

/** The look (owner's rules, 2026-11-14). */
export const BUBBLE_SIZE = 34
export const BUBBLE_GAP = 8

/**
 * Where the bubbles sit: `anchor` is the island's left and right edges on screen now (the closed notch, the pill, or the
 * open card); the row is the closed notch's (its band, from y 0) or the floating pill's. A notched Mac's band is shorter
 * than a bubble, so the bubble starts at the top edge rather than above it. PURE.
 */
/**
 * A bubble's size: on the floating pill it is the pill's height less 4 (38 → 34), so it grows with Settings → Notch →
 * "Notch height" (owner, 2026-11-14: "If you grow the notch, it should also grow"); under a hardware notch it stays 34.
 */
export function bubbleSize(o: { pillTop: number | null; bandHeight: number }): number {
  // 2026-11-14, rings-separated look C (owner: "Yours left, theirs right"): under a hardware notch too the bubble is the
  // band less 4 (33 → 29), so the agent ring bubbles and Notchy's sit on the band's row at one size, as the mock-up draws.
  return o.pillTop !== null ? Math.max(BUBBLE_SIZE, Math.round(o.bandHeight - 4)) : Math.max(20, Math.round(o.bandHeight - 4))
}

export function bubblePlaces(o: { anchor: { left: number; right: number }; pillTop: number | null; bandHeight: number }): { top: number; left: number; right: number; size: number } {
  // The pill's row is the band (its height follows Settings → Notch → "Notch height", 2026-11-14).
  const size = bubbleSize(o)
  const centre = o.pillTop !== null ? o.pillTop + o.bandHeight / 2 : o.bandHeight / 2
  const top = Math.max(0, Math.round(centre - size / 2))
  return { top, left: Math.round(o.anchor.left - BUBBLE_GAP - size), right: Math.round(o.anchor.right + BUBBLE_GAP), size }
}

/** The card a bubble opens (notchy-painter.ts): focus → the running focus card, timer → its card, music → the player. */
export function bubbleCardState(kind: LeftBubble | RightBubble, o: { brk?: boolean; spotify?: boolean }): { screen: NotchyScreen; state: string } {
  if (kind === 'focus') return { screen: 'focus', state: o.brk ? 'break' : 'expanded' }
  if (kind === 'timer') return { screen: 'timer', state: 'expanded' }
  return { screen: 'music', state: o.spotify ? 'spotify' : 'expanded' }
}
