// The one island every Notchy screen draws in (docs/design/notchy/README.md, "Board-wide rules"): opaque black until
// the glass ships, square top flush with the hardware notch, plain bottom radius (40 expanded, 16 compact), Apple's
// island spring (response ≈0.42 s on width, ≈0.5 s on height and radius, damping 0.75 — every mockup's
// springLinear), the content fading in blurred while the shape still grows (Apple's footage: blurred until ≈0.33 s,
// sharp by 0.5 s). A change of size inside one screen (compact → expanded) springs from where the shape is now.
//
// Reduced motion (the system's, or Settings → Notchy "Reduce animation"): no spring, no blur — a 160 ms fade, the
// shape at its size at once. `still`: the final frame with no motion at all (headless renders, e2e).
//
// A change of SCREEN remounts the island (NotchyStage keys on the screen). So that Home → a part's card → Home is one
// shape morphing, not a fold to the notch and a new arrival (owner's third try, 2026-11-13: "smooth like Apple"), an
// island that unmounts leaves its box behind for HANDOFF_MS, and the next island to mount springs from it: the new
// content blurs in as it does for any arrival, the shape never jumps.
import { createContext, useContext, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { springLinear } from '../../../shared/notchy-view'
import { islandHandoff } from '../island-handoff'
import { HAND_EASE, HAND_SPRING_MS, IN_DELAY_MS, IN_MS, RISE_PX } from '../island-crossfade'
import { LOCK_EDGE } from '../../../shared/notch-hold'
import { pillIslandRadius, pillLift } from '../../../shared/notch-pill'

export interface Box { w: number; h: number; r: number }

/** The hardware notch the mockups were drawn on; the real one comes from the display (NotchyStage). */
export const NOTCH: Box = { w: 185, h: 32, r: 10 }

const EASE_W = springLinear(0.42, 0.75, 1.0, 90)
const EASE_H = springLinear(0.5, 0.75, 1.0, 90)
const EXPANDED_SHADOW = '0 10px 28px rgba(0,0,0,.22)'
const shadowOf = (s: true | string): string => (s === true ? EXPANDED_SHADOW : s)
// Going home the spring is damped 0.9 so it lands rather than bouncing past the notch (timer.html, round 3).
const EASE_HOME = springLinear(0.42, 0.9, 1.0, 90)

/** The island's corners: the bottom two under a hardware notch; all four in the pill (a compact one a capsule). */
const cornersOf = (b: Box, pill: boolean): string => (pill ? `${pillIslandRadius(b.h, b.r)}px` : `0 0 ${b.r}px ${b.r}px`)

/** The box the last island left at, and when: an island mounting within HANDOFF_MS springs from it, not the notch. */
let handoff: { box: Box; at: number; top: number } | null = null
const HANDOFF_MS = 500
/** The island's box right now: mid-spring it is the size it has, not the size it was heading for. */
function boxNow(el: HTMLDivElement | null, target: Box | null): Box | null {
  if (el && el.getAnimations().some((a) => a.playState === 'running')) {
    const b = el.getBoundingClientRect()
    return { w: b.width, h: b.height, r: parseFloat(getComputedStyle(el).borderBottomLeftRadius) || target?.r || NOTCH.r }
  }
  return target
}

/**
 * Set by NotchyStage. `tabs`: the open notch's Home | Agents pill (spec §3D, TabsPill.tsx), drawn 8 pt under the island
 * so no screen has to know. `leaving`: the view went away; the island folds back into the notch and its content fades.
 */
export const IslandFrame = createContext<{ tabs: ((top: number) => ReactNode) | null; leaving: boolean; /** The lock is on: the blue edge along the bottom (the agents notch's look). */ locked?: boolean; /** macOS's glass can sit under a glass card (NotchIndicator glassKind). */ glass?: boolean; /** Talk to any card: the voice row, while the key is held over this card (talk.html). */ voice?: { bars: number[]; words: string | null } | null; /** The hardware notch on this display (NotchyStage): a screen that sizes itself round it (Home's ears) reads it here. */ notch?: { width: number; height: number }; /** A display with no notch: the floating pill (shared/notch-pill.ts) — every corner round, the notch's band lifted off a card, no fold home. */ pill?: boolean; /** Home floating under a HARDWARE notch (shared/notch-pill.ts homeFloatTop): how far the card's top sits under the notch's top. It grows down out of the notch and folds back up into it. 0: not floating. */ rise?: number }>({ tabs: null, leaving: false })

/** Home's edit mode, held by NotchyStage: the sliders button sits in the row under the card (TabsPill), not on Home. */
export const HomeEdit = createContext<{ edit: boolean; setEdit: (on: boolean) => void } | null>(null)

/** talk.html: the card grows 42 for the voice row; only a card (an expanded island) takes one, never a compact pill. */
export const VOICE_ROW_GROWS = 42
const VOICE_BARS = 9

/**
 * The voice row (talk.html, passed): 9 bars, 2 pt wide with 1.5 pt gaps, heights 4–16 from the voice (the waveform is 0–100), mic-in-use
 * orange; the words at 15 Regular #F2F2F2 once they are read (Parakeet reads at the release, so they arrive then —
 * the mockup's word-by-word arrival needs a streaming read Notchy does not have). Sits 4 above the card's resting bottom.
 */
function VoiceRow({ top, voice, reduce }: { top: number; voice: { bars: number[]; words: string | null }; reduce: boolean }): JSX.Element {
  const src = voice.bars.length ? voice.bars : [0]
  const bars = Array.from({ length: VOICE_BARS }, (_, i) => src[Math.floor((i / VOICE_BARS) * src.length)] ?? 0)
  return (
    <div data-notchy-voice style={{ position: 'absolute', left: 22, right: 22, top, height: 24, display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 1.5, width: 31, flex: 'none' }}>
        {bars.map((b, i) => (
          <span key={i} style={{ width: 2, borderRadius: 1, background: '#FF9F0A', height: Math.round(4 + Math.max(0, Math.min(1, b / 100)) * 12), transition: reduce ? undefined : 'height 80ms linear' }} />
        ))}
      </div>
      {voice.words && (
        <span style={{ flex: 1, minWidth: 0, color: '#F2F2F2', fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', animation: reduce ? undefined : 'notchy-voice-in 170ms ease-out' }}>
          {voice.words}
        </span>
      )}
      <style>{'@keyframes notchy-voice-in{from{opacity:0;filter:blur(6px)}to{opacity:1;filter:blur(0)}}'}</style>
    </div>
  )
}

export interface IslandProps {
  /** The size it springs to. */
  box: Box
  /** Where it starts on first mount (default: the hardware notch). */
  from?: Box
  still: boolean
  reduce: boolean
  /** The island's own background (Spotify's gradient), else black. A coloured island keeps a hard black notch on top. */
  background?: string
  /** Draws the hard black 185×32 cut-out above a coloured island (a real cut-out shows nothing). */
  notchCover?: boolean
  /** The expanded shadow (cards); compact pills have none. A string is a mockup's own shadow. */
  shadow?: boolean | string
  /** Spring overrides for a screen whose mockup used its own (timer's close damps 0.9). */
  easing?: { w?: string; h?: string }
  /** ms before the spring starts (mockups: 60). */
  delay?: number
  /** The content blur-in (mockups: 320 ms after 180 ms). Off for screens that run their own content motion. */
  contentIn?: boolean
  className?: string
  style?: CSSProperties
  children?: ReactNode
  /** The data attributes for e2e and the hit test. */
  testId?: string
  /**
   * A glass card (the agents' C2 family): where macOS's glass is on, the island's own fill goes clear and its box is
   * sent to the native glass view (NotchIndicator, `data-notchy-glass`); the page paints the frost on top.
   */
  glass?: boolean
  onClick?: () => void
}

export function Island(p: IslandProps): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const lastRef = useRef<Box | null>(null)
  const frame = useContext(IslandFrame)
  // A card (shadowed, expanded) grows for the voice row; a compact pill never does.
  const voiceOn = !!frame.voice && !frame.leaving && !!p.shadow
  // The pill (shared/notch-pill.ts): a card loses the band its screen kept empty for the hardware notch, all but a
  // little; it grows out of the pill and, going, fades where it is — there is no notch to fold into.
  const pill = !!frame.pill
  const lift = pill ? pillLift(p.box.h, frame.notch?.height ?? NOTCH.h) : 0
  // Floating under a hardware notch (Home, owner 2026-11-14): it starts as the notch itself, `rise` above its own top.
  const rise = frame.rise ?? 0
  const notchBox: Box = frame.notch ? { w: frame.notch.width, h: frame.notch.height, r: NOTCH.r } : NOTCH
  const home: Box = rise > 0 ? notchBox : pill && frame.notch ? { w: frame.notch.width, h: frame.notch.height, r: frame.notch.height / 2 } : NOTCH
  const live = voiceOn ? { ...p.box, h: p.box.h + VOICE_ROW_GROWS - lift } : { ...p.box, h: p.box.h - lift }
  const target = frame.leaving ? (rise > 0 ? notchBox : pill ? lastRef.current ?? live : NOTCH) : live
  const { w, h, r } = target
  const leavingRef = useRef(frame.leaving)
  leavingRef.current = frame.leaving
  // Unmounting while up (a change of screen): leave the box behind for the next island. Folding home leaves nothing.
  useLayoutEffect(() => () => {
    if (leavingRef.current) return
    const box = boxNow(ref.current, lastRef.current)
    if (box) handoff = { box, at: Date.now(), top: ref.current?.getBoundingClientRect().top ?? 0 }
  }, [])
  const tabsRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    const c = contentRef.current
    if (!el) return
    // First mount: from the box the last island left (a change of screen, moments ago), else the notch.
    const own = lastRef.current === null && !p.from && handoff && Date.now() - handoff.at < HANDOFF_MS ? handoff.box : null
    const ownTop = own && handoff ? handoff.top : 0
    if (own) handoff = null
    // 2026-11-13 (island-handoff.ts): the agents list's Home tab handed its island over — spring from the list's box.
    const list = lastRef.current === null && !p.from && !own && !frame.leaving ? islandHandoff.take(Date.now(), 'agents') : null
    const handed = own ?? (list ? { w: list.width, h: list.height, r: list.radius } : null)
    // A handed box at another height (Home floats under a notched Mac's notch; a part's card hangs from it): the shape
    // moves there on the same spring, so the morph never jumps.
    const handedTop = own ? ownTop : list ? list.top : null
    let from = lastRef.current ?? p.from ?? handed ?? home
    const outOfNotch = from === home
    const lastWasCard = lastRef.current !== null || handed !== null
    // Caught mid-spring (a click on the pill while it still grows): start from the size it has NOW, not the size it was
    // heading for, or the new spring would begin with a jump.
    from = boxNow(el, from) ?? from
    lastRef.current = { w, h, r }
    for (const a of el.getAnimations()) a.cancel()
    if (c) for (const a of c.getAnimations()) a.cancel()
    const t = tabsRef.current
    if (t) for (const a of t.getAnimations()) a.cancel()
    // The pill going: a fade where it stands (no housing to fold into; owner, 2026-09-28: "it just goes").
    if (frame.leaving && pill && rise === 0 && !p.still) {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: p.reduce ? 160 : 220, fill: 'forwards', easing: 'ease-out' })
      return
    }
    if (p.still || (from.w === w && from.h === h && from.r === r)) return
    if (frame.leaving) {
      if (c) c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: p.reduce ? 120 : 150, fill: 'forwards', easing: 'ease-out' })
      if (p.reduce) { el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards', easing: 'ease' }); return }
      const homeSpring: KeyframeAnimationOptions = { duration: 700, fill: 'backwards', easing: EASE_HOME }
      el.animate([{ width: `${from.w}px` }, { width: `${w}px` }], homeSpring)
      el.animate([{ height: `${from.h}px` }, { height: `${h}px` }], homeSpring)
      el.animate([{ borderRadius: cornersOf(from, pill) }, { borderRadius: cornersOf(target, pill) }], homeSpring)
      // Floating Home folds back UP into the notch it came out of.
      if (rise > 0) el.animate([{ transform: 'translateX(-50%)' }, { transform: `translateX(-50%) translateY(${-rise}px)` }], { ...homeSpring, fill: 'forwards' })
      return
    }
    if (p.reduce) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease' })
      return
    }
    // From the agents list (island-crossfade.ts): the shape moves on the first frame and the content comes in while the
    // list's copy is still leaving — one motion, no wait.
    // 2026-11-14 (round 3): from the list it is the hand's own spring (HAND_SPRING_MS, no overshoot), the same one the agents
    // body runs the other way — width, height and corners on ONE curve, so no edge settles after another.
    const opts: KeyframeAnimationOptions = list ? { duration: HAND_SPRING_MS, delay: 0, fill: 'backwards' } : { duration: 1000, delay: p.delay ?? 60, fill: 'backwards' }
    const ew = list ? HAND_EASE : p.easing?.w ?? EASE_W
    const eh = list ? HAND_EASE : p.easing?.h ?? EASE_H
    el.animate([{ width: `${from.w}px` }, { width: `${w}px` }], { ...opts, easing: ew })
    el.animate([{ height: `${from.h}px` }, { height: `${h}px` }], { ...opts, easing: eh })
    el.animate([{ borderRadius: cornersOf(from, pill) }, { borderRadius: cornersOf(target, pill) }], { ...opts, easing: eh })
    // Where it starts vertically: out of the notch (floating Home grows DOWN from it), or the handed box's own top.
    const dy = handedTop !== null ? Math.round(handedTop - el.getBoundingClientRect().top) : !lastWasCard && outOfNotch ? -rise : 0
    if (dy) el.animate([{ transform: `translateX(-50%) translateY(${dy}px)` }, { transform: 'translateX(-50%)' }], { ...opts, easing: eh })
    // The Home | Agents pill rides the island's bottom on the SAME spring (Agents session, 735f2414: Home ↔ Agents is one
    // motion; the pill used to drop in 0.42 s after the card had settled).
    if (t) t.animate([{ transform: `translateY(${from.h - h + dy}px)` }, { transform: 'translateY(0)' }], { ...opts, easing: eh })
    // The shadow grows in only out of the notch; a change of size inside a screen keeps it (the timer port's note).
    if (p.shadow && !lastWasCard) el.animate([{ boxShadow: '0 0 0 rgba(0,0,0,0)' }, { boxShadow: shadowOf(p.shadow) }], { duration: 500, delay: 160, fill: 'backwards', easing: 'ease-out' })
    if (c && p.contentIn !== false) {
      // No blur from the list (round 3): it arrives sharp, once the shape is mostly there.
      if (list) c.animate([{ opacity: 0, transform: `translateX(-50%) translateY(${RISE_PX}px)` }, { opacity: 1, transform: 'translateX(-50%) translateY(0)' }], { duration: IN_MS, delay: IN_DELAY_MS, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.2,1)' })
      // 2026-11-15 (blank panel, shared/blank-panel.ts): 180 → 120 ms. With the glass up the shape stood empty ~250 ms
      // on every open (e2e blank-panel measured 267 on fast music switches) and read as "when stuff loads it's blank".
      else c.animate([{ opacity: 0, filter: 'blur(10px)' }, { opacity: 1, filter: 'blur(0px)' }], { duration: 320, delay: 120, fill: 'backwards', easing: 'cubic-bezier(.3,.7,.3,1)' })
    }
    // A new size is a new spring; the content is the screen's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h, r, p.still, p.reduce, frame.leaving, pill, rise])
  return (
    <>
    <div
      ref={ref}
      data-notchy-island={p.testId ?? ''}
      // The pill: no black notch fade on top of the glass (glass-frost.css, missed.css; owner 2026-11-14).
      data-ny-pill={pill ? '' : undefined}
      data-notchy-glass={p.glass && frame.glass && !frame.leaving ? (pill ? pillIslandRadius(h, r) : r) : undefined}
      className={p.className}
      onClick={p.onClick}
      style={{
        position: 'absolute', left: '50%', top: 0, transform: 'translateX(-50%)',
        width: w, height: h, borderRadius: cornersOf(target, pill),
        background: p.glass && frame.glass ? 'transparent' : p.background ?? '#000', overflow: 'hidden',
        boxShadow: [frame.locked && !frame.leaving && !pill ? LOCK_EDGE : '', p.shadow && !frame.leaving ? shadowOf(p.shadow) : ''].filter(Boolean).join(', ') || undefined,
        ...p.style,
      }}
    >
      {/* --ny-lift / --ny-card-r: the pill's frost sits on the card itself, not on the box above it (glass-frost.css). */}
      <div ref={contentRef} style={{ position: 'absolute', left: '50%', top: -lift, transform: 'translateX(-50%)', width: p.box.w, height: p.box.h, ...(pill ? { ['--ny-lift' as string]: `${lift}px`, ['--ny-card-r' as string]: `${pillIslandRadius(live.h, live.r)}px` } : {}) }}>
        {p.children}
      </div>
      {voiceOn && frame.voice && <VoiceRow top={p.box.h - 4 - lift} voice={frame.voice} reduce={p.reduce} />}
      {p.notchCover && !pill && (
        <div style={{ position: 'absolute', left: '50%', top: 0, transform: 'translateX(-50%)', width: 'var(--ny-notch-w, 185px)', height: 'var(--ny-notch-h, 32px)', background: '#000', borderRadius: '0 0 10px 10px', zIndex: 2 }} />
      )}
    </div>
    {frame.tabs && !frame.leaving && <div ref={tabsRef} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 0 }}>{frame.tabs(h + 8)}</div>}
    </>
  )
}
