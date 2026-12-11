// The shared "what you missed" end card: ONE card when a meeting or a focus session ends (the owner's rules from the
// 2026-11-10/11): "While you were in it" / "Ended · 30 min", then only the items that need
// you, ranked (site down → money → an agent asking), each with its answer on the row; everything else folds into
// "N more, nothing urgent". Restyled on the Agents session's C2 · Lifted list (owner, 2026-11-12: "since it's so close
// to Notchy, it needs to be a little closer") and ported from docs/design/notchy/mockups/missed/missed.html (v3,
// passed): every row leads with its SOURCE's app tile, "needs you" is a red badge on the tile's corner, only the top
// remaining row's main answer is the white primary, and when that row clears the next one's turns primary (.25 s).
//
// A click on an answer tells main (`missed-main` / `missed-other`, the row's index in `card.needYou`) AND clears the
// row here; the foot pill opens the fold here. Both are local to the screen, as in the mockup — a new view from main
// replaces them (MissedIsland keys the card on the view). The island follows the card's height; the height is
// arithmetic on the mockup's fixed row heights (`missedCardHeight`), never a measurement, so the island knows its box
// before the first spring.
//
// THE MATERIAL, two ways. On the glass (`IslandFrame.glass`: macOS's one native blur sits under the transparent island,
// NotchIndicator moves it under `data-notchy-glass`) the card is the passed recipe docs/design/notchy/missed-glass/
// (round 3, 2026-11-12): the shared frost (src/renderer/shared/glass: wash, dim, band and shade, rim, the housing's
// black) with only the card's own layers on top — its notch fade (the nine stops to 170 on the tall card; on a short
// card the full-width black solid to 36 and gone by 56, no core, no halo) — and its rows: LIFTED = needs you (a
// half-opaque pale slab), SUNK = done (black .48 in a groove); a broken thing stays lifted, red only on its badge.
// Without the glass the Island is given a FLAT lens colour (LENS_FILL) with C2's smoke, sheen, top fade and rim drawn
// over it (FlatFrost) — today's black look, unchanged. C2's hero tint and frost alphas are NOT locked (Agents decides):
// C2_HERO_TINT, C2_SMOKE and LENS_FILL are the current values, not decisions.
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { springLinear, type MissedApp, type MissedBroken, type MissedCard as MissedCardData } from '../../../../shared/notchy-view'
import { GlassLayers } from '../../../shared/glass'
import { Island, IslandFrame } from '../Island'
import type { NotchyAction } from '../types'
import './missed.css'

/* ---------- geometry, the mockup's ---------- */
/** The card's island: C2's stack is 600 wide; 36 bottom corners. The hover line is 420 wide. */
export const MISSED_W = 600
export const HOVER_W = 420
export const MISSED_R = 36
/** Above this the open fold scrolls inside the card (v5's S1 "never a wall", kept; missed.html v3 sets no cap itself). */
export const MISSED_CAP = 560
const NOTCH_H = 32
const STACK_PAD = 14 + 18
const HEAD = 36 + 2
const ROW = 60
const GAP = 10
const FOOT = 40 + 2
/** The hover line: notch 32 + padding 14 + one 60 row + 18. */
export const HOVER_H = NOTCH_H + 14 + ROW + 18

/**
 * The island's height in px for the card: the notch's 32, then the stack — padding 14/18, head 38, rows 60, foot 42,
 * folded rows 60 when open, 10 between items (every line is nowrap, so nothing wraps) — capped at MISSED_CAP. No foot
 * when there is nothing to fold. PURE; missed-card-height.test.ts.
 */
export function missedCardHeight(card: MissedCardData, open: boolean, clearedCount = 0): number {
  const rows = Math.max(0, card.needYou.length - clearedCount)
  const more = card.rest.length
  let items = 1 + rows
  let h = HEAD + rows * ROW
  if (more) { items += 1; h += FOOT; if (open) { items += 1; h += more * ROW + (more - 1) * GAP } }
  h += (items - 1) * GAP
  return Math.min(MISSED_CAP, NOTCH_H + STACK_PAD + h)
}

/** The island's height follows a fold or a cleared row with the mockup's soft spring (easeSettle: response 0.45, damping 0.85). */
export const SETTLE_EASING = springLinear(0.45, 0.85, 1.0, 90)
/** C2's island shadow (drop-shadow 0 28px 44px .65 + 0 6px 12px .35 in the mockup), as a box shadow. */
export const C2_SHADOW = '0 28px 44px rgba(0,0,0,.65), 0 6px 12px rgba(0,0,0,.35)'

/* ---------- the frost (NOT LOCKED — Agents' current values) ---------- */
/** The flat stand-in for the lens: the owner's dark desktop seen through blur(22) saturate(1.3) brightness(.85). */
export const LENS_FILL = 'rgb(40, 38, 50)'
/** C2's smoke over the lens: rgba(10,7,18,.74) → .66 at 40 % → .70. */
export const C2_SMOKE = 'linear-gradient(rgba(10,7,18,.74), rgba(12,8,22,.66) 40%, rgba(14,9,26,.70))'
/** C2's hero tint and glow — the pink/violet slab the end card no longer uses (v2 dropped the hero); kept for the focus screens. */
export const C2_HERO_TINT = 'linear-gradient(150deg, rgba(255,120,200,.40), rgba(180,70,170,.26) 48%, rgba(120,60,160,.18))'
export const C2_HERO_GLOW = '0 0 90px rgba(255,110,200,.22)'
/** The hover line's top fade: held fully black through the notch, letting go by the island's own height (review v3). */
const HOVER_FADE = 'linear-gradient(rgba(0,0,0,.97) 0, rgba(0,0,0,.97) 40px, rgba(0,0,0,.55) 70%, rgba(0,0,0,0) 100%)'

/** Glass off: the frost's stand-in over the Island's flat lens colour — smoke, sheen, the top fade, the lit rim. */
export function FlatFrost({ h, hover }: { h: number; hover?: boolean }): JSX.Element {
  return (
    <div className="ny-glass" aria-hidden>
      <div className="smoke" style={{ background: C2_SMOKE }} />
      <div className="sheen" />
      <div className="topfade" style={hover ? { height: h, background: HOVER_FADE } : undefined} />
      <div className="rim" />
    </div>
  )
}

/**
 * The material under the card. On the glass: the shared GlassLayers (imported, never copied) and, on top, the recipe's
 * own notch fade — `short` for the 420 lines (full-width black to 36, gone by 56, no core, no halo: review v3, they
 * showed as their own blob). The native view is always under a Notchy card while it shows (NotchIndicator), so `ready`.
 * Off the glass: FlatFrost. The housing's size is the mockups' (NOTCH); NotchyStage's --ny-notch-* sizes the fade's core.
 */
function Frost({ glass, h, short }: { glass: boolean; h: number; short?: boolean }): JSX.Element {
  if (!glass) return <FlatFrost h={h} hover={short} />
  return (
    <>
      <GlassLayers band={NOTCH_H} notchWidth={185} ear={0} radius={MISSED_R} ready />
      <div className={`ny-mg-fade${short ? ' short' : ''}`} aria-hidden><div className="f" /><div className="halo" /><div className="core" /></div>
    </>
  )
}

/* ---------- glyphs ---------- */
/** The agents' Do Not Disturb mark: the list header's 15 px line moon; filled (white .48 = on, .7 as a status) or outline. */
const MOON_PATH = 'M13 10.5A6 6 0 0 1 5.5 3a6 6 0 1 0 7.5 7.5z'
export function LineMoon({ on, alpha = 0.48 }: { on: boolean; alpha?: number }): JSX.Element {
  return on
    ? <svg viewBox="0 0 16 16" style={{ fill: `rgba(255,255,255,${alpha})`, stroke: 'none' }}><path d={MOON_PATH} /></svg>
    : <svg viewBox="0 0 16 16" style={{ fill: 'none', stroke: `rgba(255,255,255,${alpha})`, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }}><path d={MOON_PATH} /></svg>
}
/** exclamationmark.triangle.fill — the broken line's glyph (meetingmode / focus `broken`). */
export const Warn = ({ colour }: { colour: string }): JSX.Element => (
  <svg viewBox="0 0 20 20"><path d="M8.7 2.6c.6-1 2-1 2.6 0l7 12.2c.6 1-.1 2.2-1.3 2.2H3c-1.2 0-1.9-1.2-1.3-2.2z" fill={colour} /><path d="M10 7v4.2" stroke="#000" strokeWidth="1.8" strokeLinecap="round" /><circle cx="10" cy="14" r="1.05" fill="#000" /></svg>
)
const Chevron = (): JSX.Element => <svg viewBox="0 0 10 10"><path d="M2 3.5 5 6.5 8 3.5" /></svg>

/* ---------- app tiles, as the mockup draws them ---------- */
// Claude Code's own six-ray asterisk (src/renderer/indicator/RunPicker.tsx CLAUDE_MARK, not exported there), white on #DA7756.
const CLAUDE_MARK = 'm19.6 66.5 19.7-11 .3-1-.3-.5h-1l-3.3-.2-11.2-.3L14 53l-9.5-.5-2.4-.5L0 49l.2-1.5 2-1.3 2.9.2 6.3.5 9.5.6 6.9.4L38 49.1h1.6l.2-.7-.5-.4-.4-.4L29 41l-10.6-7-5.6-4.1-3-2-1.5-2-.6-4.2 2.7-3 3.7.3.9.2 3.7 2.9 8 6.1L37 36l1.5 1.2.6-.4.1-.3-.7-1.1L33 25l-6-10.4-2.7-4.3-.7-2.6c-.3-1-.4-2-.4-3l3-4.2L28 0l4.2.6L33.8 2l2.6 6 4.1 9.3L47 29.9l2 3.8 1 3.4.3 1h.7v-.5l.5-7.2 1-8.7 1-11.2.3-3.2 1.6-3.8 3-2L61 2.6l2 2.9-.3 1.8-1.1 7.7L59 27.1l-1.5 8.2h.9l1-1.1 4.1-5.4 6.9-8.6 3-3.5L77 13l2.3-1.8h4.3l3.1 4.7-1.4 4.9-4.4 5.6-3.7 4.7-5.3 7.1-3.2 5.7.3.4h.7l12-2.6 6.4-1.1 7.6-1.3 3.5 1.6.4 1.6-1.4 3.4-8.2 2-9.6 2-14.3 3.3-.2.1.2.3 6.4.6 2.8.2h6.8l12.6 1 3.3 2 1.9 2.7-.3 2-5.1 2.6-6.8-1.6-16-3.8-5.4-1.3h-.8v.4l4.6 4.5 8.3 7.5L89 80.1l.5 2.4-1.3 2-1.4-.2-9.2-7-3.6-3-8-6.8h-.5v.7l1.8 2.7 9.8 14.7.5 4.5-.7 1.4-2.6 1-2.7-.6-5.8-8-6-9-4.7-8.2-.5.4-2.9 30.2-1.3 1.5-3 1.2-2.5-2-1.4-3 1.4-6.2 1.6-8 1.3-6.4 1.2-7.9.7-2.6v-.2H49L43 72l-9 12.3-7.2 7.6-1.7.7-3-1.5.3-2.8L24 86l10-12.8 6-7.9 4-4.6-.1-.5h-.3L17.2 77.4l-4.7.6-2-2 .2-3 1-1 8-5.5Z'

/** The source's mark in a 100-unit box (the tile clips it to radius 7). */
function Mark({ app }: { app: MissedApp }): JSX.Element {
  switch (app) {
    case 'vercel': // the white triangle on black
      return <svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#000" /><path d="M50 26 78 74H22z" fill="#fff" /></svg>
    case 'claude':
      return <svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#DA7756" /><g transform="translate(22 22) scale(.56)"><path d={CLAUDE_MARK} fill="#fff" /></g></svg>
    case 'stripe': // white S on #635BFF
      return <svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#635BFF" /><path d="M48 40c0-4 3.6-5.8 9.6-5.8 7 0 14.5 2.3 19.5 5.4V24.4C72 22 65.5 20.5 57.6 20.5 41.6 20.5 31 28.9 31 42.9c0 21.8 30 18.3 30 27.7 0 4.7-4.1 6.2-9.8 6.2-7 0-16-2.9-23-6.8v15.6c7.8 3.4 15.7 4.9 23 4.9 16.4 0 27.7-8.1 27.7-22.3C79 44.7 48 48.8 48 40z" fill="#fff" /></svg>
    case 'gmail': // a simplified four-colour M on white
      return <svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff" /><path d="M18 72V36l32 24 32-24v36" fill="none" stroke="#EA4335" strokeWidth="9" strokeLinejoin="round" /><path d="M18 36v36" stroke="#4285F4" strokeWidth="9" strokeLinecap="round" /><path d="M82 36v36" stroke="#34A853" strokeWidth="9" strokeLinecap="round" /><path d="M18 36l8-6 24 18" fill="none" stroke="#FBBC04" strokeWidth="9" strokeLinejoin="round" /></svg>
    case 'backup': // a grey Time Machine-style tile
      return <svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#3a3a3f" /><circle cx="50" cy="50" r="24" fill="none" stroke="#fff" strokeWidth="7" /><path d="M50 34v17l11 7" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" /><path d="M30 26l2 10 10-2" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" /></svg>
    default: { // any other app: a neutral tile with its first letter
      const letter = (app.trim()[0] ?? '?').toUpperCase()
      return <svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#3a3a3f" /><text x="50" y="68" textAnchor="middle" fontSize="52" fontWeight="600" fill="#fff" fontFamily='"Geist", -apple-system, system-ui, sans-serif'>{letter}</text></svg>
    }
  }
}

/** The 26-pt app tile with its hairline rim; `badge`: red = needs you, green = done. */
export function Tile({ app, badge }: { app: MissedApp; badge?: 'red' | 'green' }): JSX.Element {
  return <span className="tile"><Mark app={app} />{badge && <span className={`badge ${badge}`} />}</span>
}

/* ---------- the card ---------- */
export interface MissedCardProps {
  card: MissedCardData
  /** The head's icon, left: the outline line moon unless told otherwise. */
  glyph?: ReactNode
  /** "Ended" — the head's right label writes "Ended · 30 min". */
  title: string
  /** "While you were in it", beside the icon. */
  sub: string
  /** The fold starts open (the `more` state). */
  open?: boolean
  act: (action: NotchyAction, index?: number) => void
  still: boolean
  reduce: boolean
  /** The island's new height after a fold or a cleared row. */
  onHeight?: (h: number) => void
  /** On the glass: lifted / sunk rows, the halo on every label, the recipe's text tones (missed.css .glass). */
  glass?: boolean
}

export function MissedCard(p: MissedCardProps): JSX.Element {
  const [open, setOpen] = useState(!!p.open)
  const [cleared, setCleared] = useState<number[]>([])
  const latest = useRef({ open, cleared })
  latest.current = { open, cleared }
  const clearing = useRef(new Set<number>())
  const { card } = p

  const remove = (index: number): void => {
    const { open, cleared } = latest.current
    if (cleared.includes(index)) return
    const next = [...cleared, index]
    setCleared(next)
    p.onHeight?.(missedCardHeight(card, open, next.length))
  }
  /** Clears the row: it folds shut with a blur (260 ms), then goes, and the next row's answer turns primary (missed.css .b transition). */
  const clear = (e: React.MouseEvent<HTMLButtonElement>, index: number): void => {
    if (clearing.current.has(index)) return
    clearing.current.add(index)
    const row = e.currentTarget.closest('.row') as HTMLElement | null
    if (p.still || !row) { remove(index); return }
    row.style.overflow = 'hidden'
    const a = p.reduce
      ? row.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease', fill: 'forwards' })
      : row.animate([{ height: `${row.offsetHeight}px`, opacity: 1, filter: 'blur(0px)' }, { height: '0px', opacity: 0, filter: 'blur(6px)' }], { duration: 260, easing: 'ease-in', fill: 'forwards' })
    a.onfinish = () => remove(index)
    // The mockup's safety net: finish events do not fire under a headless virtual clock.
    window.setTimeout(() => remove(index), 300)
  }
  const toggle = (): void => {
    const next = !open
    setOpen(next)
    p.onHeight?.(missedCardHeight(card, next, latest.current.cleared.length))
  }

  const rows = card.needYou.map((item, index) => ({ item, index })).filter(({ index }) => !cleared.includes(index))
  const leadIndex = rows[0]?.index
  // On the glass the stack fades in blurred by itself (the mockup's 320 ms at 200): the frost under it is there from
  // the first frame, so the Island's content blur-in is off (MissedIsland). Still / reduce: no motion.
  const arrive = p.glass && !p.still && !p.reduce
  return (
    <div className={`ny-missed${open ? ' open' : ''}${p.glass ? ' glass' : ''}${arrive ? ' arrive' : ''}`} style={{ maxHeight: MISSED_CAP - NOTCH_H }}>
      <div className="head">
        <div className="ic">{p.glyph ?? <LineMoon on={false} alpha={p.glass ? 0.6 : 0.48} />}<span className="lb">{p.sub}</span></div>
        <div className="ic r"><span className="lb">{`${p.title} · ${card.length}`}</span></div>
      </div>
      {rows.map(({ item, index }) => (
        <div className="row lift" key={index} data-missed-row={index}>
          <Tile app={item.app} badge={item.broken ? 'red' : undefined} />
          <span className="nm">{item.title}{item.detail && <small>{item.detail}</small>}</span>
          <span className={`acts${item.answers.length > 1 ? ' two' : ''}`}>
            {item.answers.map((answer, a) => (
              <button
                key={a}
                className={`b ${a > 0 ? 't' : index === leadIndex ? 'w' : 'd'}`}
                data-notchy-action={a === 0 ? 'missed-main' : 'missed-other'}
                data-notchy-index={index}
                aria-label={`${answer}: ${item.title}`}
                onClick={(e) => { e.stopPropagation(); p.act(a === 0 ? 'missed-main' : 'missed-other', index); clear(e, index) }}
              >{answer}</button>
            ))}
          </span>
        </div>
      ))}
      {card.rest.length > 0 && (
        <>
          {/* One text node, as the mockup's: two runs ("6" + " more…") shape apart and shift glyphs by a fraction of a px. */}
          <button className="foot recess" data-notchy-local="fold" aria-expanded={open} aria-label={`${card.rest.length} more`} onClick={(e) => { e.stopPropagation(); toggle() }}>
            {`${card.rest.length} more, nothing urgent`}<span className="chev"><Chevron /></span>
          </button>
          <div className="more">
            {card.rest.map((done, i) => (
              <div className="row done recess" key={i}>
                <Tile app={done.app} badge="green" />
                <span className="nm">{done.title}{done.detail && <small>{done.detail}</small>}</span>
                <span className="st green">Done</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/* ---------- the island around it, shared by both screens ---------- */
export interface MissedIslandProps {
  testId: string
  /** The view this card draws; a new one from main resets the fold and the cleared rows. */
  viewKey: string
  card: MissedCardData
  open: boolean
  title: string
  sub: string
  glyph?: ReactNode
  act: (action: NotchyAction, index?: number) => void
  still: boolean
  reduce: boolean
}

/**
 * The end card in its C2 island: 600 wide, the card's height from `missedCardHeight`, the material from Frost (the
 * shared glass when IslandFrame.glass, else the flat lens colour). A fold or a cleared row only resizes the card, but
 * Island replays the content blur-in and the shadow fade and uses the arrival spring on ANY box change — so after the
 * card's first spring the island is given the mockup's settle spring, no content blur-in, and the shadow by hand
 * (`resize`). On the glass there is no shadow at all (review v3: "no shadow beside the island") and the stack fades in
 * by itself, so the frost never blurs in over the native view.
 */
export function MissedIsland(p: MissedIslandProps): JSX.Element {
  const initialH = missedCardHeight(p.card, p.open)
  const [hs, setHs] = useState({ key: p.viewKey, h: initialH })
  if (hs.key !== p.viewKey) setHs({ key: p.viewKey, h: initialH })
  const frame = useContext(IslandFrame)
  const glass = !!frame.glass
  const sprungRef = useRef(false)
  useEffect(() => { sprungRef.current = true; return () => { sprungRef.current = false } }, [p.viewKey])
  const resize = sprungRef.current
  return (
    <Island
      testId={p.testId}
      box={{ w: MISSED_W, h: hs.h, r: MISSED_R }}
      still={p.still}
      reduce={p.reduce}
      background={LENS_FILL} glass
      notchCover
      shadow={false}
      style={!frame.leaving && !glass ? { boxShadow: C2_SHADOW } : undefined}
      easing={resize ? { h: SETTLE_EASING } : undefined}
      contentIn={!resize && !glass}
    >
      <Frost glass={glass} h={hs.h} />
      <MissedCard key={p.viewKey} card={p.card} glyph={p.glyph} title={p.title} sub={p.sub} open={p.open} act={p.act} still={p.still} reduce={p.reduce} glass={glass} onHeight={(h) => setHs({ key: p.viewKey, h })} />
    </Island>
  )
}

/** The hover line in C2's language: 420 wide, one flat row on the glass — "8 held" · "ends 11:30". */
export function HeldLine({ testId, held, ends, still, reduce, onClick }: { testId: string; held: number; ends: string; still: boolean; reduce: boolean; onClick?: () => void }): JSX.Element {
  const frame = useContext(IslandFrame)
  const glass = !!frame.glass
  const arrive = glass && !still && !reduce
  return (
    <Island testId={testId} box={{ w: HOVER_W, h: HOVER_H, r: MISSED_R }} still={still} reduce={reduce} background={LENS_FILL} glass notchCover shadow={false} style={!frame.leaving && !glass ? { boxShadow: C2_SHADOW } : undefined} contentIn={!glass} onClick={onClick}>
      <Frost glass={glass} h={HOVER_H} short />
      <div className={`ny-missed${glass ? ' glass' : ''}${arrive ? ' arrive' : ''}`}>
        <div className="row flat"><span className="ic"><LineMoon on alpha={0.7} /></span><span className="nm">{`${held} held`}</span><span className="st">{`ends ${ends}`}</span></div>
      </div>
    </Island>
  )
}

/**
 * The one thing that breaks through Do Not Disturb, in C2 (the design session, 2026-11-12: "the whole Do Not Disturb
 * set reads as one family", built from passed parts, no new round): the hover's 420-wide island with its fade black
 * through the notch, one C2 row — the app tile with its red badge, the title in red, the detail grey — and a single
 * white answer on the right, since something broken is the one thing worth acting on at once. A click on the row
 * opens it (`broken-open`), the answer acts (`broken-fix`).
 */
export function BrokenLine({ testId, broken, still, reduce, act }: { testId: string; broken: MissedBroken; still: boolean; reduce: boolean; act: (a: 'broken-open' | 'broken-fix') => void }): JSX.Element {
  const frame = useContext(IslandFrame)
  const glass = !!frame.glass
  const arrive = glass && !still && !reduce
  return (
    <Island testId={testId} box={{ w: HOVER_W, h: HOVER_H, r: MISSED_R }} still={still} reduce={reduce} background={LENS_FILL} glass notchCover shadow={false} style={!frame.leaving && !glass ? { boxShadow: C2_SHADOW } : undefined} contentIn={!glass} onClick={() => act('broken-open')}>
      <Frost glass={glass} h={HOVER_H} short />
      <div className={`ny-missed${glass ? ' glass' : ''}${arrive ? ' arrive' : ''}`}>
        {/* On the glass the broken row is LIFTED like every "needs you" row — white title, red only on the badge (review v3). */}
        <div className="row broken lift">
          <Tile app={broken.app ?? 'other'} badge="red" />
          <span className="nm">{broken.title}{broken.detail ? <small>{broken.detail}</small> : null}</span>
          {broken.answer && (
            <span className="acts"><button type="button" className="b w" data-notchy-action="broken-fix" aria-label={broken.answer} onClick={(e) => { e.stopPropagation(); act('broken-fix') }}>{broken.answer}</button></span>
          )}
        </div>
      </div>
    </Island>
  )
}
