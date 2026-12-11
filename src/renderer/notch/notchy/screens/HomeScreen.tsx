// Home v2 (the owner's approved home-v2 board, 2026-11-13; owner: "people should be able to customize what they have…
// show you the batteries of your different things… you should definitely be able to have a to-do list"): the open
// notch as a widget dashboard, 600 wide — the vinyl player, the batteries (the Mac,
// the AirPods and their case), the quick toggles with a word under each (AirDrop, Mute, Dark; the lid-closed switch was cut 2026-11-29), the Timer & Focus
// starts, and a Today list. No weather (owner: Home holds only widgets that need nothing sent off the Mac). Ported from
// the board's home.js / home.css; the arithmetic is shared/notchy-home.ts (tested).
//
// Every tile draws from its real source in HomeData (notchy-moments.ts homeView) and a tile whose data is absent is not
// drawn (the player with nothing playing, the batteries on a desktop with no AirPods). A click acts through main: the
// player's parts as on the music card (play-pause / next / previous, the song link, the draggable bar); a toggle sends `toggle-*` and flips
// at once until main's fresh Home confirms it; a start opens the set card or the running card (`open-timer` /
// `open-focus`); the Today list adds (`todo-add`, the words as text), ticks (`todo-toggle`) and removes (`todo-remove`).
//
// Layouts: "Everything" (state `everything`) is every row; "Pages" (state `pages`) one row per page, slid by a drag or
// a horizontal wheel, with dots. Edit (the ear's Edit → Done; customize.html): the tiles jiggle, a minus removes, the
// tray adds back, a drag reorders — the new order goes to main as `home-order` ("music,date,…"), the layout as
// `home-layout`, both saved in Settings; the page shows its own order at once and main's Home confirms it.
//
// Typing a Today line needs the notch to take keys: the same path as the agents card's reply box (AgentCards.tsx
// Composer, main setBoxKeys through the 'box-keys' agent action — never app.focus({ steal })): the press asks for the
// keys, ↩ adds the line and gives them back, Esc gives them back, a blur too.
import { AirDropGlyph, rememberAirDropMark } from './AirDropIcons'
import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { HomeEdit, Island, IslandFrame } from '../Island'
import { PILL_CARD_TOP_PAD } from '../../../../shared/notch-pill'
import type { NotchyAction, ScreenProps } from '../types'
import { clockText, HOME_WIDGETS, type HomeData, type HomeWidget, type MusicData, type Todo } from '../../../../shared/notchy-view'
import { DEFAULT_FOCUS_MIN, DEFAULT_TIMER_MIN } from '../../../../shared/notchy-timer'
import { HOME_COL, HOME_DOTS, HOME_GAP, HOME_PAD, HOME_ROW, HOME_TOGGLES, HOME_TRAY, HOME_W, HOME_WIDGET_NAMES, HOME_WIDGET_SPAN, homeGridTop, homeHeight, type HomeToggle, homeRowsH, homeTileX, homeTileW, homeWidgetsShown, movedWidget, packHomeRows, type HomeCell } from '../../../../shared/notchy-home'
import { Ring } from '../parts'
import { createPager } from '../../../../shared/notch-swipe'
import { MoonBadge } from './FocusShared'
import { useCountdown } from './TimerParts'
import { Ff, LyricsMark, PLAYER_BOX, Pause, Play, Rew, Scrub, VinylBody, playedOf, useElapsed, useScrubAt, useArtColour, useSpotifyBackdrop, type Act } from './MusicParts'
import { SPRING_SOFT, Vinyl } from './Vinyl'
import { Frost, GLASS_UNDER, useGlass, HOME_WASH, HOME_DIM } from './MusicGlass'
import './home.css'

/* ---------- glyphs (home.js ic): SF-weight symbols ---------- */
const Laptop = (): JSX.Element => <svg viewBox="0 0 24 24" fill="#fff"><path d="M4.5 5.5h15A1.5 1.5 0 0 1 21 7v8.2H3V7a1.5 1.5 0 0 1 1.5-1.5zm.3 1.8v6.1h14.4V7.3zM1.6 16.4h20.8c0 1.3-.9 2.1-2.2 2.1H3.8c-1.3 0-2.2-.8-2.2-2.1zm8.2.9h4.4v.7H9.8z" /></svg>
const Pods = (): JSX.Element => <svg viewBox="0 0 24 24" fill="#fff"><path d="M6.9 3.2a3.6 3.6 0 0 1 3.6 3.6c0 1.3-.6 2.4-1.6 3.1v9.1a2 2 0 0 1-4 0V9.9A3.6 3.6 0 0 1 6.9 3.2zm10.2 0a3.6 3.6 0 0 1 2 6.7V19a2 2 0 0 1-4 0V9.9a3.6 3.6 0 0 1 2-6.7z" /></svg>
const Case = (): JSX.Element => <svg viewBox="0 0 24 24" fill="#fff"><path d="M6.4 4.2h11.2A4.4 4.4 0 0 1 22 8.6v7.2a4.4 4.4 0 0 1-4.4 4.4H6.4A4.4 4.4 0 0 1 2 15.8V8.6a4.4 4.4 0 0 1 4.4-4.4zM3.8 11.4v4.4a2.6 2.6 0 0 0 2.6 2.6h11.2a2.6 2.6 0 0 0 2.6-2.6v-4.4zm6.2 1.3h4a.9.9 0 0 1 .9.9v1a.9.9 0 0 1-.9.9h-4a.9.9 0 0 1-.9-.9v-1a.9.9 0 0 1 .9-.9z" /></svg>
const Bolt = (): JSX.Element => <svg viewBox="0 0 9 9" fill="#fff"><path d="M5.2.3 1.6 5.1h2.3L3.6 8.7l3.8-4.9H5.1L5.2.3z" /></svg>
/**
 * speaker.slash.fill, drawn: a solid speaker body and a slash across it, with a gap cut out of the body along the slash
 * (a mask 5.2 wide under a 2-wide stroke), so the slash reads as a line over the shape, not a broken shape (owner,
 * 2026-11-13: the board's "isn't completely done").
 */
function MuteGlyph(): JSX.Element {
  const id = 'mu' + useIdSafe()
  return (
    <svg viewBox="0 0 24 24">
      <defs><mask id={id}><rect width="24" height="24" fill="#fff" /><path d="M3.4 21 20.6 3" stroke="#000" strokeWidth="5.2" strokeLinecap="round" /></mask></defs>
      <path d="M12.6 3.5c.6-.5 1.4-.1 1.4.7v15.6c0 .8-.8 1.2-1.4.7L7.4 16H4.1A1.1 1.1 0 0 1 3 14.9V9.1C3 8.5 3.5 8 4.1 8h3.3z" mask={`url(#${id})`} />
      <path d="M4.2 20.2 19.8 3.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
let idN = 0
/** A stable id per mount (React's useId has colons, which an SVG url(#…) cannot take). */
function useIdSafe(): string { const r = useRef(''); if (!r.current) r.current = String(++idN); return r.current }
const Half = (): JSX.Element => <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.1" fill="none" stroke="currentColor" strokeWidth="1.9" /><path d="M12 2.9a9.1 9.1 0 0 0 0 18.2z" /></svg>
/** AirDrop: Apple's own symbol (AirDropIcons.tsx AirDropGlyph; 2026-11-15 — the drawn one opened upward like Wi-Fi). */
const HomeAirDrop = (): JSX.Element => <AirDropGlyph size={20} colour="currentColor" />
const TimerArc = (): JSX.Element => <svg viewBox="0 0 18 18"><circle cx="9" cy="9" r="6.5" fill="none" stroke="#FF9F0A" strokeWidth="2.2" strokeDasharray="30 11" strokeLinecap="round" transform="rotate(-90 9 9)" /></svg>
const CheckGlyph = (): JSX.Element => <svg viewBox="0 0 10 10" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5.3l2.1 2.1L8.2 3" /></svg>
const PlusGlyph = (): JSX.Element => <svg viewBox="0 0 10 10" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round"><path d="M5 1.5v7M1.5 5h7" /></svg>
const CrossGlyph = (): JSX.Element => <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M2 2l6 6M8 2l-6 6" /></svg>
const ListGlyph = (): JSX.Element => <svg viewBox="0 0 16 16" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round"><path d="M5 4h8M5 8h8M5 12h8" /><circle cx="2.3" cy="4" r=".9" fill="#fff" /><circle cx="2.3" cy="8" r=".9" fill="#fff" /><circle cx="2.3" cy="12" r=".9" fill="#fff" /></svg>
const NoteGlyph = (): JSX.Element => <svg viewBox="0 0 16 16" fill="#fff"><path d="M6 2.5v8.2a2.4 2.4 0 1 1-1.5-2.2V4.2L13 2.6v6.6a2.4 2.4 0 1 1-1.5-2.2V1z" /></svg>
const CHIP_ICON: Record<HomeWidget, () => JSX.Element> = { music: NoteGlyph, battery: Laptop, toggles: Half, starts: TimerArc, todo: ListGlyph }
/** One glyph and one action per toggle in HOME_TOGGLES (adding a toggle: a row there, one entry in each of these). */
const TOGGLE_GLYPH: Record<HomeToggle, () => JSX.Element> = { airdrop: HomeAirDrop, mute: MuteGlyph, dark: Half }
const TOGGLE_ACTION: Record<HomeToggle, NotchyAction> = { airdrop: 'open-airdrop', mute: 'toggle-mute', dark: 'toggle-dark' }

/** A battery ring (home.js ringSVG): r 19 in 46, a 4 stroke, the track white .16. */
function BatteryRing({ left, top, frac, colour, glyph, bolt }: { left: number; top: number; frac: number; colour: string; glyph: JSX.Element; bolt?: boolean }): JSX.Element {
  const r = 19, c = 2 * Math.PI * r
  return (
    <div className="bring" style={{ left, top }}>
      <svg viewBox="0 0 46 46"><circle cx="23" cy="23" r={r} fill="none" stroke="rgba(255,255,255,.16)" strokeWidth="4" /><circle cx="23" cy="23" r={r} fill="none" stroke={colour} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(c * Math.max(0, Math.min(1, frac))).toFixed(2)} ${c.toFixed(2)}`} /></svg>
      <div className="g">{glyph}</div>
      {bolt && <div className="bolt"><Bolt /></div>}
    </div>
  )
}

/** The Today list's keys: the panel takes key focus only while the field is typed in (main 'notch:keys'). */
const keys = (on: boolean): void => { window.notch?.keys(on) }

/* ---------- the tiles ---------- */
const PlaySmall = (): JSX.Element => <svg viewBox="0 0 12 14" fill="currentColor"><path d="M1.5 1.3c0-.9 1-1.4 1.7-.9l8 5.5c.6.4.6 1.3 0 1.8l-8 5.5c-.7.5-1.7 0-1.7-.9z" /></svg>
const IDLE_NAME = { spotify: 'Spotify', music: 'Music' } as const
/**
 * The music tile with nothing playing (owner, 2026-11-13: "it should always be there so you can always play music
 * whenever… Ideally is there a way to choose playlist"): the record at rest, its arm up, the app's name and Play; for
 * Apple Music, Playlists turns the tile into its list (two columns of four, main reads them on the click). Spotify has
 * no playlists here: listing them would need its Web API and a login, and Home sends nothing off the Mac.
 */
function IdleMusicTile({ idle, act, still, reduce }: { idle: NonNullable<HomeData['musicIdle']>; act: Act; still: boolean; reduce: boolean }): JSX.Element {
  const [lists, setLists] = useState(false)
  const name = IDLE_NAME[idle.app]
  const play = (e: { stopPropagation: () => void }): void => { e.stopPropagation(); act('music-play') }
  if (lists) {
    const names = idle.playlists
    return (
      <div className="pl" data-home-playlists>
        <div className="plh"><span className="lb">Playlists</span>
          <button className="plx" aria-label="Back" onClick={(e) => { e.stopPropagation(); setLists(false) }}><CrossGlyph /></button>
        </div>
        {idle.loading || !names ? <div className="ple lb">Loading…</div>
          : !names.length ? <div className="ple lb">No playlists</div>
          : <div className="plg">{names.map((p, i) => (
            <button key={`${i}:${p}`} className="pli" data-notchy-action="music-playlist" aria-label={`Play ${p}`} onClick={(e) => { e.stopPropagation(); act('music-playlist', i); setLists(false) }}>
              <NoteGlyph /><span className="lb">{p}</span>
            </button>
          ))}</div>}
      </div>
    )
  }
  return (
    <>
      <Vinyl d={84} left={14} top={17} playing={false} progress={0} still={still} reduce={reduce} onClick={play} label={`Play ${name}`} />
      <div className="title idle lb">{name}</div>
      <div className="idle-acts">
        <button className="ip" data-notchy-action="music-play" aria-label={`Play ${name}`} onClick={play}><PlaySmall /></button>
        {idle.app === 'music' && (
          <button className="il" data-notchy-action="music-playlists" aria-label="Playlists" onClick={(e) => { e.stopPropagation(); setLists(true); if (!idle.playlists && !idle.loading) act('music-playlists') }}><ListGlyph /><span className="lb">Playlists</span></button>
        )}
      </div>
    </>
  )
}

function MusicTile({ m, act, still, reduce }: { m: MusicData; act: Act; still: boolean; reduce: boolean }): JSX.Element {
  // 2026-11-15: decode the cover's palette as soon as the art arrives, so the lyrics card opens on it (cached per art).
  useArtColour(m.art)
  const [elapsed, setAt] = useScrubAt(m, useElapsed(m, still))
  const stop = (e: { stopPropagation: () => void }): void => e.stopPropagation()
  // The song opens its big card on the notch, Home's pill under it (owner, 2026-11-13: "when you click on the spotify
  // thing it never expands to just show spotify, it only brings you to the spotify app"); the app is the card's title.
  const openCard = (e: { stopPropagation: () => void }): void => { e.stopPropagation(); act('open-music') }
  return (
    <>
      <Vinyl d={84} left={14} top={17} playing={m.playing} progress={playedOf(m, elapsed)} still={still} reduce={reduce} art={m.art} onClick={openCard} action="open-music" label={`${m.title} — open the player`} />
      <div className="title lb" data-notchy-action="open-music" role="button" onClick={openCard}>{m.title}</div>
      <div className="artist lb" data-notchy-action="open-music" role="button" onClick={openCard}>{m.artist}</div>
      <button className="tr rew" data-notchy-action="previous" onClick={(e) => { stop(e); act('previous') }} aria-label="Previous"><Rew /></button>
      <button className="tr pause" data-notchy-action="play-pause" onClick={(e) => { stop(e); act('play-pause') }} aria-label={m.playing ? 'Pause' : 'Play'}>{m.playing ? <Pause /> : <Play />}</button>
      <button className="tr ff" data-notchy-action="next" onClick={(e) => { stop(e); act('next') }} aria-label="Next"><Ff /></button>
      {/* 2026-11-15 (owner: "add lyrics buttton spotiofy in home"): the card's own quote-bubble mark, small at the end of the
          controls row, only when the song has lyrics. It opens Notchy's lyrics view (painter: 'lyrics' from Home), never the app. */}
      {m.lyrics && <button className="lyr" data-notchy-action="lyrics" onClick={(e) => { stop(e); act('lyrics') }} aria-label="Lyrics"><LyricsMark on={false} apple={m.source !== 'spotify'} /></button>}
      <Scrub className="scrub" d={m} at={elapsed} act={act} onAt={setAt} />
    </>
  )
}

function BatteryTile({ d }: { d: HomeData }): JSX.Element {
  const mac = d.battery
  const pods = d.airpods
  const low = !!mac && !mac.charging && mac.level <= 20
  const macColour = mac?.charging ? '#30D158' : low ? '#FF5C56' : '#fff'
  // The Mac first; the buds beside it, their case under it; the charge is the Mac's — on a desktop, the buds'.
  const budsLevel = pods ? Math.min(pods.left ?? 100, pods.right ?? 100) : null
  const pct = mac ? { level: mac.level, cls: mac.charging ? 'charging' : low ? 'low' : '', word: mac.charging ? 'Charging' : low ? 'Low' : 'Battery' } : budsLevel !== null ? { level: budsLevel, cls: pods?.charging?.buds ? 'charging' : '', word: pods?.charging?.buds ? 'Charging' : 'AirPods' } : null
  let slot = 0
  const SLOTS = [[16, 12], [70, 12], [16, 62]] as const
  const next = (): { left: number; top: number } => { const s = SLOTS[Math.min(2, slot++)]; return { left: s[0], top: s[1] } }
  return (
    <>
      {mac && <BatteryRing {...next()} frac={mac.level / 100} colour={macColour} glyph={<Laptop />} bolt={mac.charging} />}
      {pods && budsLevel !== null && <BatteryRing {...next()} frac={budsLevel / 100} colour="#fff" glyph={<Pods />} bolt={pods.charging?.buds} />}
      {pods && pods.case !== null && <BatteryRing {...next()} frac={pods.case / 100} colour="#fff" glyph={<Case />} bolt={pods.charging?.case} />}
      {pct && <div className={`pct ${pct.cls}`}><b className="lb">{Math.round(pct.level)}%</b><span className="lb">{pct.word}</span></div>}
    </>
  )
}

function TogglesTile({ d, act }: { d: HomeData; act: Act }): JSX.Element {
  const t = d.toggles
  rememberAirDropMark(d.airdropMark)
  // A toggle flips at once; main's fresh Home (a new `toggles` object) confirms it or puts it right.
  const [flipped, setFlipped] = useState<Partial<Record<HomeToggle, boolean>>>({})
  const seen = useRef(t)
  if (seen.current !== t) { seen.current = t; if (Object.keys(flipped).length) setFlipped({}) }
  const POS = [[20, 8], [74, 8], [20, 62], [74, 62]] as const
  return (
    <>
      {HOME_TOGGLES.map(([k, word], i) => {
        const G = TOGGLE_GLYPH[k]
        const on = flipped[k] ?? !!t?.[k]
        // AirDrop is a plain button: Finder's selection to macOS's AirDrop window, else the notch's drop card
        // (shared/notchy-airdrop-card.ts tileAction); its disc is lit while the Mac says "Everyone".
        return (
          <div key={k} className="tgw" style={{ left: POS[i][0], top: POS[i][1] }}>
            <button className={`tg${on ? ' on' : ''}`} data-k={k} data-notchy-action={TOGGLE_ACTION[k]} aria-pressed={k === 'airdrop' ? undefined : on} aria-label={k === 'airdrop' ? 'AirDrop' : word}
              onClick={(e) => { e.stopPropagation(); if (k !== 'airdrop') setFlipped((f) => ({ ...f, [k]: !on })); act(TOGGLE_ACTION[k]) }}><G /></button>
            <div className="tl lb">{word}</div>
          </div>
        )
      })}
    </>
  )
}

function StartsTile({ d, act, still }: { d: HomeData; act: Act; still: boolean }): JSX.Element {
  const timerLeft = useCountdown(d.timer ?? NONE, d.timer?.remaining ?? 0, !!d.timer && !d.timer.paused && !still)
  const focusLeft = useCountdown(d.focus ?? NONE, d.focus?.remaining ?? 0, !!d.focus && !d.focus.paused && !still)
  const open = (a: NotchyAction) => (e: { stopPropagation: () => void }): void => { e.stopPropagation(); act(a) }
  return (
    <>
      <button className={`st timer${d.timer ? ' run' : ''}`} data-notchy-action="open-timer" aria-label={d.timer ? d.timer.label : 'Start a timer'} onClick={open('open-timer')}>
        {d.timer ? <Ring frac={d.timer.total > 0 ? timerLeft / d.timer.total : 0} size={16} stroke={2} /> : <TimerArc />}
        <span className="nm lb">Timer</span><span className="ct lb">{clockText(d.timer ? timerLeft : DEFAULT_TIMER_MIN * 60)}</span>
      </button>
      <button className={`st focus${d.focus ? ' run' : ''}`} data-notchy-action="open-focus" aria-label={d.focus ? 'Focus' : 'Start a focus'} onClick={open('open-focus')}>
        <MoonBadge size={16} />
        <span className="nm lb">{d.focus?.phase === 'break' ? 'Break' : 'Focus'}</span><span className="ct lb">{clockText(d.focus ? focusLeft : DEFAULT_FOCUS_MIN * 60)}</span>
      </button>
    </>
  )
}

function TodoTile({ todos, act }: { todos: Todo[]; act: Act }): JSX.Element {
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const rows = useRef<HTMLDivElement>(null)
  // A blur lets go of the keys a beat later, cancelled by a refocus (the agents box's BOX_KEYS_OFF_MS: letting go on the
  // press of a click lost the click).
  const off = useRef<number | null>(null)
  const cancelOff = (): void => { if (off.current) { window.clearTimeout(off.current); off.current = null } }
  const keysOffSoon = (): void => { cancelOff(); off.current = window.setTimeout(() => { off.current = null; keys(false) }, 250) }
  useEffect(() => () => { cancelOff(); if (adding) keys(false) }, [adding])
  useLayoutEffect(() => { if (adding) { input.current?.focus(); rows.current?.scrollTo({ top: rows.current.scrollHeight }) } }, [adding])
  const done = (): void => { cancelOff(); keys(false); setAdding(false); setText('') }
  const commit = (): void => { const v = text.trim(); if (v) act('todo-add', undefined, v); done() }
  const left = todos.filter((t) => !t.done).length
  return (
    <>
      <div className="hd">
        <span className="t lb">Today</span>
        <span className="n lb">{todos.length ? left : ''}</span>
        <button className="add" data-notchy-action="todo-add" aria-label="Add a line"
          onMouseDown={(e) => { e.stopPropagation(); e.preventDefault() }}
          onClick={(e) => { e.stopPropagation(); if (adding) input.current?.focus(); else { cancelOff(); keys(true); setAdding(true) } }}><PlusGlyph /></button>
      </div>
      <div ref={rows} className="rows">
        {todos.map((t, i) => (
          <div key={t.id} className={`row${t.done ? ' done' : ''}`} data-notchy-action="todo-toggle" role="checkbox" aria-checked={t.done} onClick={(e) => { e.stopPropagation(); act('todo-toggle', i) }}>
            <span className="c"><CheckGlyph /></span>
            <span className="x">{t.text}</span>
            <button className="rmv" data-notchy-action="todo-remove" aria-label={`Remove ${t.text}`} onClick={(e) => { e.stopPropagation(); act('todo-remove', i) }}><CrossGlyph /></button>
          </div>
        ))}
        {adding && (
          <div className="row" onClick={(e) => e.stopPropagation()}>
            <span className="c"><CheckGlyph /></span>
            <input ref={input} data-todo-input value={text} placeholder="New reminder" spellCheck
              onMouseDown={(e) => { e.stopPropagation(); cancelOff(); keys(true); window.setTimeout(() => input.current?.focus(), 30) }}
              onFocus={() => { cancelOff(); keys(true) }}
              onBlur={() => { keysOffSoon(); if (!text.trim()) window.setTimeout(() => setAdding((a) => (input.current && document.activeElement === input.current ? a : false)), 260) }}
              onChange={(e) => setText(e.target.value.slice(0, 200))}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); commit() } else if (e.key === 'Escape') { e.preventDefault(); done() } }} />
          </div>
        )}
      </div>
      {!todos.length && !adding && <div className="empty lb">Nothing yet</div>}
    </>
  )
}

const NONE = {}
/** The preview page's own state for a still frame (scripts/notchy-preview/preview.tsx ?with=edit / page2). */
// typeof window: What's New's notch-home demo draws this Home, and demos-render.test.ts renders it with no window.
const previewHome = (): { edit?: boolean; page?: number } => typeof window === 'undefined' ? {} : (window as unknown as { __nyHome?: { edit?: boolean; page?: number } }).__nyHome ?? {}
/** The jiggle: each tile its own period and offset, as the board's (0.26–0.34 s, −0.3–0 s), fixed per id so it never restarts on a repaint. */
const jig = (id: HomeWidget): CSSProperties => { const i = HOME_WIDGETS.indexOf(id); return { ['--jd' as string]: `${(0.26 + ((i * 37) % 9) / 100).toFixed(3)}s`, ['--jo' as string]: `${(-((i * 53) % 30) / 100).toFixed(3)}s` } }

export function HomeScreen({ view, still, reduce, act }: ScreenProps<'home'>): JSX.Element {
  const d = view.data
  const glass = useGlass()
  const m = d.music
  const art = useSpotifyBackdrop(m ?? NO_MUSIC)
  // The order: main's (Settings), shown at once as the page changes it; a fresh Home from main replaces it.
  const [order, setOrder] = useState<HomeWidget[]>(() => d.widgets ?? [...HOME_WIDGETS])
  const seenWidgets = useRef(d.widgets)
  if (seenWidgets.current !== d.widgets) { seenWidgets.current = d.widgets; setOrder(d.widgets ?? [...HOME_WIDGETS]) }
  // Edit mode is NotchyStage's (the sliders beside the lock, under the card; owner 2026-11-14, "B Floats below"): Home
  // draws no title and no Edit at its top. Without a stage (a lone render) it is local.
  const editCtx = useContext(HomeEdit)
  const [previewEdit] = useState<boolean>(() => !!previewHome().edit)
  const edit = previewEdit || !!editCtx?.edit
  const [page, setPage] = useState<number>(() => previewHome().page ?? 0)
  // Edit on or off starts from the first page, as the old Edit ear did.
  const editSeen = useRef(edit)
  if (editSeen.current !== edit) { editSeen.current = edit; if (page !== 0) setPage(0) }
  const layout: 'all' | 'pages' = view.state === 'pages' ? 'pages' : 'all'
  const [leaving, setLeaving] = useState<HomeWidget[]>([])
  const [arriving, setArriving] = useState<HomeWidget | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  const drag = useRef<{ kind: 'tile'; id: HomeWidget; x0: number; y0: number; l0: number; t0: number; on: boolean; el: HTMLElement } | { kind: 'page'; x0: number; on: boolean } | null>(null)
  const [dragging, setDragging] = useState<HomeWidget | null>(null)
  const [dragPos, setDragPos] = useState<{ left: number; top: number } | null>(null)
  const [pageDx, setPageDx] = useState<number | null>(null)
  const pager = useRef(createPager())

  const shown = homeWidgetsShown(order, d)
  const rows = packHomeRows(shown)
  const paged = layout === 'pages' && !edit
  const pageNow = Math.max(0, Math.min(rows.length - 1, page))
  const frame = useContext(IslandFrame)
  const top = homeGridTop({ pill: !!frame.pill, notchH: frame.notch?.height ?? 32, cardTopPad: PILL_CARD_TOP_PAD })
  const h = homeHeight({ rows: rows.length, layout, edit, top })
  const place = (c: HomeCell, r: number): { left: number; top: number } => ({ left: homeTileX(c.col) + (paged ? r * HOME_W : 0), top: paged ? 0 : r * (HOME_ROW + HOME_GAP) })
  const cells = rows.flatMap((row, r) => row.map((c) => ({ ...c, ...place(c, r) })))
  const sendOrder = (next: HomeWidget[]): void => { setOrder(next); act('home-order', undefined, next.join(',')) }
  const remove = (id: HomeWidget): void => {
    setLeaving((l) => [...l, id])
    window.setTimeout(() => { setLeaving((l) => l.filter((x) => x !== id)); sendOrder(order.filter((x) => x !== id)) }, still || reduce ? 0 : 60)
  }
  const add = (id: HomeWidget): void => { if (order.includes(id)) return; setArriving(id); window.setTimeout(() => setArriving(null), 600); sendOrder([...order, id]) }
  const goPage = (p: number): void => setPage(Math.max(0, Math.min(rows.length - 1, p)))
  const tray = HOME_WIDGETS.filter((id) => !order.includes(id) && homeWidgetsShown([id], d).length)

  // Drag: reorder a tile in edit mode; slide the pages otherwise. The pointer is captured, and the grid marks itself
  // `data-notchy-dragging` so the notch keeps the mouse when the finger runs past the island (NotchIndicator's hit test).
  const onDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    const t = (e.target as HTMLElement).closest<HTMLElement>('.tile')
    if (edit && t && t.dataset.id) {
      if ((e.target as HTMLElement).closest('.rm, input, button')) return
      drag.current = { kind: 'tile', id: t.dataset.id as HomeWidget, x0: e.clientX, y0: e.clientY, l0: parseFloat(t.style.left), t0: parseFloat(t.style.top), on: false, el: t }
    } else if (!edit && paged && rows.length > 1 && !(e.target as HTMLElement).closest('button, input, [role=slider]')) {
      drag.current = { kind: 'page', x0: e.clientX, on: false }
    }
    if (drag.current) grid.current?.setPointerCapture(e.pointerId)
  }
  const onMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const dr = drag.current
    if (!dr) return
    const dx = e.clientX - dr.x0
    if (dr.kind === 'tile') {
      const dy = e.clientY - dr.y0
      if (!dr.on) { if (Math.hypot(dx, dy) < 4) return; dr.on = true; setDragging(dr.id) }
      setDragPos({ left: dr.l0 + dx, top: dr.t0 + dy })
      const gr = grid.current?.getBoundingClientRect()
      if (!gr) return
      const px = e.clientX - gr.left, py = e.clientY - gr.top
      const over = cells.find((c) => c.id !== dr.id && px >= c.left && px <= c.left + homeTileW(c.id) && py >= c.top && py <= c.top + HOME_ROW)
      if (over) {
        const next = movedWidget(order, dr.id, order.indexOf(over.id))
        if (next.join() !== order.join()) setOrder(next)
      }
    } else {
      if (!dr.on) { if (Math.abs(dx) < 4) return; dr.on = true }
      setPageDx(dx)
    }
  }
  const onUp = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const dr = drag.current
    if (!dr) return
    drag.current = null
    if (dr.kind === 'tile') {
      setDragging(null); setDragPos(null)
      if (dr.on) act('home-order', undefined, order.join(','))
    } else {
      const dx = e.clientX - dr.x0
      setPageDx(null)
      if (dr.on && Math.abs(dx) > 60) goPage(pageNow + (dx < 0 ? 1 : -1))
    }
  }
  const onCancel = (): void => { drag.current = null; setDragging(null); setDragPos(null); setPageDx(null) }
  useEffect(() => {
    const el = grid.current
    if (!el || edit || !paged) return
    // A swipe's RUN pages, not one event (shared/notch-swipe.ts createPager, 2026-11-14): a run toward a page there is
    // is claimed and prevented to its end, tail included, and pages once; a run toward no page (past the first or the
    // last) is left alone, so the notch's own swipe takes it to Agents (NotchIndicator). One swipe never pages AND switches.
    const onWheel = (e: WheelEvent): void => {
      const r = pager.current(e.deltaX, e.deltaY, performance.now(), (w) => { const to = pageNow + (w === 'next' ? 1 : -1); return to >= 0 && to <= rows.length - 1 })
      if (!r.take) return
      e.preventDefault()
      if (r.way) goPage(pageNow + (r.way === 'next' ? 1 : -1))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })
  // "Music only" (Settings): the vinyl card alone. AFTER every hook above — an early return before the wheel effect
  // rendered fewer hooks than the widget Home and crashed the notch page (React #300, e2e notchy-screens home.music).
  if (view.state === 'music' && m) {
    const spotify = m.source === 'spotify'
    return (
      <Island testId={`home.${view.state}`} box={PLAYER_BOX} still={still} reduce={reduce} shadow={glass ? GLASS_UNDER : true} notchCover glass background={spotify ? art.background : undefined}>
        {glass && (spotify ? <Frost wash={art.wash} /> : <Frost wash={HOME_WASH} dim={HOME_DIM} />)}
        <VinylBody d={m} act={act} still={still} reduce={reduce} glass={glass} onHome />
      </Island>
    )
  }
  const setLayout = (l: 'all' | 'pages') => (e: { stopPropagation: () => void }): void => { e.stopPropagation(); if (l !== layout) act('home-layout', undefined, l) }
  const gridX = paged ? -pageNow * HOME_W + (pageDx ?? 0) : 0
  const spring = { ['--spring' as string]: SPRING_SOFT } as CSSProperties
  return (
    <Island testId={`home.${view.state}`} box={{ w: HOME_W, h, r: 40 }} still={still} reduce={reduce} shadow={glass ? GLASS_UNDER : true} notchCover glass>
      {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
      <div className={`ny-home${glass ? ' glass' : ''}${edit ? ' edit' : ''}${still ? ' still' : ''}${reduce ? ' reduce' : ''}`} style={spring} data-home-layout={layout} data-home-edit={edit ? '' : undefined}>
        <div ref={grid} className={`grid${pageDx !== null ? ' drag' : ''}`} style={{ top, height: paged ? HOME_ROW : homeRowsH(rows.length), transform: paged ? `translateX(${gridX}px)` : undefined }}
          data-notchy-dragging={dragging || pageDx !== null ? '' : undefined}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}>
          {cells.map((c) => {
            const isDrag = dragging === c.id && dragPos
            const pos = isDrag ? dragPos : { left: c.left, top: c.top }
            const cls = `tile ${c.id}${HOME_WIDGET_SPAN[c.id] === 2 ? ' w2' : ''}${leaving.includes(c.id) ? ' out' : ''}${arriving === c.id ? ' in' : ''}${isDrag ? ' drag' : ''}`
            return (
              <div key={c.id} className={cls} data-id={c.id} data-home-tile={c.id} style={{ ...pos, ...jig(c.id), ...(isDrag ? { transition: 'transform .2s' } : {}) }}>
                {/* The whole music tile opens Notchy's own player (owner, 2026-11-14: "anywhere… EXCEPT the progress bar and
                    the play/pause, next and previous"; never the Spotify app) — those four stop their own click. Not while editing. */}
                {/* 2026-11-15 (owner: "there's a dead spot on the music tile… make sure the whole tile responds"; e2e
                    tile-dead-spots): with nothing playing only the record, Play and Playlists answered — the name and the
                    space around them did nothing. There is no player to open then, so the tile's empty space does what its
                    record does: plays the app last heard. Not while its playlists are up (their own list and ✕). */}
                <div className={`clip${c.id === 'music' && m?.changing ? ' changing' : ''}`} {...(c.id === 'music' && !edit && (m || d.musicIdle) ? { 'data-notchy-action': m ? 'open-music' : 'music-play', onClick: (e: { stopPropagation: () => void; target: EventTarget }) => { e.stopPropagation(); if (m) act('open-music'); else if (!(e.target as HTMLElement).closest('[data-home-playlists]')) act('music-play') } } : {})}>
                  {c.id === 'music' && m && <MusicTile m={m} act={act} still={still} reduce={reduce} />}
                  {c.id === 'music' && !m && d.musicIdle && <IdleMusicTile idle={d.musicIdle} act={act} still={still} reduce={reduce} />}
                  {c.id === 'battery' && <BatteryTile d={d} />}
                  {c.id === 'toggles' && <TogglesTile d={d} act={act} />}
                  {c.id === 'starts' && <StartsTile d={d} act={act} still={still} />}
                  {c.id === 'todo' && <TodoTile todos={d.todos ?? []} act={act} />}
                </div>
                <button className="rm" data-home-remove={c.id} aria-label={`Remove ${HOME_WIDGET_NAMES[c.id]}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); remove(c.id) }} />
              </div>
            )
          })}
        </div>
        {paged && rows.length > 1 && (
          <div className="dots" style={{ top: top + HOME_ROW + HOME_DOTS.above }}>
            {rows.map((_, i) => <i key={i} className={i === pageNow ? 'on' : ''} role="button" aria-label={`Page ${i + 1}`} onClick={(e) => { e.stopPropagation(); goPage(i) }} />)}
          </div>
        )}
        <div className="tray" style={{ top: top + homeRowsH(rows.length) + HOME_TRAY.above }}>
          <span className="lb">Add</span>
          <span className="chips">
            {tray.length ? tray.map((id) => { const I = CHIP_ICON[id]; return <button key={id} className="chip" data-home-add={id} onClick={(e) => { e.stopPropagation(); add(id) }}><span className="ic"><I /></span><b className="lb">{HOME_WIDGET_NAMES[id]}</b></button> })
              : <span className="empty lb">Everything is on Home</span>}
          </span>
          <span className="seg">
            <i className={layout === 'all' ? 'on' : ''} role="button" data-home-layout-pick="all" onClick={setLayout('all')}>Everything</i>
            <i className={layout === 'pages' ? 'on' : ''} role="button" data-home-layout-pick="pages" onClick={setLayout('pages')}>Pages</i>
          </span>
        </div>
      </div>
    </Island>
  )
}

/** For the backdrop hook when Home has no music (hooks run every render). */
const NO_MUSIC: MusicData = { title: '', artist: '', elapsed: 0, duration: 0, playing: false, source: 'apple' }
/** The board's grid, re-exported for the tests that pin the tile geometry. */
export const HOME_GRID = { pad: HOME_PAD, col: HOME_COL, row: HOME_ROW, gap: HOME_GAP } as const
