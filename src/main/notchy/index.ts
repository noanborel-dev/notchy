// Notchy's main-process bridge (2026-11-12). Spec §3C: spawns and supervises native/notchy-kit and the now-playing
// adapter, turns their lines into typed events (shared/notchy-events.ts), keeps the latest state, forwards each
// event to the notch renderer, and makes the volume/brightness keys work while the HUD switch is on.
//
// What it does NOT decide: whether a moment paints. It names the moment (onMoment) and the notch's painter decides
// (the screens' notchy-painter.ts, or shared/notchy-moment.ts notchyMayShow): never over a dictation, never in Do Not
// Disturb but focus/meeting mode, never a pop-up with Pop-ups off.
//
// Nothing here leaves the Mac or reaches notchy.log beyond numbers (describeForLog): calendar titles and links, track
// names and AirPods names are drawn, never logged or sent (docs/LEGAL.md, "Notchy").
import { ipcMain, powerMonitor } from 'electron'
import { logError, logInfo } from '../log'
import { onHudKey, setHudKeys } from '../input-watch'
import { supervise, type Supervised } from './supervised'
import { startNowPlaying, type NowPlayingRoute } from './now-playing'
import { mediaRemotePaths, notchyKitPath, type Where } from './paths'
import {
  describeForLog, encodeCommand, parseHelperLine, readCommand, reduceNotchy, EMPTY_NOTCHY_STATE, NOTCHY_COMMAND_CHANNEL,
  NOTCHY_EVENT_CHANNEL, NOTCHY_IMAGE_CHANNEL, NOTCHY_PROTOCOL, NOTCHY_SNAPSHOT_CHANNEL,
  type HelperLine, type ImageEvent, type KitCommand, type NotchyCommand, type NotchyEvent, type NotchyState,
  type RawCalendarEvent, type Track, type AirPodsEvent, type AccessoryPart,
} from '../../shared/notchy-events'
import { cacheImage } from '../../shared/notchy-image-cache'
import { imageSource, pairForOutput, pairsFrom, sameReading, shouldPop, GONE_MS, SETTLE_MS, type PairSeen, type PopReason } from '../../shared/notchy-airpods'
import { nextMeeting, nextWake, sameMeeting } from '../../shared/notchy-meeting'
import { changingTrack, SKIP_SETTLE_MS } from '../../shared/notchy-skip'
import { pickNowPlaying, trackChanged, trackFromPlayer, trackKey } from '../../shared/notchy-nowplaying'
import { lyricsEligible, positionMs } from '../../shared/notchy-lyrics'
import { confirmed, heldSeek, keepsSync, lyricsOutOfRange, type SeekHold, needsConfirm, parsePositionRead, positionScript, syncFromRead, wantsResync, withSync, OUT_OF_RANGE_MS, periodicReadDue, type PositionSync } from '../../shared/notchy-position'
import { artworkColors, lookUpLyrics } from './lyrics'
import { createAirDrop } from './airdrop'
import { hudAction, hudKeyFromCode, hudKeyTypes } from '../../shared/notchy-hud'
import type { NotchyMoment } from '../../shared/notchy-moment'
import { existsSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { PROCS_SCRIPT, guardedMediaScript, isPlayingState, mediaScript, mediaScriptFor, parseSeed, playerStateScript, runningMusicApps, seedScript, seekScript, type MediaAction } from '../../shared/now-playing'

export interface NotchyDeps {
  where: Where
  /** Send one event to the notch window (and any other window that draws Notchy). */
  send: (channel: string, e: NotchyEvent) => void
  /** Settings → Notchy → "Replace Apple's volume pop-up". Read on every change; setHudKeys follows it. */
  hudOn: () => boolean
  /** A moment the painter may show (it decides). */
  onMoment?: (m: NotchyMoment, e: NotchyEvent, s: NotchyState) => void
  /**
   * Settings → Notchy → "Next meeting" (and Notchy itself) is on. The helper reads the calendar only while this is
   * true — what /privacy says (security review of 05755a58, 2026-11-12: it used to read at launch regardless).
   */
  calendarOn: () => boolean
  /** Settings → Notchy → Music (and Notchy itself): only then are songs looked up on LRCLIB (LEGAL L88). */
  lyricsOn?: () => boolean
  /**
   * Watch Downloads for AirDrop arrivals (the "received" moment). Reading Downloads shows macOS's folder prompt the
   * first time, so wire this to a user's own action or switch, never to launch alone. Default: off.
   */
  airdropReceiveOn?: () => boolean
  /** Dev hand test only (NOTCHY_NOTCHY_ASK_CALENDAR=1): show the calendar prompt at start. Never on by default. */
  askCalendarAtStart?: boolean
}

export interface NotchyBridge {
  state(): NotchyState
  command(c: NotchyCommand): void
  /** A player button (Notchy's music card, Home): MediaRemote first, else AppleScript to a running Spotify/Music. */
  media(a: MediaAction): void
  /** The shelf's AirDrop button: macOS's AirDrop sheet with these files (paths main already holds). */
  airdrop(paths: string[]): void
  /** Settings changed: re-read hudOn and the AirDrop watch. */
  settingsChanged(): void
  stop(): void
}

/** Volume and brightness come in bursts while a key is held: log one in a second, the rest are still sent. */
const CHATTY_LOG_MS = 1_000

export function startNotchy(d: NotchyDeps): NotchyBridge | null {
  if (process.platform !== 'darwin') return null
  const kitPath = notchyKitPath(d.where)
  if (!existsSync(kitPath)) {
    logError('Notchy: helper not built — Notchy is off this run', { path: kitPath })
    return null
  }

  let state: NotchyState = EMPTY_NOTCHY_STATE
  const images = new Map<string, ImageEvent>()
  const asked = new Set<string>()
  let calendar: RawCalendarEvent[] = []
  let fallback = true
  let lastLogAt: Record<string, number> = {}
  let meetingTimer: ReturnType<typeof setTimeout> | null = null
  // AirPods (notchy-airpods.ts, "When the card shows"): the latest reading, folded after SETTLE_MS; pairs out of the
  // list for GONE_MS before they count as gone; when each pair's card last showed.
  let accessoryParts: AccessoryPart[] = []
  let settleTimer: ReturnType<typeof setTimeout> | null = null
  const goneTimers = new Map<string, ReturnType<typeof setTimeout>>()
  const seen = new Map<string, PairSeen>()
  /** The card waits this long at most for its pictures (asked of the helper on connect, ~20 ms each when measured). */
  const PICTURE_WAIT_MS = 700
  /** Pictures this Mac does not have: never waited for. */
  const missingImages = new Set<string>()

  const emit = (e: NotchyEvent, moment?: NotchyMoment): void => {
    state = reduceNotchy(state, e)
    if (e.type === 'image') cacheImage(images, e.key, e)
    const chatty = e.type === 'volume' || e.type === 'brightness' || e.type === 'hudKey'
    const now = Date.now()
    if (e.type !== 'image' && (!chatty || now - (lastLogAt[e.type] ?? 0) > CHATTY_LOG_MS)) {
      lastLogAt[e.type] = now
      logInfo('Notchy event', describeForLog(e))
    }
    d.send(NOTCHY_EVENT_CHANNEL, e)
    if (moment) d.onMoment?.(moment, e, state)
  }

  const send = (c: KitCommand): void => kit.write(encodeCommand(c))

  const syncHud = (): void => {
    const types = hudKeyTypes({
      on: d.hudOn(),
      volumeSettable: state.volume?.settable === true,
      brightnessAvailable: state.brightness?.available === true,
    })
    setHudKeys(types)
  }

  // Told on start, on every helper restart (a new helper starts with the calendar off) and on every settings change.
  let calendarSent: boolean | null = null
  const syncCalendar = (force = false): void => {
    const on = d.calendarOn()
    if (!force && on === calendarSent) return
    calendarSent = on
    send({ cmd: on ? 'startCalendar' : 'stopCalendar' })
    if (!on) {
      calendar = []
      if (meetingTimer) { clearTimeout(meetingTimer); meetingTimer = null }
      if (state.meeting) emit({ type: 'meeting', next: null })
    }
  }

  const loadImages = (keys: readonly string[]): void => {
    for (const key of keys) {
      if (asked.has(key)) continue
      const src = imageSource(key)
      if (!src) continue
      asked.add(key)
      send({ cmd: 'loadImage', key, framework: src.framework, name: src.name })
    }
  }

  const recomputeMeeting = (): void => {
    const now = Date.now()
    const m = nextMeeting(calendar, now)
    if (!sameMeeting(m, state.meeting)) {
      const isNew = !!m && m.id !== state.meeting?.id
      emit({ type: 'meeting', next: m }, isNew ? 'meeting' : undefined)
    }
    // The helper's own one-shot timer covers the next edge (it also re-reads the calendar then); main keeps one too,
    // for the case where the calendar did not change but the window did. Neither repeats.
    const wake = nextWake(calendar, now)
    send({ cmd: 'calendarWakeAt', at: wake })
    if (meetingTimer) clearTimeout(meetingTimer)
    meetingTimer = setTimeout(recomputeMeeting, Math.max(500, wake - now + 250))
  }

  // Lyrics (LRCLIB, 2026-11-13): looked up once per song as it starts, so the card's lyrics button shows only when
  // there are some; the colour follows the artwork when it arrives.
  let lyricsKey = ''
  let lyricsHadLength = false
  let lyricsRetry: ReturnType<typeof setTimeout> | null = null
  let lyricsTries = 0
  let lyricsTriesKey = ''
  const syncLyrics = (t: Track | null): void => {
    const key = trackKey(t)
    // The length can arrive after the title (MediaRemote): a lookup made without it, that found nothing, is asked
    // again once it is known (2026-11-15). The key itself stays the song.
    // 2026-11-15: no longer gated on a finished lookup of this song (`state.lyrics.trackKey === key`) — when the length
    // came while the first lookup was still out, that test read the PREVIOUS song's lyrics and the song was never asked
    // again until a pause sent another event.
    const lateLength = key === lyricsKey && !lyricsHadLength && !!t && t.duration > 0 && !(state.lyrics?.trackKey === key && state.lyrics.state === 'ready')
    if (key === lyricsKey && !lateLength) { if (t?.artwork) colourLyrics(key, t.artwork); return }
    lyricsKey = key
    if (lyricsTriesKey !== key) { lyricsTriesKey = key; lyricsTries = 0 }
    lyricsHadLength = !!t && t.duration > 0
    if (!lyricsEligible(t) || !(d.lyricsOn?.() ?? false)) { if (state.lyrics) emit({ type: 'lyrics', trackKey: key, state: 'none', lines: [], colors: null }); return }
    if (lyricsRetry) { clearTimeout(lyricsRetry); lyricsRetry = null }
    void lookUpLyrics(key, t).then((r) => {
      if (key !== lyricsKey) return
      // Asked without a length, or the request failed: look again shortly from the latest track, without waiting for
      // another player event (the owner had to pause for lyrics to appear, 2026-11-15).
      if (r.state !== 'ready' && (!lyricsHadLength || r.state === 'error') && lyricsTries < 3) {
        lyricsTries++
        lyricsRetry = setTimeout(() => { lyricsRetry = null; if (key !== lyricsKey) return; lyricsKey = ''; syncLyrics(state.nowPlaying?.track ?? null) }, 1_500)
      }
      emit({ type: 'lyrics', trackKey: key, state: r.state, lines: r.lines, colors: null })
      checkRange()
      const art = state.nowPlaying?.track?.artwork
      if (art) colourLyrics(key, art)
    })
  }
  const colourLyrics = (key: string, artKey: string): void => {
    const l = state.lyrics
    const img = images.get(artKey)
    if (!l || l.trackKey !== key || l.state !== 'ready' || l.colors || !img) return
    const colors = artworkColors(img.data, img.mime)
    if (colors) emit({ ...l, colors })
  }

  // The song's exact position (shared/notchy-position.ts, 2026-11-15): MediaRemote's Spotify clock ran 4–6 s off, so
  // after a new song, a play, a seek or a jump main reads the app's own `player position` (a RUNNING app only) and keeps
  // the difference for that song. `rawTrack` is the last track as the player reported it, before that correction.
  let rawTrack: Track | null = null
  let seekHold: SeekHold | null = null
  let sync: PositionSync | null = null
  let resyncTimer: ReturnType<typeof setTimeout> | null = null
  const scheduleResync = (ms: number): void => {
    if (resyncTimer) clearTimeout(resyncTimer)
    resyncTimer = setTimeout(() => { resyncTimer = null; resyncPosition() }, ms)
  }
  const resyncPosition = (pending: PositionSync | null = null): void => {
    const shown = state.nowPlaying?.track
    if (!shown || (shown.app !== 'spotify' && shown.app !== 'music') || !(d.lyricsOn?.() ?? false)) return
    const app = shown.app === 'spotify' ? 'Spotify' : 'Music'
    execFile('osascript', ['-e', PROCS_SCRIPT], { timeout: 2_000 }, (err, procs) => {
      if (err || !runningMusicApps(String(procs)).includes(app)) return
      const asked = Date.now()
      execFile('osascript', ['-e', positionScript(app)], { timeout: 3_000 }, (e2, out) => {
        const read = e2 ? null : parsePositionRead(String(out))
        const raw = rawTrack
        if (!read || !raw) return
        const read1 = syncFromRead(raw, read, Math.round((asked + Date.now()) / 2))
        if (!read1) return
        // A big correction is applied only when a second read agrees (shared/notchy-position.ts needsConfirm).
        if (!pending && needsConfirm(read1)) { setTimeout(() => resyncPosition(read1), 400); return }
        const s = pending ? confirmed(pending, read1) : read1
        if (!s) { logInfo('Notchy: song position read disagreed', { app, firstMs: Math.round((pending?.offsetS ?? 0) * 1000), secondMs: Math.round(read1.offsetS * 1000) }); return }
        if (Math.abs(s.offsetS - (sync?.key === s.key ? sync.offsetS : 0)) >= 0.25) logInfo('Notchy: song position corrected', { app, offsetMs: Math.round(s.offsetS * 1000) })
        sync = s
        const cur = state.nowPlaying
        if (!cur?.track || trackKey(cur.track) !== s.key) return
        const fixed = withSync(raw, s)
        if (trackChanged(cur.track, fixed)) emit({ type: 'nowPlaying', source: cur.source, track: fixed })
      })
    })
  }

  // The self-check (2026-11-15): while lyrics for this song are ready and it plays, a clock with no line within ±10 s for
  // more than 5 s re-reads the player's position (at most every 15 s). One timer, checked every 2.5 s, only then.
  let rangeTimer: ReturnType<typeof setInterval> | null = null
  let outSince = 0
  let lastRangeRead = 0
  let lastSteadyRead = Date.now()
  const checkRange = (): void => {
    const t = state.nowPlaying?.track
    const l = state.lyrics
    if (!t || !t.playing || !l || l.state !== 'ready' || l.trackKey !== trackKey(t) || (t.app !== 'spotify' && t.app !== 'music')) {
      outSince = 0
      if (rangeTimer) { clearInterval(rangeTimer); rangeTimer = null }
      return
    }
    if (!rangeTimer) rangeTimer = setInterval(checkRange, 2_000)
    const now = Date.now()
    // The steady read (notchy-position.ts PERIODIC_READ_MS): small drift is corrected before anyone sees it.
    if (periodicReadDue(now, lastSteadyRead)) { lastSteadyRead = now; resyncPosition() }
    if (!lyricsOutOfRange(l.lines, positionMs(t, now))) { outSince = 0; return }
    if (!outSince) { outSince = now; return }
    if (now - outSince >= OUT_OF_RANGE_MS && now - lastRangeRead >= 15_000) {
      lastRangeRead = now
      outSince = 0
      logInfo('Notchy: lyrics out of range, reading the position again')
      resyncPosition()
    }
  }

  // A next/previous click waiting for the player (shared/notchy-skip.ts): the card shows "changing" until it settles.
  let skipClick: { at: number; from: string; action: MediaAction } | null = null
  let skipTimer: ReturnType<typeof setTimeout> | null = null
  const settleSkip = (why: 'player' | 'timeout', t?: Track): void => {
    if (!skipClick) return
    logInfo('Notchy skip: player changed', { action: skipClick.action, why, ms: Date.now() - skipClick.at })
    skipClick = null
    if (skipTimer) { clearTimeout(skipTimer); skipTimer = null }
    if (why === 'timeout' && !t) { const np = state.nowPlaying; if (np?.track?.changing) emit({ ...np, track: { ...np.track, changing: false } }) }
  }
  // The last raw track from either route: a player-state answer for an older one is dropped.
  let lastRaw: Track | null = null
  let askedFor = ''
  const onTrack = (raw: Track | null, source: 'mediaremote' | 'applescript', musicAppPlaying: boolean | null = null): void => {
    lastRaw = raw
    const prev = state.nowPlaying?.track ?? null
    // Spotify or Music always wins the card over a browser or video; a browser playing is kept for the side bubble, and
    // the music app's song stays PLAYING while that app still plays (shared/notchy-nowplaying.ts pickNowPlaying).
    const { track: picked, other } = pickNowPlaying(prev, raw, musicAppPlaying)
    let t = picked
    if (picked && picked !== prev && !(raw === null || raw.app === 'other')) {
      const prevRaw = rawTrack
      // Every track change drops the old song's correction and reads the new one's within ~1 s (wantsResync).
      // And a pause, play or seek of the same song too: MediaRemote's reading is fresh then, the old offset is not
      // (shared/notchy-position.ts keepsSync — the lyrics "shoot back" after a pause, 2026-11-15).
      if (sync && !keepsSync(prevRaw, picked)) sync = null
      rawTrack = picked
      t = withSync(picked, sync)
      // A seek from the bar holds the knob until the player confirms (shared/notchy-position.ts heldSeek).
      if (t && seekHold) { const h = heldSeek(t, seekHold, Date.now()); t = h.track; if (h.done) seekHold = null }
      if (wantsResync(prevRaw, picked)) scheduleResync(900)
    }
    if (skipClick && t && (trackKey(t) !== skipClick.from || (raw && raw.app !== 'other' && raw.elapsed < 3 && raw.at > skipClick.at))) settleSkip('player', t)
    const prevOther = state.nowPlaying?.other ?? null
    const sameOther = (prevOther?.artwork ?? '-') === (other?.artwork ?? '-') && !prevOther === !other
    if (state.nowPlaying && state.nowPlaying.source === source && !trackChanged(prev, t) && sameOther) { askMusicApp(raw, source, prev, musicAppPlaying); return }
    const newTrack = !!t && (!prev || prev.title !== t.title || prev.artist !== t.artist)
    emit({ type: 'nowPlaying', source, track: t, other }, newTrack && t?.playing ? 'music' : undefined)
    syncLyrics(t)
    checkRange()
    askMusicApp(raw, source, prev, musicAppPlaying)
  }
  /** A browser took MediaRemote while a music-app song is on the card: is that app still playing? (A RUNNING app only.) */
  const askMusicApp = (raw: Track | null, source: 'mediaremote' | 'applescript', prev: Track | null, known: boolean | null): void => {
    if (known !== null || !raw || raw.app !== 'other' || !prev || (prev.app !== 'spotify' && prev.app !== 'music')) return
    // Once per browser track and play state (the stream sends a line per position jump), never per line.
    const asking = `${trackKey(raw)}|${raw.playing}|${trackKey(prev)}`
    if (asking === askedFor) return
    askedFor = asking
    const app = prev.app === 'spotify' ? 'Spotify' : 'Music'
    const settle = (playing: boolean): void => { const now = lastRaw; if (now && trackKey(now) === trackKey(raw) && now.playing === raw.playing) onTrack(now, source, playing) }
    execFile('osascript', ['-e', PROCS_SCRIPT], { timeout: 2_000 }, (err, procs) => {
      if (err || !runningMusicApps(String(procs)).includes(app)) { settle(false); return }
      execFile('osascript', ['-e', playerStateScript(app)], { timeout: 3_000 }, (e2, out) => settle(!e2 && isPlayingState(String(out))))
    })
  }

  /** Show this pair's card if shouldPop agrees: its pictures first (from cache, or waited for), then the event. */
  const popAirPods = (e: AirPodsEvent, reason: PopReason): void => {
    const now = Date.now()
    if (!shouldPop(seen.get(e.id), reason, now)) return
    seen.set(e.id, { shownAt: now, goneAt: seen.get(e.id)?.goneAt ?? 0 })
    loadImages(e.images)
    const send = (): void => {
      // The pictures again with every card (owner, 2026-11-13: the card drew its stand-in): a window or cache that lost
      // them gets them back; the feed's cache makes a repeat free.
      for (const k of e.images) { const img = images.get(k); if (img) emit(img) }
      const cur = state.airpods[e.id] ?? e
      emit({ ...cur, pop: true }, 'airpods')
    }
    const missing = (): boolean => e.images.some(k => imageSource(k) && !images.has(k) && !missingImages.has(k))
    if (!missing()) { send(); return }
    const started = Date.now()
    const wait = (): void => {
      if (!missing() || Date.now() - started >= PICTURE_WAIT_MS) send()
      else setTimeout(wait, 50)
    }
    setTimeout(wait, 50)
  }

  /** The list stopped changing: one event per pair that changed, a pop for one that (re)appeared, gone after GONE_MS. */
  const settleAccessories = (): void => {
    settleTimer = null
    const now = pairsFrom(accessoryParts)
    const present = new Set(now.map(p => p.id))
    for (const e of now) {
      const t = goneTimers.get(e.id)
      if (t) { clearTimeout(t); goneTimers.delete(e.id) }
      const was = state.airpods[e.id]
      if (sameReading(was, e)) continue
      if (!was) {
        loadImages(e.images)
        emit(e)
        popAirPods(e, 'appeared')
      } else {
        emit(e)
      }
    }
    for (const [id, was] of Object.entries(state.airpods)) {
      if (present.has(id) || goneTimers.has(id)) continue
      goneTimers.set(id, setTimeout(() => {
        goneTimers.delete(id)
        if (pairsFrom(accessoryParts).some(p => p.id === id)) return
        seen.set(id, { shownAt: seen.get(id)?.shownAt ?? 0, goneAt: Date.now() })
        emit({ ...was, state: 'disconnected', pop: false })
      }, GONE_MS))
    }
  }

  const onHelperLine = (l: HelperLine): void => {
    switch (l.type) {
      case 'hello':
        if (l.protocol !== NOTCHY_PROTOCOL) logError('Notchy: helper speaks another protocol', { theirs: l.protocol, ours: NOTCHY_PROTOCOL })
        emit(l)
        // A (re)started helper can set the volume again: hold the keys back again if the HUD switch is on.
        syncHud()
        return
      case 'battery': {
        const was = state.battery
        // The charging moment: a charger in or out, full, or the battery crossing 20% and 10% on battery.
        const plugged = !!was && was.pluggedIn !== l.pluggedIn
        const full = !!was && !was.full && l.full
        const low = !!was && !l.pluggedIn && [20, 10].some(t => was.percent > t && l.percent <= t)
        emit(l, l.present && (plugged || full || low) ? 'charging' : undefined)
        return
      }
      case 'volume': {
        // The sound moving to the AirPods is macOS putting them in the ears: the card's "in my ears" moment.
        const before = state.volume
        emit(l)
        syncHud()
        if (!before || before.device !== l.device) {
          const pair = pairForOutput(l.device, l.transport, Object.values(state.airpods))
          if (pair) popAirPods(pair, 'output')
        }
        return
      }
      case 'brightness':
        emit(l)
        syncHud()
        return
      case 'calendarAccess':
      case 'image':
        emit(l)
        return
      case 'mediaSent':
        onMediaSent(l)
        return
      case 'imageMissing':
        missingImages.add(l.key)
        logInfo('Notchy: picture not on this Mac', { key: l.key })
        return
      case 'accessories':
        accessoryParts = l.parts
        if (settleTimer) clearTimeout(settleTimer)
        settleTimer = setTimeout(settleAccessories, SETTLE_MS)
        return
      case 'calendar':
        if (!calendarSent) return
        calendar = l.events
        recomputeMeeting()
        return
      case 'player':
        if (fallback) onTrack(trackFromPlayer(l), 'applescript')
        return
    }
  }

  const kit: Supervised = supervise({
    name: 'notchy-kit',
    command: kitPath,
    args: [],
    onLine: (line) => {
      const l = parseHelperLine(line)
      if (l) onHelperLine(l)
    },
    // A restarted helper re-reads everything itself; the pictures it sent before are still cached here.
    // A new helper starts with the calendar off: tell it again. A microtask, because the first start runs inside
    // supervise() itself, before `kit` is assigned.
    onStart: () => { asked.clear(); for (const k of images.keys()) asked.add(k); queueMicrotask(() => syncCalendar(true)) },
    onGiveUp: () => { state = { ...state, helper: 'stopped' } },
    // With the helper down nobody can apply a held-back volume or brightness key, so the keys go back to macOS at once
    // (Publishing's review of 05755a58, item 3: with the HUD on and a dead helper the keys did nothing). `hello` from the
    // next helper re-syncs them.
    onDown: () => { setHudKeys([]); logInfo('Notchy: helper down — volume and brightness keys back to macOS') },
  })

  const nowPlaying: NowPlayingRoute = startNowPlaying({
    paths: mediaRemotePaths(d.where),
    onTrack: (t) => onTrack(t, 'mediaremote'),
    onArtwork: (key, data, mime) => emit({ type: 'image', key, data, mime, width: 0, height: 0 }),
    onFallback: (on) => { fallback = on },
  })

  // At launch, a paused Spotify or Music is the player's song, so a browser that played last never leaves the card empty
  // (owner, 2026-11-13). Asks only a RUNNING app (System Events first); MediaRemote's own events win once they come.
  execFile('osascript', ['-e', PROCS_SCRIPT], { timeout: 2_000 }, (err, procs) => {
    const app = err ? undefined : runningMusicApps(String(procs))[0]
    if (!app) return
    execFile('osascript', ['-e', seedScript(app)], { timeout: 3_000 }, (e2, out) => {
      const seed = e2 ? null : parseSeed(app, String(out))
      if (!seed || state.nowPlaying?.track) return
      const spotify = app === 'Spotify'
      onTrack({ ...seed, at: Date.now(), bundleId: spotify ? 'com.spotify.client' : 'com.apple.Music', app: spotify ? 'spotify' : 'music', artwork: null } as Track, 'applescript')
    })
  })

  // The keys the helper held back (shared/notchy-hud.ts): one change each, applied by native/notchy-kit, whose own
  // volume/brightness event then carries the result to the HUD.
  onHudKey((code, fine) => {
    const key = hudKeyFromCode(code)
    if (!key) return
    const actions = hudAction(key, fine, {
      volume: state.volume?.level ?? 0,
      muted: state.volume?.muted ?? false,
      brightness: state.brightness?.available ? state.brightness.level : null,
    })
    for (const a of actions) send(a)
    emit({ type: 'hudKey', key, fine }, 'hud')
  })
  syncHud()

  const onResume = (): void => {
    kit.revive()
    nowPlaying.revive()
    send({ cmd: 'refresh' })
  }
  powerMonitor.on('resume', onResume)

  ipcMain.handle(NOTCHY_SNAPSHOT_CHANNEL, () => state)
  ipcMain.handle(NOTCHY_IMAGE_CHANNEL, (_e, key: unknown) => (typeof key === 'string' ? images.get(key) ?? null : null))
  ipcMain.handle(NOTCHY_COMMAND_CHANNEL, (_e, raw: unknown) => {
    const c = readCommand(raw)
    if (c) bridge.command(c)
    return !!c
  })

  if (d.askCalendarAtStart) send({ cmd: 'requestCalendar' })
  logInfo('Notchy: started', { kit: kitPath.includes('Contents/Resources') ? 'packaged' : 'dev' })

  const airdrop = createAirDrop({ emit: (e) => emit(e), receiveOn: () => d.airdropReceiveOn?.() ?? false })
  airdrop.sync()

  // Player buttons (media): one pending answer per press; the helper answers in about a millisecond.
  const MEDIA_ANSWER_MS = 250
  let mediaSeq = 0
  const mediaPending = new Map<number, { action: MediaAction; at: number; fallback: ReturnType<typeof setTimeout> }>()
  const mediaFallback = (a: MediaAction): void => {
    if (nowPlaying.send(a)) return
    // AppleScript asks System Events first, so it never launches Music (CLAUDE.md).
    execFile('osascript', ['-e', PROCS_SCRIPT], { timeout: 2_000 }, (err, procs) => {
      const script = err ? null : mediaScript(runningMusicApps(String(procs)), a)
      if (!script) return
      execFile('osascript', ['-e', script], { timeout: 4_000 }, (e2) => { if (e2) logInfo('Notchy: player button by AppleScript failed', { action: a }) })
    })
  }
  const onMediaSent = (l: { id: number; ok: boolean; us: number }): void => {
    const p = mediaPending.get(l.id)
    if (!p) return
    clearTimeout(p.fallback)
    mediaPending.delete(l.id)
    // Numbers only: which button, whether MediaRemote took it, press → sent in ms, the call itself in µs.
    logInfo('Notchy: player button', { action: p.action, ok: l.ok, ms: Date.now() - p.at, callUs: l.us })
    if (!l.ok) mediaFallback(p.action)
  }

  // Seek (the music card's bar, 2026-11-13). MediaRemote gives no answer to a seek, so each route is checked by the
  // position the player then reports: the helper first, then the adapter (perl is entitled to MediaRemote), then
  // AppleScript to a running Spotify or Music. Each gets SEEK_CHECK_MS to show the song moved.
  const SEEK_CHECK_MS = 700
  /** Within this of the target counts as done (players round, and the song moves on while we wait). */
  const SEEK_SLACK_S = 2
  let seekTimer: ReturnType<typeof setTimeout> | null = null
  const seekLanded = (target: number): boolean => {
    // The player's own last report, never the card (which shows the target at once since 2026-11-15).
    const t = lastRaw
    return !!t && Math.abs(positionMs(t, Date.now()) / 1000 - target) <= SEEK_SLACK_S + SEEK_CHECK_MS / 1000
  }
  const seekBy = (seconds: number, route: 'helper' | 'adapter' | 'applescript'): void => {
    if (seekTimer) clearTimeout(seekTimer)
    const started = Date.now()
    if (route === 'helper') send({ cmd: 'seekTo', seconds, id: ++mediaSeq })
    else if (route === 'adapter') { if (!nowPlaying.seek(seconds)) { seekBy(seconds, 'applescript'); return } }
    else {
      execFile('osascript', ['-e', PROCS_SCRIPT], { timeout: 2_000 }, (err, procs) => {
        const script = err ? null : seekScript(runningMusicApps(String(procs)), seconds)
        if (script) execFile('osascript', ['-e', script], { timeout: 4_000 }, (e2) => { if (e2) logInfo('Notchy: seek by AppleScript failed') })
      })
      logInfo('Notchy: seek', { route })
      return
    }
    seekTimer = setTimeout(() => {
      seekTimer = null
      if (seekLanded(seconds)) { logInfo('Notchy: seek', { route, ms: Date.now() - started }); scheduleResync(0); return }
      seekBy(seconds, route === 'helper' ? 'adapter' : 'applescript')
    }, SEEK_CHECK_MS)
  }

  /**
   * The bar's seek (owner, 2026-11-15: "when I change the time of the song, it won't actually do it sometimes"). Spotify
   * and Music first by their own AppleScript `set player position` — it always lands, where MediaRemote's seek was
   * judged by MediaRemote's own clock, which runs 4–6 s off for Spotify (notchy-position.ts), so a seek that worked
   * read as failed and was sent again by the next route. MediaRemote only for another player or when AppleScript fails.
   * Either way the exact position is read back after, so the lyrics and the bar settle on the song's real place.
   */
  const seekSong = (seconds: number): void => {
    const t = state.nowPlaying?.track
    // The song is where the finger put it from now on: the old correction is for another place, and reports from
    // before the seek do not pull it back (heldSeek).
    if (t) { seekHold = { key: trackKey(t), seconds, at: Date.now() }; sync = null; emit({ type: 'nowPlaying', source: state.nowPlaying!.source, track: { ...t, elapsed: seconds, at: Date.now() } }) }
    const app = t?.app === 'spotify' ? 'Spotify' : t?.app === 'music' ? 'Music' : null
    const viaRemote = (): void => seekBy(seconds, kit.running() ? 'helper' : 'adapter')
    if (!app) { viaRemote(); return }
    execFile('osascript', ['-e', PROCS_SCRIPT], { timeout: 2_000 }, (err, procs) => {
      const script = err || !runningMusicApps(String(procs)).includes(app) ? null : seekScript([app], seconds)
      if (!script) { viaRemote(); return }
      const started = Date.now()
      execFile('osascript', ['-e', script], { timeout: 4_000 }, (e2) => {
        if (e2) { logInfo('Notchy: seek by AppleScript failed', { app }); viaRemote(); return }
        logInfo('Notchy: seek', { route: 'applescript', app, ms: Date.now() - started })
        scheduleResync(250)
      })
    })
  }

  const bridge: NotchyBridge = {
    state: () => state,
    command: (c) => { if (c.cmd === 'seek') seekSong(c.seconds); else send(c) },
    media(a) {
      // 2026-11-13, second live try (owner: pressing play on Spotify "would also play other random videos"): the card is
      // Spotify/Music only, so its buttons go to THAT app by name. MediaRemote's command goes to whatever played last, a
      // browser tab included. Only with no music-app song on the card does the MediaRemote route below run.
      const shownApp = state.nowPlaying?.track?.app
      const clickAt = Date.now()
      if ((a === 'next' || a === 'previous') && state.nowPlaying?.track) {
        // The card changes at the click, not when the player reports (2026-11-15): the title dims, the bar goes to 0,
        // the record and lyrics show "changing" until the next song (or 3 s) settles it (shared/notchy-skip.ts).
        skipClick = { at: clickAt, from: trackKey(state.nowPlaying.track), action: a }
        emit({ ...state.nowPlaying, track: changingTrack(state.nowPlaying.track, clickAt) })
        logInfo('Notchy skip: card changed', { action: a, ms: Date.now() - clickAt })
        if (skipTimer) clearTimeout(skipTimer)
        skipTimer = setTimeout(() => { skipTimer = null; settleSkip('timeout') }, SKIP_SETTLE_MS)
      }
      // MediaRemote's last player IS the shown app: its command goes there, in-process through the running helper, no
      // process spawned (the fast route below). Only a browser being MediaRemote's last player needs AppleScript by name.
      const mrIsShown = !!lastRaw && lastRaw.app === shownApp
      if ((shownApp === 'spotify' || shownApp === 'music') && !mrIsShown) {
        execFile('osascript', ['-e', guardedMediaScript(shownApp, a)], { timeout: 4_000 }, (e2, out) => logInfo('Notchy: player button', { action: a, route: 'app', app: shownApp, ok: !e2 && String(out).trim() === 'true', ms: Date.now() - clickAt }))
        return
      }
      // 2026-11-13 (owner: "the play and pause button is still delayed"): the running helper sends it first, no process
      // started per press; perl, then AppleScript, only if MediaRemote refuses or the helper does not answer in time.
      const id = ++mediaSeq
      const at = Date.now()
      if (kit.running()) {
        mediaPending.set(id, { action: a, at, fallback: setTimeout(() => { mediaPending.delete(id); logInfo('Notchy: player button, no answer from the helper', { action: a }); mediaFallback(a) }, MEDIA_ANSWER_MS) })
        send({ cmd: 'media', action: a, id })
        return
      }
      mediaFallback(a)
    },
    airdrop: (paths) => airdrop.send(paths),
    settingsChanged: () => { syncHud(); syncCalendar(); airdrop.sync() },
    stop() {
      airdrop.stop()
      for (const p of mediaPending.values()) clearTimeout(p.fallback)
      if (seekTimer) clearTimeout(seekTimer)
      powerMonitor.off('resume', onResume)
      onHudKey(null)
      setHudKeys([])
      if (meetingTimer) clearTimeout(meetingTimer)
      if (settleTimer) clearTimeout(settleTimer)
      for (const t of goneTimers.values()) clearTimeout(t)
      for (const ch of [NOTCHY_SNAPSHOT_CHANNEL, NOTCHY_IMAGE_CHANNEL, NOTCHY_COMMAND_CHANNEL]) ipcMain.removeHandler(ch)
      nowPlaying.stop()
      kit.stop()
    },
  }
  return bridge
}
