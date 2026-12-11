// The vinyl record with the album art as its centre label, and the tonearm — the player's ONLY look (owner, 2026-11-13,
// on the design board's home-v2: "have some sort of little arm over the disc just so that it looks legit", and "I would
// always have the disc thing"; the lyrics: "they look great"). Ported from the board's vinyl.js: the music card, Home's
// player tile and the lyrics card all draw this. Never the flat square cover.
//
// The record: a black disc (radial gradient), ~40 fine grooves, three slightly deeper bands, the label (42 % of the
// diameter, the cover clipped round, a thin paper rim), a spindle hole; a static sheen over the grooves. Spin: 33⅓ rpm =
// 200°/s, only while playing — the platter spins up and runs down (the speed eases toward its target with a 0.5 s time
// constant), it does not snap; paused, it stops. The tonearm: pivot at (112 %, −8 %) of the box; the angles come from
// the geometry (law of cosines on pivot–centre–stylus): on the rest beside the platter 93.9°, the outer groove 106.5°,
// the inner 127.9° — so it swings 12.6° onto the record on play, walks inward with the progress (it sits where the song
// is), and lifts back to the rest on pause with a longer, softer shadow. Reduced motion: no spin, the arm placed without
// motion. `still`: the final frame (the arm placed, the record at a fixed angle).
import { useEffect, useId, useMemo, useRef } from 'react'
import { springLinear } from '../../../../shared/notchy-view'
import { FakeCover } from './FakeCover'
import './vinyl.css'

/** The board's soft spring (base.js SPRING_SOFT: response 0.45, damping 0.88, sampled over 0.8 s): the arm's turn. */
export const SPRING_SOFT = springLinear(0.45, 0.88, 0.8, 70)
/** Degrees, from the header's geometry. */
export const ARM_REST = 93.9
export const ARM_OUTER = 106.5
export const ARM_INNER = 127.9
/** 33⅓ rpm in degrees per second. */
const RPM_DEG_S = 200
/** The platter's spin-up / run-down time constant, seconds. */
const SPIN_TAU = 0.5
/** Where a still record rests (the board's first frame). */
const STILL_ANGLE = 37

/** The arm's angle for the state (the board's armTo): on the record where the song is, else on the rest. */
export const armAngle = (playing: boolean, progress: number): number => (playing ? ARM_OUTER + (ARM_INNER - ARM_OUTER) * Math.max(0, Math.min(1, progress)) : ARM_REST)

function DiscSvg({ id }: { id: string }): JSX.Element {
  const grooves = useMemo(() => {
    const out: JSX.Element[] = []
    for (let r = 23.5, k = 0; r < 49; r += 0.65, k++) {
      const a = k % 7 === 0 ? 0.09 : k % 3 === 0 ? 0.045 : 0.03
      out.push(<circle key={k} cx="50" cy="50" r={r.toFixed(2)} fill="none" stroke="#fff" strokeOpacity={a} strokeWidth=".32" />)
    }
    return out
  }, [])
  return (
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id={`${id}base`} cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#1a1a1c" /><stop offset=".42" stopColor="#151517" /><stop offset=".78" stopColor="#0f0f11" /><stop offset=".96" stopColor="#1c1c1f" /><stop offset="1" stopColor="#2a2a2e" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="50" fill={`url(#${id}base)`} />
      <circle cx="50" cy="50" r="49.3" fill="none" stroke="#000" strokeOpacity=".5" strokeWidth=".5" />
      <circle cx="50" cy="50" r="49.75" fill="none" stroke="#fff" strokeOpacity=".10" strokeWidth=".4" />
      {grooves}
      {/* three deeper bands between tracks, as a pressed record has */}
      {[30.5, 37.2, 44.6].map((r) => <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#000" strokeOpacity=".55" strokeWidth=".55" />)}
      {/* the label's dark ring and paper rim; the cover itself is the HTML label over this (Vinyl) */}
      <circle cx="50" cy="50" r="21.4" fill="#0a0a0b" />
      <circle cx="50" cy="50" r="20.9" fill="#efe9e0" />
    </svg>
  )
}

function ArmSvg({ id }: { id: string }): JSX.Element {
  return (
    <svg className="arm" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id={`${id}sh`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#eceff3" /><stop offset=".5" stopColor="#c3c7cf" /><stop offset="1" stopColor="#8b9099" /></linearGradient>
        <radialGradient id={`${id}bs`} cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#4a4b50" /><stop offset="1" stopColor="#1e1f23" /></radialGradient>
      </defs>
      <g className="swing">
        {/* counterweight, behind the pivot */}
        <rect x="109.6" y="-25" width="4.8" height="11" rx="1.6" fill="#2b2c30" />
        <rect x="110.3" y="-25" width="1.2" height="11" fill="#55575d" opacity=".8" />
        {/* the shaft, pivot to the headshell */}
        <rect x="110.85" y="-8" width="2.3" height="52" rx="1.15" fill={`url(#${id}sh)`} />
        <rect x="111.25" y="-6" width=".6" height="48" fill="#fff" opacity=".55" />
        {/* the headshell: a slim dark shoe, angled in toward the centre, with the stylus */}
        <g transform="rotate(14 112 44)">
          <rect x="109.9" y="43" width="4.2" height="13" rx="1.4" fill="#1c1c1f" />
          <rect x="110.4" y="43.6" width="1" height="11" fill="#3b3c41" />
          <rect x="111.2" y="55.5" width="1.6" height="1.6" fill="#d0d2d6" />
        </g>
        {/* the pivot base */}
        <circle cx="112" cy="-8" r="7" fill={`url(#${id}bs)`} />
        <circle cx="112" cy="-8" r="7" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth=".6" />
        <circle cx="112" cy="-8" r="3.6" fill="#101013" />
        <circle cx="112" cy="-8" r="3.6" fill="none" stroke="#fff" strokeOpacity=".18" strokeWidth=".5" />
      </g>
    </svg>
  )
}

export interface VinylProps {
  /** The record's diameter, CSS px (the card 104, Home's tile 84, the lyrics 112). */
  d: number
  playing: boolean
  /** 0–1 through the song: where the arm sits. */
  progress: number
  still: boolean
  reduce: boolean
  /** Album art for the label; absent, the invented cover. */
  art?: string
  /** Where the record sits in its parent (left, top). */
  left: number
  top: number
  /** A click on the record (the song link: opens the player, MusicParts.tsx openPlayer). */
  onClick?: (e: { stopPropagation: () => void }) => void
  /** What the click does, for the page's data-notchy-action (default the player app; Home's tile opens the card). */
  action?: string
  label?: string
}

export function Vinyl({ d, playing, progress, still, reduce, art, left, top, onClick, label, action }: VinylProps): JSX.Element {
  const id = 'vy' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const disc = useRef<HTMLDivElement>(null)
  const spin = useRef({ angle: STILL_ANGLE, speed: 0, raf: 0, last: 0 })
  const turns = playing && !still && !reduce
  // The platter: a rAF loop only while it turns or runs down; the speed eases toward 200°/s or 0 (the board's tick).
  useEffect(() => {
    const el = disc.current
    const s = spin.current
    if (!el) return
    const apply = (): void => { el.style.transform = `rotate(${s.angle.toFixed(2)}deg)` }
    if (still || reduce) { if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0 } s.speed = 0; apply(); return }
    const tick = (now: number): void => {
      const dt = Math.min(0.05, (now - s.last) / 1000)
      s.last = now
      const want = turns ? RPM_DEG_S : 0
      s.speed += (want - s.speed) * (1 - Math.exp(-dt / SPIN_TAU))
      if (!turns && s.speed < 0.4) { s.speed = 0; apply(); s.raf = 0; return }
      s.angle = (s.angle + s.speed * dt) % 360
      apply()
      s.raf = requestAnimationFrame(tick)
    }
    if (!s.raf) { s.last = performance.now(); s.raf = requestAnimationFrame(tick) }
    return () => { if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0 } }
  }, [turns, still, reduce])
  const arm = (armAngle(playing, progress) - 90).toFixed(2) + 'deg'
  return (
    <div
      className={`ny-vinyl${playing ? ' playing' : ''}${still ? ' still' : ''}${reduce ? ' reduce' : ''}`}
      style={{ ['--d' as string]: `${d}px`, ['--spring' as string]: SPRING_SOFT, left, top, ...(onClick ? { cursor: 'default' } : { pointerEvents: 'none' }) }}
      {...(onClick ? { 'data-notchy-action': action ?? 'open-player', role: 'button', 'aria-label': label ?? 'Open the player', onClick } : {})}
    >
      <div ref={disc} className="disc" style={{ transform: `rotate(${STILL_ANGLE}deg)` }}>
        <DiscSvg id={id} />
        <div className="label">{art ? <img src={art} alt="" draggable={false} /> : <FakeCover />}</div>
        <div className="hole" />
      </div>
      <div className="sheen" />
      <div style={{ position: 'absolute', inset: 0, ['--arm' as string]: arm } as React.CSSProperties}><ArmSvg id={id} /></div>
    </div>
  )
}
