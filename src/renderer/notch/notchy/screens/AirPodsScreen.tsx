// AirPods (spec §2): the card when a pair connects — the product render over a battery ring and a percent, one column per
// part (buds, case) for the Pro, one for the Max — and the compact "connected" pill. Ported from
// docs/design/notchy/mockups/airpods.html (v7, passed): same geometry and colours. The ring colours are macOS's own
// (batteryLevel.ca in BluetoothUIService): green on a dark green track, red under 20 %.
//
// Apple's product renders are never committed (docs/design/notchy/README.md). Until 2026-11-13 the card drew the ones the
// helper loads from the Mac, and fell back to the pill without them ("never a cartoon"). Since then the card draws the
// app's own 3D renders (Product3D, from two CC-BY models — THIRD_PARTY_LICENSES.md), so it is always the card; Apple's
// art is used only for the pill's glyph.
//
// The entrance is the owner's pick "C · Depth" (loop/airpods-motion/a3.html, 2026-11-13): the scene has depth — the
// buds come from close (z +200, a 6 px blur), the case from far (z −240, 3 px), the rings between (z −70); each layer
// settles on the island spring with its own lag while the whole scene swings down 7° from the notch, and the focus
// pulls as they land. Then the rings fill. Owner, the same day: "the battery thing takes a little too long to do the
// ring around, so make it a little quicker" — the rings start as the hardware lands (RING_AT 800 ms, was 960) and fill
// in RING_MS 300 (was 520). Reduced motion: the card is simply there and fades (the Island's own fade), the rings full.
// `still`: the final frame.
//
// The card is a glass island (glass3-airpods.jpg, 2026-11-12) on Home's recipe (MusicGlass.tsx HOME_WASH / HOME_DIM,
// the material a3 was drawn on): on macOS's glass its fill is clear under the frost; black otherwise, exactly as the
// mockup. The compact pill stays black.
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Island, IslandFrame } from '../Island'
import { pillLift } from '../../../../shared/notch-pill'
import type { ScreenProps } from '../types'
import { springLinear, type AirPodsData } from '../../../../shared/notchy-view'
import { Frost, GLASS_UNDER, HOME_DIM, HOME_WASH, useGlass } from './MusicGlass'
import './airpods.css'
import proIntro from '../assets/airpods-3d/pro-intro.webp'
import proLoop from '../assets/airpods-3d/pro-loop.webp'
import proRest from '../assets/airpods-3d/pro-rest.png'
import maxLoop from '../assets/airpods-3d/max-loop.webp'
import maxRest from '../assets/airpods-3d/max-rest.png'

/**
 * The 3D AirPods (owner, 2026-11-13: "looks clean, let's add it to the version"): pre-rendered from two CC-BY models
 * (THIRD_PARTY_LICENSES.md) at 60 fps — animated WebPs, no 3D engine in the notch. The Pro: the lid opens, the buds lift
 * out and glide left with space between them while the case glides right, then both turn, 8 s a turn, forever
 * (`intro` once, then `loop`). The Max: the white Max turning. `box` is the layer's place on the 350-wide card (the
 * board's spin-pro.html / spin-max.html), `rings` when the batteries fill ("make the battery thing show up sooner").
 * Reduced motion and still frames show `rest`, the pose the turn starts from.
 */
const PRO_3D = { intro: proIntro, introMs: 2250, loop: proLoop, rest: proRest, box: { left: 0, top: 50, width: 350, height: 190 }, rings: 1500, fadeAt: 180 }
const MAX_3D = { intro: undefined, introMs: 0, loop: maxLoop, rest: maxRest, box: { left: 45, top: 40, width: 260, height: 240 }, rings: 960, fadeAt: 240 }
type Spec3D = typeof PRO_3D | typeof MAX_3D

function Product3D({ spec, still, reduce }: { spec: Spec3D; still: boolean; reduce: boolean }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [looping, setLooping] = useState(!spec.intro || still || reduce)
  useEffect(() => {
    // The loop decoded before it is needed, so the swap from the intro never shows a blank frame.
    const pre = new Image(); pre.src = spec.loop
    if (looping) return
    const t = window.setTimeout(() => setLooping(true), spec.introMs)
    return () => window.clearTimeout(t)
  }, [spec, looping])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || still || reduce) return
    const a = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, delay: spec.fadeAt, fill: 'backwards', easing: 'cubic-bezier(.3,.7,.3,1)' })
    return () => a.cancel()
  }, [spec, still, reduce])
  const src = still || reduce ? spec.rest : looping ? spec.loop : spec.intro!
  return (
    <div ref={ref} data-notchy-airpods-3d style={{ position: 'absolute', ...spec.box, pointerEvents: 'none' }}>
      <img src={src} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
    </div>
  )
}

// The mockup's own card shadow (airpods.html #island.go), deeper than the other cards'.
const AIRPODS_SHADOW = '0 10px 28px rgba(0,0,0,.42)'
const CARD = { w: 350, h: 350, r: 40 }
/**
 * The content block (title at 34 to the percents' bottom at 284) is 250 tall. 2026-11-15, owner on the card: "It needs to
 * be more centered. Right now it's too high… it should be more in the middle" — the title sat 1 px under the notch's
 * band (and ~9 px under the card's top in the pill) with 66 px empty below. The block is moved down so the space between
 * the band's end (the notch's height; in the pill, the part of the band the pill keeps lifted off) and the title equals the
 * space under the percents: dy = (CARD.h + bandEnd − 250) / 2 − 34. Pinned by e2e airpods-center-notched / -pill.
 */
const BLOCK = { top: 34, h: 250 }
export function airpodsDrop(bandEnd: number): number {
  return Math.max(0, Math.round((CARD.h + bandEnd - BLOCK.h) / 2 - BLOCK.top))
}
const PILL = { w: 289, h: 32, r: 16 }
// The pill's ring fill, the mockup's: .8 s cubic-bezier(.25,.6,.2,1), starting .45 s in.
const PILL_RING_EASE = 'cubic-bezier(.25,.6,.2,1)'
/** The card's rings (a3 base.js `rings`, quickened): start as the hardware lands, fill in 300 ms. */
const RING_AT = 800
const RING_MS = 300
const RING_EASE = 'cubic-bezier(.33,.6,.2,1)'
// a3's springs, sampled over 1.6 × response as base.js does (the residual is under 1 % there): the Dynamic Island's own
// (response .5, damping .75) for the scene and the near layer; a glide that settles with a hint of give for the rest.
const SPRING_MS = 800
const S_ISLAND = springLinear(0.5, 0.75, 0.8, 90)
const S_SETTLE = springLinear(0.5, 0.82, 0.8, 90)
const FOCUS_EASE = 'cubic-bezier(.3,.6,.2,1)'

/** The lower of the two buds, whichever are reporting (a bud left in the case says nothing). */
function budsLevel(d: AirPodsData): number | null {
  const seen = [d.left, d.right].filter((n): n is number => n !== null)
  return seen.length ? Math.min(...seen) : null
}

interface RingProps {
  /** 0–100, or null when the part is not reporting (an empty ring, no percent). */
  level: number | null
  /** The charging bolt inside the ring. */
  bolt?: boolean
  compact?: boolean
  still: boolean
  reduce: boolean
  style?: React.CSSProperties
  className?: string
}

/**
 * One battery ring: a track and a fill that sweeps clockwise from 12 o'clock to the level. Still and reduce draw the
 * final sweep at once (types.ts: reduce is "a still meter"); otherwise the fill animates once the hardware has landed.
 */
function Ring({ level, bolt, compact, still, reduce, style, className, ringAt = RING_AT }: RingProps & { ringAt?: number }): JSX.Element {
  const fillRef = useRef<SVGCircleElement>(null)
  // 30-pt ring, r 13.5, stroke 3 (the card); 20-pt ring, r 8.9, stroke 2.2 (the pill). Circumferences as the mockup wrote them.
  const size = compact ? 20 : 30
  const r = compact ? 8.9 : 13.5
  const sw = compact ? 2.2 : 3
  const c = compact ? 55.92 : 84.82
  const pct = level === null ? 0 : Math.max(0, Math.min(1, level / 100))
  const target = +(c * (1 - pct)).toFixed(2)
  const low = level !== null && pct < 0.2
  useLayoutEffect(() => {
    const el = fillRef.current
    if (!el) return
    for (const a of el.getAnimations()) a.cancel()
    if (still || reduce) return
    el.animate([{ strokeDashoffset: c }, { strokeDashoffset: target }], compact
      ? { duration: 800, delay: 450, fill: 'backwards', easing: PILL_RING_EASE }
      : { duration: RING_MS, delay: ringAt, fill: 'backwards', easing: RING_EASE })
  }, [target, c, compact, still, reduce, ringAt])
  return (
    <svg className={`ring${low ? ' low' : ''}${className ? ` ${className}` : ''}`} viewBox={`0 0 ${size} ${size}`} style={style} aria-hidden="true">
      <circle className="track" cx={size / 2} cy={size / 2} r={r} strokeWidth={sw} />
      <circle ref={fillRef} className="fill" cx={size / 2} cy={size / 2} r={r} strokeWidth={sw} strokeDasharray={c} strokeDashoffset={target} />
      {bolt && !compact && <path className="bolt" d="M16.63 9.35 11.6 15.9 14.18 15.9 13.37 20.65 18.4 14.1 15.82 14.1z" />}
    </svg>
  )
}

const Pct = ({ level, left }: { level: number | null; left: number }): JSX.Element => (
  <div className="pct" style={{ left }}>{level === null ? '—' : `${Math.round(level)}%`}</div>
)

const Close = ({ act }: { act: ScreenProps<'airpods'>['act'] }): JSX.Element => (
  <button className="close head" data-notchy-action="close" aria-label="Close" onClick={(e) => { e.stopPropagation(); act('close') }}>
    <svg width="10" height="10" viewBox="0 0 10 10"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="#EBEBEB" strokeWidth="1.7" strokeLinecap="round" /></svg>
  </button>
)

/** The pill's airpodspro glyph when the helper sent none (SF Symbols are never committed): two small buds, two-tone like the symbol. */
const GlyphStandin = (): JSX.Element => (
  <svg className="compact-glyph" viewBox="0 0 22 14" width="22" height="14" aria-hidden="true">
    <circle className="standin" cx="5.5" cy="4" r="3.6" />
    <rect className="standin-dim" x="4.2" y="6.4" width="3" height="7.4" rx="1.5" />
    <circle className="standin" cx="16.5" cy="4" r="3.6" />
    <rect className="standin-dim" x="14.8" y="6.4" width="3" height="7.4" rx="1.5" />
  </svg>
)

/**
 * The Depth entrance (a3.html `build` + base.js `frame`/`rings`), as Web Animations on the card's layers. Beats (ms):
 * scene swing 140–940 · far (case) 180–980 · near (buds) 240–1040 · mid (rings) 320–1120 · head fade 300–620 ·
 * rings fill 800–1100, the percents with it, the bolt at 935. Nothing turns; only distance and timing differ.
 */
function useDepthEntrance(root: React.RefObject<HTMLDivElement>, on: boolean, still: boolean, reduce: boolean, ringAt = RING_AT): void {
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const q = (sel: string): Element[] => Array.from(el.querySelectorAll(sel))
    const all = [el, ...q('.scene, .layer, .head, .pct, .bolt')]
    for (const n of all) for (const a of n.getAnimations()) a.cancel()
    // Reduced motion: the card is simply there (the Island fades it in), the rings already full. Still: the final frame.
    if (!on || still || reduce) return
    const anims: Animation[] = []
    const add = (n: Element | null, kf: Keyframe[], o: KeyframeAnimationOptions): void => { if (n) anims.push(n.animate(kf, { fill: 'backwards', ...o })) }
    add(el.querySelector('.scene'), [{ transform: 'rotateX(-7deg)' }, { transform: 'rotateX(0deg)' }], { duration: SPRING_MS, delay: 140, easing: S_ISLAND })
    const layer = (sel: string, from: string, blur: number, spring: string, delay: number): void => {
      const n = el.querySelector(sel)
      add(n, [{ transform: from }, { transform: 'translate3d(0,0,0)' }], { duration: SPRING_MS, delay, easing: spring })
      add(n, [{ filter: `blur(${blur}px)` }, { filter: 'blur(0px)' }], { duration: SPRING_MS * 0.7, delay, easing: FOCUS_EASE })
      add(n, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay, easing: 'ease-out' })
    }
    layer('.layer.far', 'translate3d(0,-20px,-240px)', 3, S_SETTLE, 180)
    layer('.layer.near', 'translate3d(0,-30px,200px)', 6, S_ISLAND, 240)
    layer('.layer.mid', 'translate3d(0,-10px,-70px)', 1.5, S_SETTLE, 320)
    for (const h of q('.head')) add(h, [{ opacity: 0, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(0px)' }], { duration: 320, delay: 300, easing: 'cubic-bezier(.3,.7,.3,1)' })
    for (const p of q('.pct')) add(p, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: ringAt, easing: 'ease-out' })
    for (const b of q('.bolt')) add(b, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: ringAt + RING_MS * 0.45, easing: 'ease-out' })
    return () => { for (const a of anims) a.cancel() }
  }, [root, on, still, reduce, ringAt])
}

export function AirPodsScreen({ view, still, reduce, act }: ScreenProps<'airpods'>): JSX.Element {
  const d = view.data
  const buds = budsLevel(d)
  const im = d.images ?? {}
  const glass = useGlass()
  const root = useRef<HTMLDivElement>(null)
  const frame = useContext(IslandFrame)
  const nh = frame.notch?.height ?? 32
  const drop = airpodsDrop(frame.pill ? pillLift(CARD.h, nh) : nh)
  const place = { top: drop, bottom: -drop }
  // The second lock on Apple's art: a card whose render is missing is the pill, whatever state main asked for.
  // Since the 3D renders ship with the app (Product3D), the card never needs Apple's art: it is always the card.
  const state = view.state
  const spec3d = state === 'max' ? MAX_3D : PRO_3D
  useDepthEntrance(root, state !== 'compact', still, reduce, spec3d.rings)
  const card = `ny-airpods card${glass ? ' glass' : ''}`
  const shadow = glass ? GLASS_UNDER : AIRPODS_SHADOW
  if (state === 'compact') {
    return (
      <Island testId="airpods.compact" box={PILL} still={still} reduce={reduce} onClick={() => act('expand')}>
        <div className="ny-airpods cmp">
          {im.glyph ? <img className="compact-glyph" src={im.glyph} alt="" draggable={false} /> : <GlyphStandin />}
          <Ring className="compact-ring" level={buds} compact still={still} reduce={reduce} />
        </div>
      </Island>
    )
  }
  if (state === 'max') {
    // One render (left 126.5, top 109, 97×108) on the near layer, one ring and percent on the card's lines. The bolt is
    // the helper's `charging.buds` (the passed frame had it on).
    return (
      <Island testId="airpods.max" box={CARD} still={still} reduce={reduce} shadow={shadow} notchCover glass contentIn={false}>
        {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
        <div ref={root} className={card} style={place}>
          <div className="title head">{d.name}</div>
          <Close act={act} />
          <div className="scene">
            <div className="layer mid">
              <Ring level={buds} bolt={!!d.charging?.buds} style={{ left: 160 }} still={still} reduce={reduce} ringAt={MAX_3D.rings} />
              <Pct level={buds} left={120} />
            </div>
            <Product3D spec={MAX_3D} still={still} reduce={reduce} />
          </div>
        </div>
      </Island>
    )
  }
  // Pro: the ¾ pair of buds (left column, centred on x 105) and the case (right column, x 245); renders centred on
  // y 178, rings on 247, percents on 274. Apple's pair puts the right bud (tip left) on the left and the left bud (tip
  // right) on the right, stems down, 5 px between the tips. The bolt is the helper's `charging.buds`.
  // The case column is ALWAYS drawn (owner's third try, 2026-11-13: "no airpod case or any battery"): a case that is
  // not reporting is an empty ring and "—" (Pct), never a missing column; a case with no render (plain AirPods send no
  // case key) is the ring and percent alone.
  return (
    <Island testId="airpods.pro" box={CARD} still={still} reduce={reduce} shadow={shadow} notchCover glass contentIn={false}>
      {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
      <div ref={root} className={card} style={place}>
        <div className="title head">{d.name}</div>
        <Close act={act} />
        <div className="scene">
          <Product3D spec={PRO_3D} still={still} reduce={reduce} />
          <div className="layer mid">
            <Ring level={buds} bolt={!!d.charging?.buds} style={{ left: 90 }} still={still} reduce={reduce} ringAt={PRO_3D.rings} />
            <Pct level={buds} left={50} />
            <Ring level={d.case} bolt={!!d.charging?.case} style={{ left: 230 }} still={still} reduce={reduce} ringAt={PRO_3D.rings} />
            <Pct level={d.case} left={190} />
          </div>
        </div>
      </div>
    </Island>
  )
}
