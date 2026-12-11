// The music player's parts, shared by the Music card (MusicScreen.tsx) and Home's music tile (HomeScreen.tsx): the
// SF-style transport glyphs, Spotify's control shapes, the album art, the lyrics mark, the draggable bar, and the two
// card bodies — the vinyl player (VinylBody) and the lyrics card (LyricsBody), both the owner's approved home-v2 board
// (2026-11-13: "I like the way you made the lyrics. They look great"). The glyphs are the mockups' own SVG, verbatim
// (music.html v4, music-home-lyrics.html v6); the record is Vinyl.tsx. The Apple and Spotify card bodies of v4/v6
// are gone: the vinyl is the ONLY player look, in the Music look or the Spotify look (its mark, its control shapes).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { MusicData } from '../../../../shared/notchy-view'
import { clockText } from '../../../../shared/notchy-view'
import { artPalette, lyricsBackdrop, type Rgb } from '../../../../shared/notchy-art-palette'
import { AURORA_PASSED, auroraColours, auroraWhileDecoding, backdropFromColour, dominantColour, parseCssColour, rgbToHsl, spotifyBackdrop, type ArtBackdrop, type Hsl } from '../../../../shared/notchy-art-colour'
import type { NotchyAction } from '../types'
import { FakeCover } from './FakeCover'
import { SPRING_SOFT, Vinyl } from './Vinyl'
import { Wave } from './Wave'
import { queueView } from '../../../../shared/notchy-music-queue'

const G = '#e6e6e6'
const W = '#ffffff'

/* ---------- SF-style transport glyphs (backward.fill / pause.fill / forward.fill) ---------- */
export const Rew = (): JSX.Element => <svg viewBox="0 0 34 21"><g fill={G} stroke={G} strokeWidth="2.6" strokeLinejoin="round"><path d="M16.2 2.2 L2.2 10.5 L16.2 18.8 Z" /><path d="M32.6 2.2 L18.6 10.5 L32.6 18.8 Z" /></g></svg>
export const Ff = (): JSX.Element => <svg viewBox="0 0 34 21"><g fill={G} stroke={G} strokeWidth="2.6" strokeLinejoin="round"><path d="M1.4 2.2 L15.4 10.5 L1.4 18.8 Z" /><path d="M17.8 2.2 L31.8 10.5 L17.8 18.8 Z" /></g></svg>
export const Pause = (): JSX.Element => <svg viewBox="0 0 25 33.5"><rect x="0" y="0" width="10" height="33.5" rx="3" fill={G} /><rect x="15" y="0" width="10" height="33.5" rx="3" fill={G} /></svg>
// play.fill at the pause's optical size (the mockup drew only the playing state).
export const Play = (): JSX.Element => <svg viewBox="0 0 25 33.5"><path d="M2.5 2.2 C2.5 .6 4.2 -.3 5.6 .6 L23.4 15.1 C24.6 16 24.6 17.5 23.4 18.4 L5.6 32.9 C4.2 33.8 2.5 32.9 2.5 31.3 Z" fill={G} /></svg>

/* ---------- Spotify's glyphs ---------- */
// Drawn for Notchy in Spotify's style (owner, 2026-11-14: "Spotify-like icons"; our own SVG, not their assets): the two
// crossing arrows, the bar-and-triangle skips, the queue's pill over lines. `currentColor`, so a lit button is green.
export const Shuffle = (): JSX.Element => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h3.4c1.5 0 2.9.8 3.7 2l3.8 6c.8 1.2 2.2 2 3.7 2H20" /><path d="M3 17h3.4c1.5 0 2.9-.8 3.7-2l3.8-6c.8-1.2 2.2-2 3.7-2H20" /><path d="M17.4 4.4 20 7l-2.6 2.6M17.4 14.4 20 17l-2.6 2.6" /></svg>
export const Prev = (): JSX.Element => <svg viewBox="0 0 24 24" fill={W}><rect x="4" y="4.5" width="2.4" height="15" rx="1.2" /><path d="M20 5.7v12.6c0 .9-1 1.4-1.7.9l-9.2-6.3c-.6-.4-.6-1.4 0-1.8l9.2-6.3c.7-.5 1.7 0 1.7.9z" /></svg>
export const Next = (): JSX.Element => <svg viewBox="0 0 24 24" fill={W}><rect x="17.6" y="4.5" width="2.4" height="15" rx="1.2" /><path d="M4 5.7v12.6c0 .9 1 1.4 1.7.9l9.2-6.3c.6-.4.6-1.4 0-1.8L5.7 4.8C5 4.3 4 4.8 4 5.7z" /></svg>
export const Queue = (): JSX.Element => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="3.9" y="3.4" width="16.2" height="6.2" rx="3.1" /><path d="M3.9 14h16.2M3.9 19h16.2" /></svg>
export const PauseBlack = (): JSX.Element => <svg viewBox="0 0 17 17" fill="#000"><rect x="2.5" y="1.5" width="4.4" height="14" rx="1" /><rect x="10.1" y="1.5" width="4.4" height="14" rx="1" /></svg>
export const PlayBlack = (): JSX.Element => <svg viewBox="0 0 17 17" fill="#000"><path d="M4.5 2.2 C4.5 1.4 5.4 .9 6.1 1.4 L15 7.7 C15.6 8.1 15.6 8.9 15 9.3 L6.1 15.6 C5.4 16.1 4.5 15.6 4.5 14.8 Z" /></svg>
// Spotify's icon, monochrome white (the mockup's: the icon subpath of Spotify's guide logo).
/** Clickable on the big card (owner, 2026-11-13): the logo, like the title, opens Spotify itself. */
export const SpotifyIcon = ({ onClick }: { onClick?: (e: { stopPropagation: () => void }) => void } = {}): JSX.Element => <svg className="logo" viewBox="381 194 283 283" {...(onClick ? { onClick, role: 'button', 'aria-label': 'Open Spotify', 'data-notchy-action': 'open-player', style: { cursor: 'default' } } : {})}><path fill="#fff" d="M528.196 197.111C451.892 194.088 387.578 253.373 384.55 329.525C381.522 405.686 440.925 469.867 517.229 472.889C593.536 475.912 657.845 416.63 660.874 340.47C663.903 264.318 604.502 200.133 528.196 197.111ZM586.564 399.272C584.84 402.294 581.49 403.813 578.237 403.357C577.233 403.216 576.239 402.888 575.305 402.357C557.03 391.974 537.112 385.216 516.106 382.269C495.101 379.323 474.089 380.34 453.654 385.294C449.223 386.367 444.759 383.654 443.683 379.231C442.607 374.809 445.327 370.354 449.757 369.28C472.229 363.833 495.325 362.714 518.404 365.951C541.485 369.188 563.377 376.618 583.473 388.035C587.435 390.287 588.819 395.318 586.564 399.272ZM604.736 363.045C601.916 368.248 595.402 370.187 590.191 367.371C568.802 355.824 545.65 348.244 521.377 344.839C497.105 341.435 472.756 342.353 449.007 347.568C447.722 347.85 446.439 347.89 445.208 347.717C440.895 347.112 437.21 343.903 436.219 339.409C434.946 333.632 438.605 327.917 444.394 326.646C470.648 320.88 497.554 319.865 524.365 323.625C551.176 327.386 576.76 335.764 600.402 348.528C605.616 351.343 607.556 357.842 604.736 363.045ZM624.878 322.208C622.225 327.3 616.707 329.94 611.32 329.184C609.873 328.981 608.435 328.533 607.065 327.823C582.164 314.9 555.343 306.356 527.349 302.43C499.356 298.503 471.215 299.338 443.709 304.91C436.558 306.357 429.587 301.748 428.136 294.612C426.686 287.477 431.304 280.519 438.454 279.07C468.908 272.901 500.054 271.976 531.026 276.32C561.999 280.665 591.683 290.122 619.253 304.43C625.725 307.789 628.243 315.749 624.878 322.208Z" /></svg>
/** The lyrics mark (v6, home-v2): a quote bubble — Spotify's white 70 % at rest and green open; Apple's 66 % at rest and white open. */
export const LyricsMark = ({ on, apple }: { on: boolean; apple?: boolean }): JSX.Element => {
  const c = apple ? (on ? '#fff' : 'rgba(255,255,255,.66)') : on ? 'var(--sp-green)' : 'rgba(255,255,255,.7)'
  return <svg viewBox="0 0 20 20" fill="none"><path d="M4.2 2.6h11.6A2.6 2.6 0 0 1 18.4 5.2v7.4a2.6 2.6 0 0 1-2.6 2.6H9.3l-3.9 3v-3H4.2a2.6 2.6 0 0 1-2.6-2.6V5.2a2.6 2.6 0 0 1 2.6-2.6z" stroke={c} strokeWidth="1.7" strokeLinejoin="round" /><path d="M6.2 10.6c0-1.7.7-2.9 2.2-3.6l.5.8c-.8.4-1.3 1-1.4 1.7h1.3v2.1H6.2zM10.9 10.6c0-1.7.7-2.9 2.2-3.6l.5.8c-.8.4-1.3 1-1.4 1.7h1.3v2.1h-2.6z" fill={c} /></svg>
}

/** The album art: the runtime picture from the Mac, else the invented cover. */
export function Art({ src, onOpen }: { src?: string; onOpen?: (e: { stopPropagation: () => void }) => void }): JSX.Element {
  return (
    <div className="art" {...(onOpen ? { 'data-notchy-action': 'open-player', role: 'button', 'aria-label': 'Open the player', onClick: onOpen } : {})}>
      {src ? <img src={src} alt="" draggable={false} /> : <FakeCover />}
    </div>
  )
}

/**
 * A click on the song itself — its art, title or artist — opens the app playing it (owner, 2026-11-13: "when you click
 * on the link it should actually pop up Spotify"). Main opens Spotify or Music by bundle id; the card goes so the app is
 * seen. Everything else on the card keeps its own click.
 */
export const openPlayer = (act: Act) => (e: { stopPropagation: () => void }): void => { e.stopPropagation(); act('open-player') }
const SONG_LINK = { 'data-notchy-action': 'open-player', role: 'button' } as const

export type Act = (action: NotchyAction, index?: number, text?: string) => void
/** How far the track has played, 0–1, at `elapsed` seconds (the live count, useElapsed). */
export const playedOf = (d: MusicData, elapsed = d.elapsed): number => (d.duration > 0 ? Math.min(1, elapsed / d.duration) : 0)

/**
 * The track's position, running by itself between main's repaints (owner's third try, 2026-11-13: the scrubber and
 * the times sat still): `elapsed` plus the seconds since this data arrived, while `playing` and not `still`, capped at
 * the duration; paused, it is the data's own. A new data object from main resets it. Ticks once a second, only while
 * playing and mounted (no timer at idle).
 */
export function useElapsed(d: MusicData, still: boolean): number {
  const arrived = useRef<{ d: MusicData; at: number }>({ d, at: Date.now() })
  if (arrived.current.d !== d) arrived.current = { d, at: Date.now() }
  const [, tick] = useState(0)
  const run = d.playing && !still
  useEffect(() => {
    if (!run) return
    const id = window.setInterval(() => tick((n) => n + 1), 1000)
    return () => window.clearInterval(id)
  }, [run, d])
  if (!run) return d.elapsed
  return Math.min(d.duration, d.elapsed + (Date.now() - arrived.current.at) / 1000)
}

/** The Apple player's three transport buttons (.tr .rew / .pause / .ff — the screen's CSS places them). */
export function Transport({ d, act }: { d: MusicData; act: Act }): JSX.Element {
  const stop = (e: { stopPropagation: () => void }): void => e.stopPropagation()
  return (
    <>
      <button className="tr rew" data-notchy-action="previous" onClick={(e) => { stop(e); act('previous') }} aria-label="Previous"><Rew /></button>
      <button className="tr pause" data-notchy-action="play-pause" onClick={(e) => { stop(e); act('play-pause') }} aria-label={d.playing ? 'Pause' : 'Play'}>{d.playing ? <Pause /> : <Play />}</button>
      <button className="tr ff" data-notchy-action="next" onClick={(e) => { stop(e); act('next') }} aria-label="Next"><Ff /></button>
    </>
  )
}

/**
 * Where the bar and the times stand: the dragged second while the bar is in hand, kept after the release until main's
 * next paint brings the player's new position (else it would flash back for a beat), else the live `elapsed`.
 */
export function useScrubAt(d: MusicData, elapsed: number): [number, (s: number | null) => void] {
  const [held, setHeld] = useState<number | null>(null)
  useEffect(() => { setHeld(null) }, [d])
  return [held ?? elapsed, setHeld]
}

/**
 * The song's bar, draggable (owner, 2026-11-13: "I wish that the bar was actually interactive, you should be able to
 * change the actual time of the song"). Down anywhere on it (a taller invisible band takes the finger) and the knob and
 * times follow; let go and `seek` goes with the second. The drag holds the pointer (capture) and marks itself
 * `data-notchy-dragging`, so the notch keeps the mouse when the finger runs past the island (NotchIndicator's hit test).
 * `className` keeps each card's own bar look and place (.scrub, .bar).
 */
export function Scrub({ className, d, at, act, onAt }: { className: string; d: MusicData; at: number; act: Act; onAt: (s: number | null) => void }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  // The finger's own second, kept here through the drag (2026-11-15, owner: "when I change the time of the song, it
  // won't actually do it sometimes"): a repaint mid-drag (a lyrics line, a player report) used to clear the parent's
  // held value and snap the knob back, and a drag whose pointer capture was lost (the island re-laid out under the
  // finger) ended with no `seek` at all. Now the drag's value wins while it runs, and a lost capture still seeks.
  const [dragAt, setDragAt] = useState<number | null>(null)
  const last = useRef<number | null>(null)
  const secAt = (x: number): number => {
    const r = ref.current?.getBoundingClientRect()
    return r && r.width > 0 ? Math.max(0, Math.min(1, (x - r.left) / r.width)) * d.duration : at
  }
  const move = (s: number): void => { last.current = s; setDragAt(s); onAt(s) }
  const commit = (s: number | null): void => {
    last.current = null
    setDragging(false)
    setDragAt(null)
    if (s === null) { onAt(null); return }
    onAt(s)
    act('seek', Math.round(s))
  }
  const shownAt = dragging && dragAt !== null ? dragAt : at
  const frac = playedOf(d, shownAt)
  return (
    <div
      ref={ref}
      className={`${className} seekable${dragging ? ' dragging' : ''}`}
      data-notchy-dragging={dragging ? '' : undefined}
      role="slider" aria-label="Song position" aria-valuemin={0} aria-valuemax={Math.round(d.duration)} aria-valuenow={Math.round(shownAt)}
      onPointerDown={(e) => {
        if (!(d.duration > 0)) return
        e.stopPropagation()
        try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* the pointer is gone; the up below still seeks */ }
        setDragging(true)
        move(secAt(e.clientX))
      }}
      onPointerMove={(e) => { if (dragging) move(secAt(e.clientX)) }}
      onPointerUp={(e) => { if (dragging) commit(secAt(e.clientX)) }}
      // Capture lost without an up (the window re-laid out, the finger left the island): seek where it was.
      onLostPointerCapture={() => { if (dragging && last.current !== null) commit(last.current) }}
      onPointerCancel={() => { if (dragging) commit(last.current) }}
      onClick={(e) => e.stopPropagation()}
    >
      <i style={{ width: `${frac * 100}%` }} />
      <b className="knob" style={{ left: `${frac * 100}%` }} />
    </div>
  )
}

/**
 * The content swapped between the player and the lyrics without a remount (the mockups' cross): the old content blurs
 * out (150 ms), the parts swap, the new blurs in (280 ms after 80) while the island's own spring runs. `still` draws
 * the new at once; `reduce` crosses with fades only. Keyed on `k`.
 */
export function Cross({ k, still, reduce, children }: { k: string; still: boolean; reduce: boolean; children: (k: string) => ReactNode }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(k)
  const crossing = useRef(false)
  useLayoutEffect(() => {
    if (shown === k) return
    const el = ref.current
    if (!el || still) { setShown(k); return }
    crossing.current = true
    const out = reduce
      ? el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards', easing: 'ease-in' })
      : el.animate([{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(8px)' }], { duration: 150, fill: 'forwards', easing: 'ease-in' })
    out.onfinish = () => setShown(k)
    return () => { out.onfinish = null; out.cancel() }
  }, [k, shown, still, reduce])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !crossing.current) return
    crossing.current = false
    for (const a of el.getAnimations()) a.cancel()
    // `both`: the out animation is gone, so the fill holds the swapped parts invisible through the 80 ms delay
    // (with `forwards` they flashed sharp for a frame — seen in the real-time frames, 2026-11-12).
    if (reduce) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, fill: 'both', easing: 'ease' })
    else el.animate([{ opacity: 0, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(0px)' }], { duration: 280, delay: 80, fill: 'both', easing: 'cubic-bezier(.3,.7,.3,1)' })
  }, [shown, reduce])
  return <div ref={ref} style={{ position: 'absolute', inset: 0 }}>{children(still ? k : shown)}</div>
}

/**
 * The Spotify-style transport (player.html, lyrics.html): prev, the white play disc, next. On the player card the two
 * extras sit round them, and only these two (owner, 2026-11-14): Shuffle — green with a dot under it while on, the
 * player's own state (main reads it) — and Queue, which opens the up-next view and lights green while it is open.
 */
function SpotifyTransport({ d, act, extras }: { d: MusicData; act: Act; extras?: { queueOpen: boolean; toggleQueue: () => void } }): JSX.Element {
  const stop = (e: { stopPropagation: () => void }): void => e.stopPropagation()
  return (
    <>
      {extras && <button className={`ctl shuffle${d.shuffle ? ' on' : ''}`} data-notchy-action="shuffle" aria-label="Shuffle" aria-pressed={!!d.shuffle} onClick={(e) => { stop(e); act('shuffle') }}><Shuffle /></button>}
      <button className="ctl prev" data-notchy-action="previous" onClick={(e) => { stop(e); act('previous') }} aria-label="Previous"><Prev /></button>
      <button className="ctl play" data-notchy-action="play-pause" onClick={(e) => { stop(e); act('play-pause') }} aria-label={d.playing ? 'Pause' : 'Play'}>{d.playing ? <PauseBlack /> : <PlayBlack />}</button>
      <button className="ctl next" data-notchy-action="next" onClick={(e) => { stop(e); act('next') }} aria-label="Next"><Next /></button>
      {extras && <button className={`ctl queue${extras.queueOpen ? ' on' : ''}`} data-notchy-action="music-queue" aria-label="Queue" aria-pressed={extras.queueOpen} onClick={(e) => { stop(e); extras.toggleQueue() }}><Queue /></button>}
    </>
  )
}

/** The Queue view, in the record's place while it is open: the songs up next, or the one line that stands for them. */
function QueueList({ d }: { d: MusicData }): JSX.Element {
  const q = queueView(d)
  return (
    <div className="queue-list" data-music-queue>
      <div className="qh">Up next</div>
      {'rows' in q
        ? q.rows.map((r, i) => <div key={`${i}:${r.title}`} className="qr"><b>{r.title}</b><span>{r.artist}</span></div>)
        : <div className="qe">{q.line}</div>}
    </div>
  )
}

/** The lyrics button, only when the song has lyrics: into the lyrics card, and back (main answers `lyrics`). */
function LyricsButton({ d, on, act }: { d: MusicData; on: boolean; act: Act }): JSX.Element | null {
  if (!d.lyrics) return null
  return <button className="lyr" data-notchy-action="lyrics" onClick={(e) => { e.stopPropagation(); act('lyrics') }} aria-label={on ? 'Hide lyrics' : 'Lyrics'} aria-pressed={on}><LyricsMark on={on} apple={d.source !== 'spotify'} /></button>
}

/**
 * The vinyl player (home-v2 player.html, 350 × 272): the record 104 at (19, 52) with the arm on it while the song plays,
 * the title and artist beside it, and the passed transport and progress under them — Apple's backward / pause / forward
 * with the scrub and the times beside it and the now-playing bars in the Music look; Spotify's shuffle / prev / white
 * play disc / next / repeat, the thin bar with the times under it and the white mark when Spotify plays — the source
 * stays unmistakable (owner, 2026-11-12). The title (and Spotify's logo) opens the app playing it — one place, since
 * 2026-11-13 (owner: "when you click on the spotify thing it never expands to just show spotify, it only brings you to
 * the spotify app": Home's tile now opens THIS card, and the record here is no longer a link); the bar is
 * draggable (Scrub). No liked check: no honest route to like a song from outside Spotify (2026-11-13).
 */
export function VinylBody({ d, act, still, reduce, glass, onHome }: { d: MusicData; act: Act; still: boolean; reduce: boolean; glass?: boolean; onHome?: boolean }): JSX.Element {
  const [elapsed, setAt] = useScrubAt(d, useElapsed(d, still))
  const [queueOpen, setQueueOpen] = useState(false)
  const toggleQueue = (): void => { if (!queueOpen) act('music-queue'); setQueueOpen(!queueOpen) }
  const spotify = d.source === 'spotify'
  const moving = d.playing && !still && !reduce
  // On Home ("Music only", the player as Home's tile) the song opens Notchy's own card, never the app (owner,
  // 2026-11-14: "it must NOT open the Spotify app"); on the card itself the title and the mark open the app.
  const song = onHome ? (e: { stopPropagation: () => void }): void => { e.stopPropagation(); act('open-music') } : openPlayer(act)
  const songLink = onHome ? { 'data-notchy-action': 'open-music', role: 'button' } as const : SONG_LINK
  return (
    <div data-changing={d.changing ? '' : undefined} className={`ny-music vinyl${d.changing ? ' changing' : ''} ${spotify ? 'spotify' : 'music'}${glass ? ' glass' : ''}${queueOpen ? ' q' : ''}`} {...(onHome ? { onClick: song } : {})}>
      {spotify && <SpotifyIcon onClick={onHome ? undefined : openPlayer(act)} />}
      {queueOpen ? <QueueList d={d} /> : <>
      <Vinyl d={104} left={19} top={52} playing={d.playing} progress={playedOf(d, elapsed)} still={still} reduce={reduce} art={d.art} {...(onHome ? { onClick: song, action: 'open-music', label: `${d.title} — open the player` } : {})} />
      <div className="meta">
        <div className="title" {...songLink} onClick={song}>{d.title}</div>
        <div className="artist" {...(onHome ? { ...songLink, onClick: song } : {})}>{d.artist}</div>
      </div>
      </>}
      {!spotify && !queueOpen && <Wave className="wave" w={20} h={14} bw={2.2} pitch={3.55} heights={[3.7, 7.8, 8.9, 7.8, 12.9, 10.3]} colour="#fff" moving={moving} />}
      {!queueOpen && <LyricsButton d={d} on={false} act={act} />}
      <div className="time l">{clockText(elapsed)}</div>
      <Scrub className="bar" d={d} at={elapsed} act={act} onAt={setAt} />
      <div className="time r">-{clockText(d.duration - elapsed)}</div>
      <SpotifyTransport d={d} act={act} extras={{ queueOpen, toggleQueue }} />
    </div>
  )
}

/* ---------- the lyrics card (home-v2 lyrics.html, 620 × 250) ---------- */
/** The stack's geometry (lyrics.html): the lit line's top, the gap between lines, the neighbours' scale. */
const LYRIC_ANCHOR = 56
const LYRIC_GAP = 11
const LYRIC_SCALE = 0.78

/**
 * The lyrics card: the record 112 on the left, the lines in a 436-pt column on the right — the line being sung big
 * and bold white, the lines around it dimmer and more blurred with distance, the stack moving on the line timing — and
 * along the bottom the same previous / play-pause / next and the draggable bar with the times. The song's colours move
 * slowly behind it (the aurora, from `lyricsColors`, else the cover's colour, else the passed four). Lines are laid out
 * from their MEASURED heights, so a wrapped line never overlaps the next (the live app's bug the board fixed by
 * construction). The lit lyrics mark at the right end of the control row goes back to the player.
 */
/** The last fields a lyrics card painted from a real palette: the next song waits on these, not on the passed four. */
let lastAurora: readonly string[] | null = null
/** The lyrics card's colour layer: the song's four colours as soft moving fields (lyrics.html .aurora); still under `still`. */
export function Aurora({ d, still }: { d: MusicData; still: boolean }): JSX.Element {
  // The cover's 2–3 distinct colours first (shared/notchy-art-palette.ts, 2026-11-15): a soft gradient under the same
  // moving fields, each colour darkened only as far as white lyrics need. No readable art → today's colours.
  const fromArt = lyricsBackdrop(useArtPalette(d.art))
  const palette = useAurora(d)
  // 2026-11-15 (owner: each song flashed the passed colours before its cover's gradient): until this cover is decoded
  // (artColours has it once settled, readable or not), the previous song's fields or a neutral dark — never the passed
  // four; the fields' colour cross-fades 300 ms (music.css) when the palette lands.
  const settled = !d.art || artColours.has(d.art)
  const ready = fromArt ? fromArt.fields : settled && (d.lyricsColors || artHsls.get(d.art ?? '')) ? palette : null
  const fields = auroraWhileDecoding({ hasArt: !!d.art, settled, ready, previous: lastAurora })
  if (ready) lastAurora = ready
  return <div className={`ny-aurora${still ? ' still' : ''}${fromArt ? ' art' : ''}`} data-aurora-waiting={!settled ? '' : undefined} aria-hidden style={fromArt ? { background: fromArt.background } : undefined}>{fields.map((c, i) => <i key={i} className={`b${i + 1}`} style={{ backgroundColor: c }} />)}</div>
}

/**
 * The song's name while lyrics play (owner, 2026-11-15: he wants the title or artist visible). Two looks, his pick still
 * open (renders: .claude/notch-looks/lyrics-title-2026-11-15/a.png, b.png): 'a' a small "Title · Artist" line just above
 * the bar on the left of the lyrics column; 'b' the same line as a quiet header at the top of the lyrics column. 'a'
 * until he picks. With no lyrics the title already fills the area, so the line is not drawn.
 */
export const LYRICS_TITLE_LOOK: 'a' | 'b' = 'a'

/** The lyrics area has nothing to show (no lyrics for this song, or not loaded yet): it shows the title instead. */
export function lyricsAreaEmpty(w: { lines: readonly string[] }): boolean {
  return !w.lines.some((l) => l.trim())
}

export function LyricsBody({ d, act, still, reduce, glass }: { d: MusicData; act: Act; still: boolean; reduce: boolean; glass?: boolean }): JSX.Element {
  const [elapsed, setAt] = useScrubAt(d, useElapsed(d, still))
  const spotify = d.source === 'spotify'
  const box = useRef<HTMLDivElement>(null)
  const w = d.lyricsWindow ?? (d.lyrics ? { lines: d.lyrics.filter(Boolean), current: 0 } : { lines: [], current: -1 })
  // Keyed by the line's place in the SONG (2026-11-15, owner: "for some songs they skip, the animation is weird"): keyed
  // by its place in the window, every line remounted each time the window slid, so nothing glided — the stack jumped.
  // With stable keys each line's `top` transition retargets from wherever it is, so a fast run of lines glides to the
  // latest instead of restarting per line.
  const win = { ...w, from: w.from ?? 0 }
  const cur = win.current
  // The stack: every line is laid out at 22/27 (the neighbours at 128.2 % width, scaled .78 — a transform, so the
  // layout heights × .78 are the visual heights the stack is built from); tops from those heights, the lit line at the anchor.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const lines = Array.from(el.querySelectorAll<HTMLElement>('.ln'))
    if (!lines.length) return
    const i = Math.max(0, cur)
    const h = lines.map((l) => l.offsetHeight)
    const vis = (k: number): number => h[k] * (k === i && cur >= 0 ? 1 : LYRIC_SCALE)
    // Before the first line: the lines to come stack from the anchor down, none lit.
    const anchor = cur >= 0 ? LYRIC_ANCHOR : LYRIC_ANCHOR + 27 * (1 - LYRIC_SCALE)
    lines[i].style.top = `${anchor}px`
    let up = anchor
    for (let k = i - 1; k >= 0; k--) { up -= vis(k) + LYRIC_GAP; lines[k].style.top = `${up}px` }
    let dn = anchor + vis(i) + LYRIC_GAP
    for (let k = i + 1; k < lines.length; k++) { lines[k].style.top = `${dn}px`; dn += vis(k) + LYRIC_GAP }
  }, [win.lines.join('\n'), cur])
  return (
    <div data-changing={d.changing ? '' : undefined} className={`ny-music lyrics tl-${LYRICS_TITLE_LOOK}${d.changing ? ' changing' : ''} ${spotify ? 'spotify' : 'music'}${glass ? ' glass' : ''}${still || reduce ? ' still' : ''}`} style={{ ['--spring-soft' as string]: SPRING_SOFT }}>
      {/* On the black look the colour layer is the card's own first layer; on the glass it is the frost's tint, under the rim and the notch fade (MusicScreen). */}
      {!glass && <Aurora d={d} still={still || reduce} />}
      {spotify && <SpotifyIcon />}
      <Vinyl d={112} left={24} top={44} playing={d.playing} progress={playedOf(d, elapsed)} still={still} reduce={reduce} art={d.art} onClick={openPlayer(act)} label={`${d.title} — open the player`} />
      <div ref={box} className="stack" aria-live="off">
        {win.lines.map((text, k) => {
          const dist = cur < 0 ? Math.min(3, k + 1) : Math.abs(k - cur)
          return <div key={win.from + k} className={`ln${dist ? ` d${Math.min(3, dist)}` : ''}${cur >= 0 && k < cur ? ' past' : ''}`}>{text || '\u00a0'}</div>
        })}
      </div>
      {/* No lyrics (none found, or still loading): the song's title and artist fill the lyrics area, in the lit line's
          and the next line's type (owner, 2026-11-15: "make it relatively big, so it still looks aesthetic"). Always
          mounted, so it cross-fades with the lines. */}
      <div className={`nolyr${lyricsAreaEmpty(win) ? ' on' : ''}`} aria-hidden={!lyricsAreaEmpty(win)} data-lyrics-title>
        <div className="t">{d.title}</div>
        {d.artist && <div className="a">{d.artist}</div>}
      </div>
      {!lyricsAreaEmpty(win) && (
        <div className="songline" data-lyrics-songline>
          <b>{d.title}</b>{d.artist && <span>{` \u00b7 ${d.artist}`}</span>}
        </div>
      )}
      <div className="ctr">{spotify ? <SpotifyTransport d={d} act={act} /> : <Transport d={d} act={act} />}</div>
      <div className="side"><LyricsButton d={{ ...d, lyrics: d.lyrics ?? ['', ''] }} on act={act} /></div>
      <div className="time l">{clockText(elapsed)}</div>
      <Scrub className={spotify ? 'bar' : 'scrub'} d={d} at={elapsed} act={act} onAt={setAt} />
      <div className="time r">{spotify ? '-' : '\u2212'}{clockText(d.duration - elapsed)}</div>
    </div>
  )
}

/**
 * The aurora's four colours: from the song's own colour when the helper sent one (lyricsColors.background), else the
 * cover's dominant colour sampled here, else the passed four (the invented cover's).
 */
function useAurora(d: MusicData): readonly [string, string, string, string] {
  const sampled = useArtHsl(d.art)
  const sent = d.lyricsColors ? parseCssColour(d.lyricsColors.background) : null
  if (sent) return auroraColours(rgbToHsl(sent[0], sent[1], sent[2]))
  if (sampled) return auroraColours(sampled)
  return AURORA_PASSED
}

/** The Spotify card's island: the gradient the album tints (black look), and the wash the frost takes from it (glass). */
export const SPOTIFY_BACKGROUND = 'linear-gradient(180deg,#7a4a4e 0%,#4a2d2f 100%)'
export const SPOTIFY_WASH = 'rgba(74, 40, 46, .44)'
/** The passed plum, as a backdrop: what the Spotify island draws with no art, or art that cannot be read. */
export const PLUM_BACKDROP: ArtBackdrop = { background: SPOTIFY_BACKGROUND, wash: SPOTIFY_WASH }

/**
 * The Spotify island's backdrop: the song's own colour when the helper sent it (`lyricsColors.background`, already
 * darkened for white words), else the one sampled from the art here, else the passed plum. A hook (it samples).
 */
export function useSpotifyBackdrop(d: MusicData): ArtBackdrop {
  const sampled = useArtColour(d.source === 'spotify' ? d.art : undefined)
  if (d.lyricsColors) return backdropFromColour(d.lyricsColors.background, SPOTIFY_WASH)
  return sampled ?? PLUM_BACKDROP
}

/** One decode per picture: Home's player and the Music card show the same art, and a card re-opened must not flash plum. */
const artColours = new Map<string, ArtBackdrop | null>()
const artHsls = new Map<string, Hsl | null>()
const artPalettes = new Map<string, Rgb[]>()
const SAMPLE = 24
/** The palette's grid (notchy-art-palette.ts): 32×32 keeps a cover's shapes (an X's strokes) as whole clusters. */
const PALETTE_SAMPLE = 32

/**
 * The song's colour for the Spotify island (owner, 2026-11-13: like Spotify's lyrics card, the song's colour as the
 * background): the album art drawn onto a 24×24 canvas, its pixels read, the colour picked and darkened
 * (shared/notchy-art-colour.ts). Null until it is known, and for no art or art the canvas cannot read (a tainted
 * cross-origin picture) — the caller then draws the passed plum. Runtime art is a data:/file: URL from the Mac.
 */
export function useArtColour(src?: string): ArtBackdrop | null {
  const [known, setKnown] = useState<{ src: string; v: ArtBackdrop | null } | null>(() => (src && artColours.has(src) ? { src, v: artColours.get(src) ?? null } : null))
  useEffect(() => {
    if (!src || artColours.has(src)) return
    let dead = false
    const img = new Image()
    const settle = (v: ArtBackdrop | null, c: Hsl | null = null): void => { artColours.set(src, v); artHsls.set(src, c); if (!dead) setKnown({ src, v }) }
    img.onload = () => {
      try {
        const cv = document.createElement('canvas')
        cv.width = cv.height = SAMPLE
        const ctx = cv.getContext('2d', { willReadFrequently: true })
        if (!ctx) { settle(null); return }
        ctx.drawImage(img, 0, 0, SAMPLE, SAMPLE)
        const c = dominantColour(ctx.getImageData(0, 0, SAMPLE, SAMPLE).data)
        cv.width = cv.height = PALETTE_SAMPLE
        ctx.drawImage(img, 0, 0, PALETTE_SAMPLE, PALETTE_SAMPLE)
        artPalettes.set(src, artPalette(ctx.getImageData(0, 0, PALETTE_SAMPLE, PALETTE_SAMPLE).data))
        settle(c ? spotifyBackdrop(c) : null, c)
      } catch { settle(null) }
    }
    img.onerror = () => settle(null)
    img.src = src
    return () => { dead = true }
  }, [src])
  return src && known && known.src === src ? known.v : src ? artColours.get(src) ?? null : null
}
/** The cover's distinct colours (the same one decode as useArtColour), [] until known / unreadable. */
export function useArtPalette(src?: string): Rgb[] {
  useArtColour(src)
  return src ? artPalettes.get(src) ?? [] : []
}
/** The cover's dominant colour (the same one decode as useArtColour), or null until known / unreadable. */
function useArtHsl(src?: string): Hsl | null {
  useArtColour(src)
  return src ? artHsls.get(src) ?? null : null
}
/** The vinyl player's card (home-v2 player.html) and the lyrics card (lyrics.html): the owner's approved sizes, 2026-11-13. */
export const PLAYER_BOX = { w: 350, h: 272, r: 40 } as const
export const LYRICS_BOX = { w: 620, h: 250, r: 40 } as const
