// From what the Mac says to what the notch shows (spec 2026-11-11 §3C): one helper event (shared/notchy-events.ts,
// piece 1), with the state before it, becomes a Notchy view (shared/notchy-view.ts) and whether it is a pop-up — or
// nothing. Main hands the result to the one door (notchy-painter.ts show), which still decides whether it may show
// (a dictation, Do Not Disturb, the Settings switches).
//
// What comes down by itself, and why:
// - Charging: the charger going in (the ring drop), the battery full on it, the battery crossing 20% off it. Not every
//   percent: a pop-up per point is the battery-drain kind of noise the spec's anti-goals name.
// - AirPods: when the bridge marks the event `pop` (a reconnect, or the sound moving to them). A battery tick is not.
// - Volume / brightness: only when the key helper held the key back for Notchy's HUD (a `hudKey` just before), so a
//   volume moved by another app never drops the HUD.
// - A meeting: never a pop-up here; its compact pill is the open notch's (Home) — a drop for "starts in 1 min" is
//   left for later, with the owner's "never interrupt" rule in mind.
//
// Pictures: `image` events are cached by main as data: URLs (`images`); the AirPods card takes them by the role at
// the end of their key (`…:left`, `…:right`, `…:case`, `…:max`, `…:glyph`), asked of the native session 2026-11-12.
// PURE; notchy-moments.test.ts.
import { EMPTY_NOTCHY_STATE as EMPTY, reduceNotchy, type NotchyEvent, type NotchyState } from './notchy-events'
import type { FocusData, HomeData, HomeWidget, NotchyView, TimerData, Todo } from './notchy-view'
import { cacheImage } from './notchy-image-cache'
import { currentAndNext, lyricsWindow, nextLineAt, positionMs } from './notchy-lyrics'
import { trackKey } from './notchy-nowplaying'

/** The last battery each pair reported, by id, across disconnects (a reading leaves parts out; the card never shows a blank). */
const lastBattery = new Map<string, { left: number | null; right: number | null; case: number | null; single: number | null }>()

/** How long after a `hudKey` a volume or brightness change counts as that key's (the helper sets, CoreAudio answers). */
export const HUD_KEY_WINDOW_MS = 600
/** "Low Battery" comes down when the battery crosses this, off the charger. */
export const LOW_BATTERY = 20

/** `rest`: a resting pill (the music playing, small) — no fold timer, and only while nothing else wants the notch. */
export interface Moment { view: NotchyView; popup: boolean; rest?: true }

/** The bolt in a ring: the buds' when either bud (or a single-battery device) charges, the case's own. */
function chargingOf(e: { charging?: unknown }): { buds: boolean; case: boolean } | undefined {
  const c = e.charging as { left?: boolean; right?: boolean; case?: boolean; single?: boolean } | undefined
  if (!c || typeof c !== 'object') return undefined
  return { buds: !!(c.left || c.right || c.single), case: !!c.case }
}

const imageUrl = (images: ReadonlyMap<string, string>, keys: readonly string[], role: string): string | undefined => {
  const k = keys.find((x) => x.endsWith(`:${role}`))
  return k ? images.get(k) : undefined
}

/**
 * The moment one event makes, or null. `lastHudKeyAt`: when the key helper last held a volume/brightness key back for
 * Notchy (ms); `now` the same clock. `playing`: music is playing (the meter dances, stylised).
 */
export function momentFor(prev: NotchyState, e: NotchyEvent, o: { now: number; lastHudKeyAt: number | null; images: ReadonlyMap<string, string> }): Moment | null {
  switch (e.type) {
    case 'battery': {
      if (!e.present) return null
      const was = prev.battery
      if (e.pluggedIn && !(was?.pluggedIn)) return { view: { screen: 'charging', state: e.full ? 'full' : 'plug', data: { level: e.percent, drop: true } }, popup: true }
      if (e.pluggedIn && e.full && was && !was.full) return { view: { screen: 'charging', state: 'full', data: { level: 100, drop: true } }, popup: true }
      if (!e.pluggedIn && e.percent <= LOW_BATTERY && (!was || was.percent > LOW_BATTERY || was.pluggedIn)) return { view: { screen: 'charging', state: 'low', data: { level: e.percent, drop: false } }, popup: true }
      return null
    }
    case 'airpods': {
      // The bridge decides when the card comes down (notchy-airpods.ts shouldPop, 2026-11-13: a reconnect, or the sound
      // moving to them as they go in the ears); before that only a pair new to the state did, so it showed once.
      if (e.state !== 'connected' || !e.pop) return null
      const max = e.model === 'airpods-max'
      // Never a blank ring (owner's third try, 2026-11-13: "no airpod case or any battery"): a part that does not report
      // this reading (the case shut, a bud asleep) keeps the last value this pair reported.
      const was = prev.airpods[e.id]?.battery ?? lastBattery.get(e.id)
      const b = { left: e.battery.left ?? was?.left ?? null, right: e.battery.right ?? was?.right ?? null, case: e.battery.case ?? was?.case ?? null, single: e.battery.single ?? was?.single ?? null }
      lastBattery.set(e.id, b)
      const images = {
        left: imageUrl(o.images, e.images, 'left'),
        right: imageUrl(o.images, e.images, 'right'),
        case: imageUrl(o.images, e.images, 'case'),
        max: imageUrl(o.images, e.images, 'max'),
        glyph: imageUrl(o.images, e.images, 'glyph'),
      }
      return {
        view: { screen: 'airpods', state: max ? 'max' : 'pro', data: {
          name: e.name || (max ? 'AirPods Max' : 'AirPods Pro'),
          model: max ? 'max' : 'pro',
          left: max ? b.single ?? b.left : b.left,
          right: max ? b.single ?? b.right : b.right,
          case: max ? null : b.case,
          // `charging` per part arrived after 6d42c6a3 (native session, 2026-11-12); absent, no bolt.
          charging: chargingOf(e as { charging?: unknown }),
          images,
        } },
        popup: true,
      }
    }
    case 'volume': {
      if (o.lastHudKeyAt === null || o.now - o.lastHudKeyAt > HUD_KEY_WINDOW_MS || !e.settable) return null
      const buds = e.transport === 'bluetooth' && /airpods/i.test(e.device)
      const level = Math.round(e.level * 16)
      const playing = !!prev.nowPlaying?.track?.playing
      return { view: { screen: 'volume', state: e.muted ? 'mute' : level >= 16 ? 'max' : level <= 0 ? 'zero' : buds ? 'airpods' : 'volume', data: { kind: buds ? 'airpods' : 'volume', level, muted: e.muted, playing, press: o.lastHudKeyAt } }, popup: true }
    }
    case 'brightness': {
      if (!e.available || o.lastHudKeyAt === null || o.now - o.lastHudKeyAt > HUD_KEY_WINDOW_MS) return null
      const level = Math.round(e.level * 16)
      return { view: { screen: 'volume', state: level >= 16 ? 'brightmax' : 'brightness', data: { kind: 'brightness', level, muted: false, playing: false, press: o.lastHudKeyAt } }, popup: true }
    }
    case 'nowPlaying': {
      // The passed "Playing, small" round (music.html ?state=compact): the art and the waveform in the closed notch while
      // a song plays. A new song or play after a pause brings it; a pause or stop is the feed's to clear (restGone).
      const t = e.track
      if (!t || !t.playing) return null
      const was = prev.nowPlaying?.track
      if (was && was.playing && was.title === t.title && was.artist === t.artist) return null
      const v = musicView({ ...prev, nowPlaying: e }, { now: o.now, images: o.images, compact: true })
      return v ? { view: v, popup: false, rest: true } : null
    }
    default:
      return null
  }
}

/** The music player for the open notch (Home), from what is playing now; null when nothing is. PURE. */
export function musicView(s: NotchyState, o: { now: number; images: ReadonlyMap<string, string>; compact?: boolean }): NotchyView | null {
  const t = s.nowPlaying?.track
  if (!t) return null
  const elapsed = Math.min(t.duration || Infinity, t.elapsed + (t.playing ? Math.max(0, o.now - t.at) / 1000 : 0))
  const spotify = t.app === 'spotify'
  const lyr = s.lyrics && s.lyrics.state === 'ready' && s.lyrics.trackKey === trackKey(t) && s.lyrics.lines.length ? s.lyrics : null
  return {
    screen: 'music',
    state: o.compact ? 'compact' : spotify ? 'spotify' : 'expanded',
    data: {
      title: t.title, artist: t.artist, elapsed, duration: t.duration, playing: t.playing, ...(t.changing ? { changing: true } : {}), source: spotify ? 'spotify' : 'apple', art: t.artwork ? o.images.get(t.artwork) : undefined,
      // Lyrics (the native session's LRCLIB lookup, 2026-11-13): only for THIS song, only when found — else no button.
      // The lyrics card (home-v2) draws the lines around the lit one; `lyrics` stays the two the button and the older tests read.
      ...playerFields(s, t),
      ...(lyr ? { lyrics: currentAndNext(lyr.lines, positionMs(t, o.now)), lyricsWindow: lyricsWindow(lyr.lines, positionMs(t, o.now)), ...(lyr.colors ? { lyricsColors: lyr.colors } : {}) } : {}),
    },
  }
}

/** The card's shuffle and queue from main's last read: shuffle carries across songs, the queue only for its own song. PURE. */
function playerFields(s: NotchyState, t: NonNullable<NonNullable<NotchyState['nowPlaying']>['track']>): { shuffle?: boolean; queue?: { title: string; artist: string }[] } {
  const p = s.player
  if (!p) return {}
  return { ...(p.shuffle !== null ? { shuffle: p.shuffle } : {}), ...(p.queue && p.trackKey === trackKey(t) ? { queue: p.queue } : {}) }
}

/** The next meeting for the open notch, from the calendar; null when there is none within the helper's 30 minutes. PURE. */
export function meetingView(s: NotchyState, o: { now: number; clock: (ms: number) => string; card?: boolean }): NotchyView | null {
  const m = s.meeting
  if (!m) return null
  const mins = Math.ceil((m.start - o.now) / 60_000)
  const app = m.provider === 'meet' ? 'Google Meet' : m.provider === 'zoom' ? 'Zoom' : m.provider === 'teams' ? 'Teams' : m.provider === 'webex' ? 'Webex' : m.provider === 'facetime' ? 'FaceTime' : 'Call'
  return { screen: 'meetings', state: mins <= 0 ? 'now' : o.card ? 'card' : 'soon', data: { title: m.title, start: o.clock(m.start), end: o.clock(m.end), app, mins, url: m.link ?? undefined, endsAt: m.end } }
}

/**
 * Main's feed from the helper: fold each event, cache its pictures as data: URLs, remember the last HUD key, and hand
 * any moment to the one door. The native bridge (src/main/notchy/, piece 1) calls `feed` once per parsed line.
 */
/**
 * How long an AirPods card waits for Apple's pictures before it shows anyway (owner's first live try, 2026-11-13: the
 * card came down at once with drawn stand-ins — the helper loads the renders only when main asks, which is on the
 * connect, so they arrive after the card — "never a cartoon"). Past this, the card falls back to the small "connected"
 * pill, which needs no product render.
 */
export const AIRPODS_PICTURE_WAIT_MS = 2_000

/**
 * Does the AirPods card have the product render it draws? The Max needs its one render; the Pro its buds or its case
 * (plain AirPods send no case key). ONE rule for the feed's fallback and the screen's (port review v1, 2026-11-13: an
 * event with no image keys, or a view built outside the feed, reached the card with drawn silhouettes — the screen now
 * asks the same question and draws the pill itself). PURE.
 */
export const airpodsHasRenders = (d: { model: 'pro' | 'max'; images?: { left?: string; case?: string; max?: string } }): boolean =>
  d.model === 'max' ? !!d.images?.max : !!(d.images?.left || d.images?.case)

export function createNotchyFeed(d: { show: (view: NotchyView, o: { popup: boolean; auto: true; rest?: true }) => void; now: () => number; /** The music stopped: take the resting pill away if it is the one up. */ restGone?: () => void; setTimer?: (fn: () => void, ms: number) => unknown; clearTimer?: (h: unknown) => void }) {
  let state: NotchyState = { ...EMPTY }
  const images = new Map<string, string>()
  let lastHudKeyAt: number | null = null
  const setT = d.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms))
  const clearT = d.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>))
  // The AirPods card waiting for its pictures: the event that made it, its keys, and the fallback timer.
  let pending: { e: Extract<NotchyEvent, { type: 'airpods' }>; keys: string[]; prev: NotchyState; timer: unknown } | null = null
  const rendersFor = (keys: readonly string[]): string[] => keys.filter((k) => !k.endsWith(':glyph'))
  const flushPending = (late: boolean): void => {
    if (!pending) return
    const p = pending
    pending = null
    clearT(p.timer)
    const m = momentFor(p.prev, p.e, { now: d.now(), lastHudKeyAt, images })
    if (!m) return
    const v = m.view
    // No product render arrived: the small "connected" pill, never the drawn stand-in.
    const hasRenders = v.screen === 'airpods' && airpodsHasRenders(v.data)
    // Since 2026-11-13 the card draws the app's own 3D renders (AirPodsScreen Product3D): a missing Apple render no
    // longer downgrades it to the pill. `hasRenders` is kept for the log line's sake only.
    void hasRenders
    d.show(v, { popup: m.popup, auto: true })
  }
  return {
    feed(e: NotchyEvent): void {
      // The native session's ImageEvent became { key, data, mime } (artwork is image/jpeg) after 6d42c6a3; both read.
      if (e.type === 'image') { const x = e as unknown as { data?: string; png?: string; mime?: string }; const b64 = x.data ?? x.png; if (b64) cacheImage(images, e.key, `data:${x.mime ?? 'image/png'};base64,${b64}`) }
      if (e.type === 'hudKey') lastHudKeyAt = d.now()
      if (e.type === 'image' && pending && pending.keys.every((k) => images.has(k))) flushPending(false)
      const m = momentFor(state, e, { now: d.now(), lastHudKeyAt, images })
      if (m && e.type === 'airpods') {
        const keys = rendersFor(e.images)
        if (keys.length && !keys.every((k) => images.has(k))) {
          if (pending) clearT(pending.timer)
          pending = { e, keys, prev: state, timer: setT(() => flushPending(true), AIRPODS_PICTURE_WAIT_MS) }
          state = reduceNotchy(state, e)
          return
        }
      }
      const wasPlaying = !!state.nowPlaying?.track?.playing
      state = reduceNotchy(state, e)
      if (e.type === 'nowPlaying' && wasPlaying && !e.track?.playing) d.restGone?.()
      // `auto`: raised by the Mac, so the painter's moment gate decides (never over an open card or a notice).
      if (m) d.show(m.view, { popup: m.popup, auto: true, ...(m.rest ? { rest: true as const } : {}) })
    },
    state: (): NotchyState => state,
    /** Play/pause at the click: the song's position carried to now, so the bar does not jump (trackPlayingFlipped). */
    flipPlaying(now: number): void {
      const np = state.nowPlaying
      if (!np?.track) return
      state = { ...state, nowPlaying: { ...np, track: trackPlayingFlipped(np.track, now) } }
    },
    /** A seek at the bar: the card shows the new position at once; the player's own answer confirms it (trackSeeked). */
    seek(seconds: number, now: number): void {
      const np = state.nowPlaying
      if (!np?.track) return
      state = { ...state, nowPlaying: { ...np, track: trackSeeked(np.track, seconds, now) } }
    },
    /** Main's read of the player (shuffle, the queue), kept against the song playing now; `shuffle` alone flips it at the click. */
    setPlayer(p: { shuffle?: boolean | null; queue?: { title: string; artist: string }[] | null }): void {
      const t = state.nowPlaying?.track
      if (!t) return
      const key = trackKey(t)
      const was = state.player
      state = { ...state, player: { shuffle: p.shuffle !== undefined ? p.shuffle : was?.shuffle ?? null, queue: p.queue !== undefined ? p.queue : was?.trackKey === key ? was.queue : null, trackKey: key } }
    },
    images: (): ReadonlyMap<string, string> => images,
  }
}
export type NotchyFeed = ReturnType<typeof createNotchyFeed>

/**
 * The batteries tile's AirPods (home-v2): the first connected pair, each part's last reading (a reading leaves parts out;
 * the tile never shows a blank ring), the Max's one battery as both buds. Null with none connected. PURE.
 */
export function airpodsForHome(s: NotchyState): HomeData['airpods'] | null {
  const e = Object.values(s.airpods)[0]
  if (!e) return null
  const was = lastBattery.get(e.id)
  const b = { left: e.battery.left ?? was?.left ?? null, right: e.battery.right ?? was?.right ?? null, case: e.battery.case ?? was?.case ?? null, single: e.battery.single ?? was?.single ?? null }
  const max = e.model === 'airpods-max'
  return { left: max ? b.single ?? b.left : b.left, right: max ? b.single ?? b.right : b.right, case: max ? null : b.case, charging: chargingOf(e as { charging?: unknown }) }
}

/**
 * Home, the open notch, as the home-v2 widgets (the owner's approved board, 2026-11-13): the vinyl player, the batteries (the Mac and the AirPods), the quick toggles, the Timer & Focus starts, the Today
 * list — each from its real source. `toggles`:
 * AirDrop and Dark are main's to say, Mute the `volume` event's (the date tile and Focus left Home on 2026-11-14). The state is the layout (Settings
 * notchy.homeLayout); "Music only" (Settings) is the player alone. With `home: true`, so it carries the Home | Agents
 * pill. Each part opens its own card (notchy-painter.ts openFromHome). PURE.
 */
export function homeView(s: NotchyState, o: { now: number; images: ReadonlyMap<string, string>; clock: (ms: number) => string; timer: TimerData | null; focus?: FocusData | null; shelf?: HomeData['shelf']; musicOnly?: boolean; layout?: 'all' | 'pages'; widgets?: HomeWidget[]; todos?: Todo[]; toggles?: { airdrop?: boolean; dark?: boolean }; musicIdle?: HomeData['musicIdle'] }): NotchyView {
  const music = musicView(s, o)
  const meeting = meetingView(s, { ...o, card: true })
  const b = s.battery
  const focus = o.focus && o.focus.remaining > 0 ? o.focus : undefined
  const data: HomeData = {
    music: music?.screen === 'music' ? music.data : undefined,
    meeting: meeting?.screen === 'meetings' ? meeting.data : undefined,
    shelf: o.shelf && o.shelf.length ? o.shelf : undefined,
    battery: b && b.present ? { level: b.percent, charging: b.charging || b.pluggedIn } : undefined,
    timer: o.timer && !o.timer.paused && o.timer.remaining > 0 ? o.timer : undefined,
    focus,
    airpods: airpodsForHome(s) ?? undefined,
    toggles: { ...(o.toggles?.airdrop !== undefined ? { airdrop: o.toggles.airdrop } : {}), ...(o.toggles?.dark !== undefined ? { dark: o.toggles.dark } : {}), ...(s.volume ? { mute: s.volume.muted } : {}) },
    todos: o.todos ?? [],
    ...(o.widgets ? { widgets: o.widgets } : {}),
    // The music tile stays on Home with nothing playing (2026-11-13): at rest, with Play.
    ...(music?.screen !== 'music' && o.musicIdle ? { musicIdle: o.musicIdle } : {}),
  }
  return { screen: 'home', state: o.musicOnly && data.music ? 'music' : o.layout === 'pages' ? 'pages' : 'everything', data, home: true }
}

/**
 * Home's shelf tile from Notchy's own shelf (main/dropped-files.ts): ONLY what was dragged onto the notch — owner's rule,
 * screenshots and copies keep going with the next dictation, never to the shelf. Newest first, by name and kind. PURE.
 */
export function shelfFromDrops(items: readonly { path: string; source: string; at: number }[]): NonNullable<HomeData['shelf']> {
  return [...items].filter((i) => i.source === 'drop').sort((a, b) => b.at - a.at).map((i) => {
    const name = i.path.split('/').pop() ?? i.path
    const ext = (name.split('.').pop() ?? '').toLowerCase()
    const kind = ext === 'pdf' ? 'pdf' as const : /^(png|jpe?g|gif|heic|webp|tiff?)$/.test(ext) ? 'image' as const : 'doc' as const
    return { name, kind }
  })
}

/** The resting pill for what plays now, or null (main brings it back after a card closes). PURE. */
export function restPill(s: NotchyState, o: { now: number; images: ReadonlyMap<string, string> }): NotchyView | null {
  return s.nowPlaying?.track?.playing ? musicView(s, { ...o, compact: true }) : null
}

/** When the shown lyrics move to their next line (ms since 1970), or null: main's one timer while lyrics show. PURE. */
export function nextLyricsAt(s: NotchyState, now: number): number | null {
  const t = s.nowPlaying?.track
  const l = s.lyrics
  if (!t || !t.playing || !l || l.state !== 'ready' || l.trackKey !== trackKey(t)) return null
  const at = nextLineAt(l.lines, positionMs(t, now))
  return at === null ? null : now + Math.max(50, at - positionMs(t, now))
}

/**
 * The open card, redrawn from fresh state (owner's live try, 2026-11-13: "the buttons do work, yet they don't actually
 * show pause… If you switch next song, it still shows the same"). Main calls this on every `nowPlaying` event while a
 * Home or music card is shown. Home is rebuilt whole; a music card keeps its own state (lyrics, compact) and its pill.
 * Anything else, or nothing playing on a music card: null, leave it. PURE.
 */
export function refreshedView(shown: NotchyView | null, fresh: { home: () => NotchyView | null; music: () => NotchyView | null }): NotchyView | null {
  if (!shown) return null
  if (shown.screen === 'home') return fresh.home()
  if (shown.screen !== 'music') return null
  const m = fresh.music()
  if (!m || m.screen !== 'music') return null
  const keep = shown.state === 'lyrics' || shown.state === 'compact'
  return { ...m, state: keep ? shown.state : m.state, ...(shown.home ? { home: true } : {}) } as NotchyView
}

/**
 * Play/pause answers at the click (owner, 2026-11-13: "the play and pause button is still delayed by half a second").
 * The command takes a moment to reach the player and its confirmation a moment more; the card flips now, and the next
 * `nowPlaying` (refreshedView) confirms it or puts it right. Music card or Home's player; anything else: null. PURE.
 */
export function playPauseFlipped(v: NotchyView | null): NotchyView | null {
  if (!v) return null
  if (v.screen === 'music') return { ...v, data: { ...v.data, playing: !v.data.playing } } as NotchyView
  if (v.screen === 'home' && v.data.music) return { ...v, data: { ...v.data, music: { ...v.data.music, playing: !v.data.music.playing } } } as NotchyView
  return null
}

/**
 * Play/pause flipped at the click, with the position carried to the moment of the click (owner, 2026-11-13: "when you
 * click play… it very often moves the actual bar… forward or backwards"). The old flip kept a stale elapsed/at: paused
 * from playing it fell back to where the last event left it; played from paused it jumped ahead by the whole pause.
 * The player's own next event confirms or corrects it. PURE.
 */
/** A seek at the bar: the song at `seconds` from now on, playing as it was (clamped to the song). PURE. */
export function trackSeeked<T extends { elapsed: number; at: number; duration: number }>(t: T, seconds: number, now: number): T {
  const s = Math.max(0, t.duration > 0 ? Math.min(t.duration, seconds) : seconds)
  return { ...t, elapsed: s, at: now }
}

export function trackPlayingFlipped<T extends { elapsed: number; at: number; playing: boolean; duration: number }>(t: T, now: number): T {
  const pos = t.playing ? t.elapsed + Math.max(0, now - t.at) / 1000 : t.elapsed
  const elapsed = t.duration > 0 ? Math.min(t.duration, pos) : pos
  return { ...t, elapsed, at: now, playing: !t.playing }
}
