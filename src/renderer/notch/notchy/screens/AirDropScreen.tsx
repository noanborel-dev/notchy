// Shelf + AirDrop (spec §1: what Apple lacks first): the compact drop target with one glyph per ear, the shelf of
// dropped files, the AirDrop card (pick a person, the progress ring, Accept/Decline) and the "AirDrop Complete"
// banner. Ported from docs/design/notchy/mockups/airdrop.html (v4, passed): same geometry, colours, type and springs.
//
// Only dragged files reach the shelf (owner's rule): everything drawn here comes from view.data; nothing in this
// screen adds a file. The mockup's desktop icon, drag image and cursor are the board's stand-ins for the user's own
// drag and are not drawn — the screen is only the island.
//
// The cards are glass islands (glass3-airdrop.jpg / glass3-pick.jpg, 2026-11-12) on Home's recipe (MusicGlass.tsx
// HOME_WASH / HOME_DIM; port review v1, 2026-11-13: with no dim the title sat on a 0-dim frost and would fail 3:1 over
// a white window): on macOS's glass their fill is clear and the frost sits over the native blur, Accept the solid
// system blue; black otherwise, exactly as the mockup. The compact drop pill stays black (no glass round for it).
// On glass the people row is centred and the PDF is glass3's white page with the red tag — both lifted from that round
// (loop/glass/v3.html), where the black round's left-aligned row left a 90-pt hole beside the right-aligned file.
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Island } from '../Island'
import type { ScreenProps } from '../types'
import { springLinear, type AirDropData, type AirDropPerson } from '../../../../shared/notchy-view'
import { AirDropGlyph, CardThumb, DoneThumb, Share, ShelfThumb, Tray, rememberAirDropMark } from './AirDropIcons'
import { doneLine, filesLabel } from '../../../../shared/notchy-airdrop-card'
import { Frost, GLASS_UNDER, HOME_DIM, HOME_WASH, useGlass } from './MusicGlass'
import './airdrop.css'

const POP = 'cubic-bezier(.34,1.56,.64,1)'
/** The mockup's ring fill: easeInOutQuad over 2.4 s after 0.7 s, once the content has settled (≈0.5 s). */
const RING_EASE = 'cubic-bezier(.45,0,.55,1)'
const RING_R = 31.5
const RING_C = 2 * Math.PI * RING_R
/** The compact drop pill grows sideways only, so its radius follows the width spring (the mockup: `tall ? easeH : easeW`). */
const EASE_PILL = springLinear(0.42, 0.75, 1.0, 90)
/** The content blur-in Island runs (320 ms after 180 ms): the mockup starts its own motion when it ends. */
const SETTLE_MS = 500
/** The card's width, and the people row's: a 52-pt avatar every 88 (36 between), the row centred (glass3: left 61 + i·88 for three). */
const CARD_W = 350
const PERSON_W = 52
const PERSON_PITCH = 88
const personLeft = (i: number, n: number): number => (CARD_W - (n * PERSON_W + (n - 1) * (PERSON_PITCH - PERSON_W))) / 2 + i * PERSON_PITCH

const SF = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Helvetica Neue", sans-serif'
let measure: CanvasRenderingContext2D | null | undefined
/**
 * Finder truncates in the middle: the start, an ellipsis, then the last characters WITH the extension
 * ("IMG_2…41.jpg"). Measured at the label's own 12 px; whole when it fits or when nothing can measure (tests).
 */
export function finderFit(full: string, max: number): string {
  if (measure === undefined) { try { measure = document.createElement('canvas').getContext('2d') } catch { measure = null } }
  const ctx = measure
  if (!ctx) return full
  ctx.font = `400 12px ${SF}`
  if (ctx.measureText(full).width <= max) return full
  const dot = full.lastIndexOf('.')
  const base = dot > 0 ? full.slice(0, dot) : full
  const tail = base.slice(-2) + (dot > 0 ? full.slice(dot) : '')
  const head = base.slice(0, -2)
  let keep = head.length
  while (keep > 1 && ctx.measureText(head.slice(0, keep) + '…' + tail).width > max) keep--
  return head.slice(0, keep) + '…' + tail
}

const Mono = ({ p, className }: { p: Pick<AirDropPerson, 'initials' | 'tint'>; className?: string }): JSX.Element => (
  <div className={`av ${p.tint}${className ? ` ${className}` : ''}`}>{p.initials}</div>
)

/** The progress ring around the chosen person: fills clockwise from 12 o'clock to `progress`; a new value tweens from the last. */
function Ring({ progress, still, reduce, fading }: { progress: number; still: boolean; reduce: boolean; fading?: boolean }): JSX.Element {
  const ref = useRef<SVGSVGElement>(null)
  const last = useRef<number | null>(null)
  useLayoutEffect(() => {
    const svg = ref.current
    const arc = svg?.querySelector<SVGCircleElement>('.arc')
    if (!svg || !arc) return
    const from = last.current
    last.current = progress
    if (still) return
    if (fading) { svg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 150, fill: 'forwards', easing: 'ease-out' }); return }
    if (reduce) return
    for (const a of arc.getAnimations()) a.cancel()
    const to = RING_C * (1 - progress)
    if (from === null) {
      // First shown: the mockup's fill from empty, scaled to how far the data has got.
      arc.animate([{ strokeDashoffset: RING_C }, { strokeDashoffset: to }], { duration: Math.max(1, 2400 * progress), delay: SETTLE_MS + 700, fill: 'backwards', easing: RING_EASE })
    } else if (from !== progress) {
      arc.animate([{ strokeDashoffset: RING_C * (1 - from) }, { strokeDashoffset: to }], { duration: 300, easing: 'ease-out' })
    }
  }, [progress, still, reduce, fading])
  return (
    <svg ref={ref} className="ring" viewBox="0 0 66 66">
      <circle cx="33" cy="33" r={RING_R} fill="none" stroke="#3A3A3C" strokeWidth="3" />
      <circle className="arc" cx="33" cy="33" r={RING_R} fill="none" stroke="#0A84FF" strokeWidth="3" strokeLinecap="round" strokeDasharray={RING_C.toFixed(2)} strokeDashoffset={(RING_C * (1 - progress)).toFixed(2)} />
    </svg>
  )
}

function CardTop({ d, sub, badge, glass }: { d: AirDropData; glass: boolean; sub: string; badge?: string }): JSX.Element {
  return (
    <>
      <div className="glyph">
        <AirDropGlyph size={33} colour="var(--blue)" />
        {badge && <Mono p={{ initials: badge, tint: 'blue' }} className="badge" />}
      </div>
      <div className="card-title">AirDrop</div>
      <div className="card-sub">{sub}</div>
      <div className="thumb"><CardThumb kind={d.file.kind} name={d.file.name} glass={glass} /></div>
    </>
  )
}

/**
 * The drop card's content, centred in what is VISIBLE of the card (owner, live 2026-11-15: "at the very top with zero top
 * margin and a lot of empty space below"). The visible part differs: on a notched Mac the black notch covers the top
 * (Island's cover, its own height); in the pill Island lifts the content by `lift` (its style top). Both are read off the
 * Island's own elements, so the column sits between them and the card's bottom with even margins.
 */
function TargetColumn({ children, className = 'tg-col' }: { children: ReactNode; className?: string }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const col = ref.current
    const content = col?.closest('[data-notchy-island]')?.firstElementChild as HTMLElement | null | undefined
    const island = col?.closest('[data-notchy-island]') as HTMLElement | null | undefined
    if (!col || !content || !island) return
    const lift = -parseFloat(content.style.top || '0') || 0
    const cover = [...island.children].find((c) => c !== content && (c as HTMLElement).style.zIndex === '2') as HTMLElement | undefined
    const top = Math.max(lift, cover ? cover.offsetHeight : 0)
    col.style.top = `${top}px`
    col.dataset.visibleTop = String(top)
  })
  return <div ref={ref} className={className}>{children}</div>
}

export function AirDropScreen({ view, still, reduce, act }: ScreenProps<'airdrop'>): JSX.Element {
  const d = view.data
  const s = view.state
  rememberAirDropMark(d.mark)
  const root = useRef<HTMLDivElement>(null)
  const glass = useGlass()
  const g = glass ? ' glass' : ''
  const popped = useRef(false)
  // Sent from this mount: the ring was drawn full in `send`, so `send-done` lets it fade (the mockup: 300 ms after 150 ms).
  const wasSending = useRef(false)
  if (s === 'send') wasSending.current = true
  else if (s !== 'send-done') wasSending.current = false

  // The hovered ear's halo and glyph pop (spring, 0.3 s) once the content has settled; a change of ear pops at once.
  useLayoutEffect(() => {
    if (s !== 'drop') { popped.current = false; return }
    const h = root.current?.querySelector('.dropc-ear.hover')
    const halo = h?.querySelector<HTMLElement>('.halo'), g = h?.querySelector<SVGElement>('svg')
    if (!halo || !g || still || reduce) return
    const delay = popped.current ? 0 : SETTLE_MS
    popped.current = true
    const a = halo.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 300, delay, fill: 'backwards', easing: POP })
    const b = g.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }], { duration: 300, delay, fill: 'backwards', easing: POP })
    return () => { a.cancel(); b.cancel() }
  }, [s, d.ear, still, reduce])

  if (s === 'drop') {
    return (
      <Island testId="airdrop.drop" box={{ w: 297, h: 32, r: 16 }} still={still} reduce={reduce} easing={{ h: EASE_PILL }}>
        <div ref={root} className="ny-airdrop dropc">
          <div className={`dropc-ear l${d.ear === 'shelf' ? ' hover' : ''}`}><div className="halo" /><Tray colour="#fff" /></div>
          <div className={`dropc-ear r${d.ear === 'airdrop' ? ' hover' : ''}`}><div className="halo" /><AirDropGlyph size={17} colour="var(--blue)" /></div>
        </div>
      </Island>
    )
  }
  if (s === 'shelf') {
    const files = d.shelf ?? []
    return (
      <Island testId="airdrop.shelf" box={{ w: 350, h: 146, r: 40 }} still={still} reduce={reduce} shadow={glass ? GLASS_UNDER : true} notchCover glass>
        {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
        <div ref={root} className={`ny-airdrop shelf${g}`}>
          <button className="shelf-files" data-notchy-action="shelf-open" aria-label="Open the shelf" onClick={() => act('shelf-open')}>
            {files.map((f, i) => (
              <div key={i} className="shelf-cell" style={{ left: 24 + i * 79.35 }}>
                <div className="th"><ShelfThumb kind={f.kind} name={f.name} /></div>
                <div className="nm">{finderFit(f.name, 76)}</div>
              </div>
            ))}
          </button>
          <div className="shelf-rule" />
          <div className="shelf-target"><div className="circ"><AirDropGlyph size={24} colour="#fff" /></div><div className="nm">AirDrop</div></div>
        </div>
      </Island>
    )
  }
  if (s === 'pick' || s === 'send' || s === 'send-done') {
    const sending = s !== 'pick', done = s === 'send-done'
    const people = d.people ?? []
    return (
      <Island testId={`airdrop.${s}`} box={{ w: 350, h: 254, r: 40 }} still={still} reduce={reduce} shadow={glass ? GLASS_UNDER : true} notchCover glass>
        {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
        <div ref={root} className={`ny-airdrop people${g}`}>
          <CardTop d={d} sub={`As ${d.from ?? ''}`} glass={glass} />
          {people.map((p, i) => {
            const chosen = sending && i === d.to
            const dv = !chosen ? p.device : done ? 'Sent' : 'Sending…'
            const ring = chosen && !done
              ? <Ring progress={d.progress ?? 0} still={still} reduce={reduce} />
              : chosen && wasSending.current && !still ? <Ring progress={1} still={still} reduce={reduce} fading /> : null
            const body = <><Mono p={p} />{ring}<div className="nm">{finderFit(p.name, 84)}</div><div className={`dv${chosen && done ? ' done' : ''}`}>{dv}</div></>
            const left = personLeft(i, people.length)
            return sending
              ? <div key={i} className="person" style={{ left }}>{body}</div>
              : <button key={i} className="person" style={{ left }} data-notchy-action="airdrop-pick" aria-label={`Send to ${p.name}`} onClick={() => act('airdrop-pick', i)}>{body}</button>
          })}
        </div>
      </Island>
    )
  }
  // ── The real flow (2026-11-15, shared/notchy-airdrop-card.ts). macOS gives no people list and no progress number, so
  // these cards draw only what is known: the mark, the file and its icon; an indeterminate ring while Apple's window is up.
  if (s === 'target') {
    return (
      <Island testId="airdrop.target" box={{ w: 350, h: 160, r: 40 }} still={still} reduce={reduce} shadow={glass ? GLASS_UNDER : true} notchCover glass>
        {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
        <div ref={root} className={`ny-airdrop target${g}`} data-airdrop-target>
          {/* Centred under the notch (owner, live 2026-11-15: "a bit off-centre"): the mark, the title, the line — the
              same card the drop catcher draws over it during a drag (main/drop-window.ts, mode 'airdrop'). */}
          <TargetColumn>
            <div className="tg-mark"><AirDropGlyph size={40} colour="var(--blue)" /></div>
            <div className="tg-title">AirDrop</div>
            <div className="tg-sub">Drop a file here to AirDrop</div>
          </TargetColumn>
        </div>
      </Island>
    )
  }
  if (s === 'sending') {
    return (
      <Island testId="airdrop.sending" box={{ w: 350, h: 150, r: 40 }} still={still} reduce={reduce} shadow={glass ? GLASS_UNDER : true} notchCover glass>
        {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
        <div ref={root} className={`ny-airdrop sending${g}`}>
          {/* Owner, live 2026-11-15: the mark jammed at the top, the ring clipped by the top edge, the name off the right
              edge, and a grey strip under the card (the name's `title` tooltip). One row centred in the visible part of
              the card (TargetColumn), the name cut before the thumbnail, no tooltip. */}
          <TargetColumn className="sd-row">
            <div className="sd-text">
              <div className="sd-mark"><AirDropGlyph size={30} colour="var(--blue)" /></div>
              <div className="sd-title">AirDrop</div>
              <div className="sd-sub">{filesLabel(d.file.name, d.count ?? 1)}</div>
            </div>
            <div className="sd-file">
              <div className="thumb"><CardThumb kind={d.file.kind} name={d.file.name} glass={glass} /></div>
              <svg className={`spin${still || reduce ? ' still' : ''}`} viewBox="0 0 86 86" aria-label="Sending">
                <circle cx="43" cy="43" r="41" fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="3" />
                <circle cx="43" cy="43" r="41" fill="none" stroke="#0A84FF" strokeWidth="3" strokeLinecap="round" strokeDasharray="64 194" />
              </svg>
            </div>
          </TargetColumn>
        </div>
      </Island>
    )
  }
  if (s === 'failed') {
    return (
      <Island testId="airdrop.failed" box={{ w: 350, h: 98, r: 46 }} still={still} reduce={reduce} shadow={glass ? GLASS_UNDER : true} notchCover glass>
        {glass && <Frost r={46} wash={HOME_WASH} dim={HOME_DIM} />}
        <div ref={root} className={`ny-airdrop done failed${g}`}>
          <div className="done-mark"><AirDropGlyph size={30} colour="var(--blue)" /></div>
          <div className="done-title">{d.line ?? 'AirDrop didn’t send'}</div>
          <div className="done-sub">{finderFit(d.file.name, 230)}</div>
        </div>
      </Island>
    )
  }
  if (s === 'receive') {
    const from = d.from ?? ''
    return (
      <Island testId="airdrop.receive" box={{ w: 350, h: 216, r: 40 }} still={still} reduce={reduce} shadow={glass ? GLASS_UNDER : true} notchCover glass>
        {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
        <div ref={root} className={`ny-airdrop recv${g}`}>
          <CardTop d={d} sub={`From ${from}`} badge={from.charAt(0).toUpperCase()} glass={glass} />
          <button className="btn decline" data-notchy-action="airdrop-decline" aria-label="Decline" onClick={() => act('airdrop-decline')}>Decline</button>
          <button className="btn accept" data-notchy-action="airdrop-accept" aria-label="Accept" onClick={() => act('airdrop-accept')}>Accept</button>
        </div>
      </Island>
    )
  }
  return (
    <Island testId="airdrop.done" box={{ w: 350, h: 98, r: 46 }} still={still} reduce={reduce} shadow={glass ? GLASS_UNDER : true} notchCover glass>
      {glass && <Frost r={46} wash={HOME_WASH} dim={HOME_DIM} />}
      <div ref={root} className={`ny-airdrop done${g}`}>
        <div className="done-th"><DoneThumb kind={d.file.kind} name={d.file.name} /></div>
        {/* The small badge is AirDrop's own mark (2026-11-15; a generic app tile until then). */}
        <div className="done-app ad"><AirDropGlyph size={12} colour="#fff" /></div>
        <div className="done-title">AirDrop Complete</div>
        {/* The banner is short: the first name ("Site Plan.pdf from Sam") when a sender is known — only the sample board
            knows one; the real flow says the file (and how many more). */}
        <div className="done-sub">{finderFit(doneLine(d), 196)}</div>
        {/* The share button is the board's; the real banner has nothing to share it with, so it is not drawn. */}
        {d.from && <div className="done-share"><Share /></div>}
      </div>
    </Island>
  )
}
