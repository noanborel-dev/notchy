// Volume and brightness (spec §2): the band that replaces Apple's volume/brightness HUD. Ported from
// docs/design/notchy/mockups/volume.html (v5, passed 2026-11-11), its header is the record: a 425×32 band flush with
// the notch, the output device on the leading wing, Apple's 16 steps as capsule bars on the trailing one. An unlit
// slot is a 3.5×5 capsule at white 22 %; a lit bar springs up out of it (base 5) — the pour, left to right 22 ms apart
// from 300 ms, after the glyph is sharp. At rest the lit bars are a wedge 7 → 16 px. While music plays they dance under
// a taller wedge outline (10 → 20 px) — a STYLISED signal, never real audio (spec §2 anti-goals); the curve and its
// measurements (MEASURED, revvol/barh.py) are in the mockup's header and ported verbatim below. Brightness is light,
// not loudness: one height, 14 px, luminance ramping 45 % → 100 % toward the level, a live sun whose rays grow with
// the level, the newest bar blooming. Mute keeps the wedge in a red cast. A press past a limit stretches the island's
// pressed edge (directional rubber band, 10 px) and squeezes it 1.5 px, with every lit bar kicked (volume) or a 200 ms
// bloom flash (brightness — no height kick, there is no loudness).
//
// A key press arrives as a NEW view with the new level while this stays mounted (NotchyStage keys by screen): the
// meter moves to it live — no remount, no replayed pour — the way the mockup's model updates on a key. A new view with
// the SAME level at 0 or 16 (and the same kind, mute and playing) is read as a press past the limit; that relies on
// main sending a fresh view per key even when nothing changed.
//
// still: the mockup's ?still final frame, no motion. reduce: fades only — the bars at their rest heights at once, no
// spring, no dance, no stretch; the glyph crossfade and the slot fade are CSS transitions. The loop runs only while
// something moves (the open, a change, music playing) and stops when it settles or on unmount — no timers at idle
// (battery is the #1 complaint about notch apps).
//
// Apple's SF Symbol exports (the mockup's assets/) are never committed: `view.data.glyphs` carries the helper's runtime
// images when it has them; otherwise the drawn stand-ins below — honest silhouettes at the exports' frame sizes, not
// traced. The sun is the mockup's own drawing (SF sun.max.fill's core and ray geometry, drawn live).
import { useLayoutEffect, useRef } from 'react'
import { Island } from '../Island'
import type { ScreenProps } from '../types'
import type { VolumeData } from '../../../../shared/notchy-view'
import './volume.css'

/* ---------- the meter maths (pure, exported for tests) ---------- */

/** Apple's own count of volume/brightness steps. */
export const STEPS = 16
/** An unlit slot's capsule height; a lit bar springs up out of it (mockup header, Z). */
export const NUB = 5
const LIT_MIN = 7, REST_MAX = 16, LIVE_MIN = 10, LIVE_MAX = 20, BRIGHT_H = 14
/** One slot to the next, px (16 × 6.5 − 3 = 101, the .bars width). */
export const SLOT_PITCH = 6.5

/** The wedge at rest: 7 → 16 px across the 16 slots. */
export const restHeight = (i: number): number => LIT_MIN + (REST_MAX - LIT_MIN) * i / (STEPS - 1)
/** The wedge outline while music plays: 10 → 20 px; the bars dance under it. */
export const liveHeight = (i: number): number => LIVE_MIN + (LIVE_MAX - LIVE_MIN) * i / (STEPS - 1)

/** The sun's ray length factor for a brightness level: 35 % at step 1 → 100 % at 16 (header J). */
export const rayFactor = (level: number): number => (level <= 0 ? 0.35 : 0.35 + 0.65 * (level - 1) / 15)

/**
 * One slot's target height. `dance` is the music follower's value for that slot (0–1) while music plays; `kick` is the
 * limit press (every lit bar to the outline's top for 150 ms). Unlit → the nub. PURE.
 */
export function slotTarget(o: { i: number; lit: number; bright: boolean; moving: boolean; kick?: boolean; dance?: number }): number {
  if (o.i >= o.lit) return NUB
  if (o.bright) return BRIGHT_H
  if (o.kick) return LIVE_MAX
  if (o.moving && o.dance !== undefined) return NUB + (liveHeight(o.i) - NUB) * (0.15 + 0.85 * o.dance)
  return restHeight(o.i)
}

/** Every slot's height in the final (still) frame: the rest wedge, or 14 px flat for brightness, nubs unlit. PURE. */
export const restHeights = (lit: number, bright: boolean): number[] =>
  Array.from({ length: STEPS }, (_, i) => slotTarget({ i, lit, bright, moving: false }))

/** The lit bars' luminance under brightness: white 45 % (slot 1) → 100 % (slot 16) — brighter toward the level. */
export const brightLuminance = (i: number): number => 0.45 + 0.55 * i / (STEPS - 1)

/** The 8 round-capped rays of the live sun in its 132 box (core r 26.5), for a ray factor `f` (header J, v5 nit). */
export function sunRays(f: number): { x1: number; y1: number; x2: number; y2: number }[] {
  const g = Math.max(0.2, Math.min(1.15, f))
  const inner = g < 0.675 ? 35 : 37                       /* below 50 % the inner end moves in, so the gap never grows */
  const len = Math.max(11, 20 * g), r0 = inner + 5.5, r1 = inner + len - 5.5
  const out: { x1: number; y1: number; x2: number; y2: number }[] = []
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4, c = Math.cos(a), s = Math.sin(a)
    out.push({ x1: 66 + c * r0, y1: 66 + s * r0, x2: 66 + c * r1, y2: 66 + s * r1 })
  }
  return out
}

/** A seeded PRNG (the mockup's mulberry-style), so the dance is the same every time it is measured. */
function prng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * The dance while music plays — a stylised MUSIC signal, NOT audio (header H2): per bar a seeded random target every
 * 110–170 ms, 35 % real peaks (0.85–1.0) and the rest 0.22·rnd² (a bar never goes 3 draws without a low or 6 without
 * a peak), neighbours mixed 0.1/0.8/0.1, a 120 BPM beat that pushes a random half of the lit bars +0.4 for 90 ms and
 * all of them +0.3 on the downbeat, then a 40 ms attack / 110 ms release follower on real frame time. Returns
 * `(t seconds, dt seconds, lit) → m[16]`, each 0–1. PURE given the seed.
 */
export function createDance(seed = 20261111): (t: number, dt: number, lit: number) => number[] {
  const rnd = prng(seed)
  const raw: number[] = new Array(STEPS).fill(0.3)
  const nextAt = Array.from({ length: STEPS }, () => rnd() * 0.15)
  const env: number[] = new Array(STEPS).fill(0.3)
  const sinceLow: number[] = new Array(STEPS).fill(0), sincePeak: number[] = new Array(STEPS).fill(0)
  let beatIndex = -1
  const pushed: number[] = new Array(STEPS).fill(0)
  let pushUntil = 0
  return (t, dt, n) => {
    for (let i = 0; i < STEPS; i++) {
      if (t >= nextAt[i]) {
        let peak = rnd() < 0.35
        if (sinceLow[i] >= 3) peak = false
        else if (sincePeak[i] >= 6) peak = true
        raw[i] = peak ? 0.85 + 0.15 * rnd() : 0.22 * Math.pow(rnd(), 2)
        if (peak) { sincePeak[i] = 0; sinceLow[i]++ } else { sinceLow[i] = 0; sincePeak[i]++ }
        nextAt[i] = t + 0.11 + 0.06 * rnd()
      }
    }
    const bi = Math.floor(t / 0.5)                        /* 120 BPM */
    if (bi !== beatIndex) {
      beatIndex = bi
      pushUntil = t + 0.09
      const down = bi % 4 === 0
      for (let i = 0; i < STEPS; i++) pushed[i] = down ? 0.3 : (i < n && rnd() < 0.5 ? 0.4 : 0)
    }
    const push = t < pushUntil
    const out: number[] = new Array(STEPS)
    for (let i = 0; i < STEPS; i++) {
      const l = raw[Math.max(0, i - 1)], r = raw[Math.min(STEPS - 1, i + 1)]
      const target = Math.min(1, 0.1 * l + 0.8 * raw[i] + 0.1 * r + (push ? pushed[i] : 0))
      const tau = target > env[i] ? 0.04 : 0.11           /* 40 ms attack, 110 ms release */
      env[i] += (target - env[i]) * (1 - Math.exp(-dt / tau))
      out[i] = env[i]
    }
    return out
  }
}

export interface Spring { x: number; v: number; target: number }

/** Semi-implicit Euler, sub-stepped ≤ 4 ms so a dropped frame cannot blow the stiff follower up (the mockup's). */
export function stepSpring(s: Spring, dt: number, response: number, zeta: number): void {
  const w = 2 * Math.PI / response, n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n
  for (let k = 0; k < n; k++) {
    const a = -w * w * (s.x - s.target) - 2 * zeta * w * s.v
    s.v += a * h
    s.x += s.v * h
  }
}

/**
 * The rubber band past a limit, sampled for a keyframe animation: the pressed edge's stretch `s` (to 10 px, released
 * after 110 ms, spring 0.35 / 0.6) and the squeeze `q` (1.5 px, volume only — brightness flashes instead), every
 * `stepMs`, until both have settled. PURE.
 */
export function limitStretchFrames(squeeze: boolean, stepMs = 8): { s: number; q: number }[] {
  const s: Spring = { x: 0, v: 0, target: 10 }, q: Spring = { x: 0, v: 0, target: squeeze ? 1.5 : 0 }
  const out: { s: number; q: number }[] = [{ s: 0, q: 0 }]
  for (let t = stepMs; t <= 900; t += stepMs) {
    if (t >= 110) { s.target = 0; q.target = 0 }
    stepSpring(s, stepMs / 1000, 0.35, 0.6)
    stepSpring(q, stepMs / 1000, 0.35, 0.6)
    out.push({ s: Math.max(0, s.x), q: Math.max(0, q.x) })
    if (t > 120 && Math.abs(s.x) < 0.03 && Math.abs(s.v) < 1 && Math.abs(q.x) < 0.01) break
  }
  out[out.length - 1] = { s: 0, q: 0 }
  return out
}

/** Which device glyph the leading wing shows (the mockup's drawGlyph). PURE. */
export type Glyph = 'spk0' | 'spk1' | 'spk2' | 'spk3' | 'mute' | 'pods' | 'sun'
export function glyphFor(d: Pick<VolumeData, 'kind' | 'level' | 'muted'>): Glyph {
  if (d.kind === 'brightness') return 'sun'
  if (d.kind === 'airpods') return 'pods'
  if (d.muted) return 'mute'
  return d.level === 0 ? 'spk0' : d.level <= 5 ? 'spk1' : d.level <= 10 ? 'spk2' : 'spk3'
}

/* ---------- the live meter: the mockup's frame() against the DOM, started only while something moves ---------- */

interface Bar extends Spring { el: HTMLElement; popUntil: number; on: boolean; riseAt: number; bloomAt: number; bloomIn: number; bloomOut: number }

class Meter {
  private readonly bars: Bar[]
  private readonly content: HTMLElement
  private readonly barsWrap: HTMLElement
  private readonly rays: SVGGElement | null
  /** The island (Island.tsx's element) and its content wrapper, for the rubber band. */
  private readonly island: HTMLElement | null
  private readonly wrapper: HTMLElement | null
  private data: VolumeData
  private dance = createDance()
  private raf = 0
  private last = 0
  private t0 = 0
  /** When the glyph starts blurring in and the bars fading in (140 ms after the open); Infinity until shown. */
  private revealAt = Infinity
  private beatUntil = 0
  private readonly raysS: Spring & { popUntil: number } = { x: 0.35, v: 0, target: 0.35, popUntil: 0 }
  private readonly b: Spring = { x: 0, v: 0, target: 0 }
  private stretch: Animation[] = []

  constructor(root: HTMLElement, data: VolumeData) {
    this.data = data
    this.content = root.querySelector<HTMLElement>('.content') as HTMLElement
    this.barsWrap = root.querySelector<HTMLElement>('.barsWrap') as HTMLElement
    this.rays = root.querySelector<SVGGElement>('.rays')
    this.island = root.closest<HTMLElement>('[data-notchy-island]')
    this.wrapper = root.parentElement
    this.bars = Array.from(root.querySelectorAll<HTMLElement>('.bars i')).map((el) => ({ el, x: NUB, v: 0, target: NUB, popUntil: 0, on: false, riseAt: 0, bloomAt: -1e9, bloomIn: 160, bloomOut: 240 }))
  }

  private get lit(): number { return this.data.level }
  private get bright(): boolean { return this.data.kind === 'brightness' }
  private get moving(): boolean { return this.data.playing && !this.data.muted && !this.bright }

  setData(d: VolumeData): void { this.data = d }

  /** The final frame, no motion (still, and Reduce animation). */
  drawFinal(): void {
    this.stop()
    this.content.style.opacity = '1'
    this.content.style.filter = 'none'
    this.barsWrap.style.opacity = '1'
    const hs = restHeights(this.lit, this.bright)
    this.bars.forEach((b, i) => { b.on = i < this.lit; b.x = b.target = hs[i]; b.v = 0; b.riseAt = 0; b.popUntil = 0; b.bloomAt = -1e9 })
    this.raysS.x = this.raysS.target = rayFactor(this.data.level)
    this.drawBars()
    this.drawSun()
  }

  /** First shown: the island springs (Island.tsx, delay 60 ms as the mockup's after(60, show)); the content follows. */
  open(): void {
    const now = performance.now()
    const openAt = now + 60
    this.t0 = now
    this.revealAt = openAt + 140
    this.raysS.x = this.raysS.target = rayFactor(this.data.level)
    /* the pour: lit bars rise from nubs left to right, 22 ms apart, from 300 ms — after the content is sharp */
    this.bars.forEach((b, i) => { b.x = NUB; b.v = 0; b.on = false; b.riseAt = openAt + 300 + i * 22 })
    this.drawBars()
    this.drawSun()
    this.start()
  }

  /** A new view while shown (the mockup's key handlers). */
  change(prev: VolumeData, next: VolumeData): void {
    this.data = next
    const now = performance.now()
    if (prev.kind !== next.kind) {
      this.raysS.x = this.raysS.target = rayFactor(next.level)
    } else if (prev.level !== next.level) {
      this.nudge(prev.level, next.level, now)
    } else if (prev.muted === next.muted && prev.playing === next.playing && (next.level <= 0 || next.level >= STEPS)) {
      this.limit(next.level >= STEPS ? 1 : -1, now)
    }
    this.start()
  }

  private nudge(before: number, after: number, now: number): void {
    this.bars.forEach((b) => { if (b.riseAt) { b.riseAt = 0; b.popUntil = now + 500 } })
    if (!this.bright) return
    /* only the changed bar bounces (and the one that was the top); the rest go back to the follower */
    const lo = Math.min(before, after), hi = Math.max(before, after)
    this.bars.forEach((b, i) => { if (i < lo - 1 || i >= hi) b.popUntil = 0 })
    this.raysS.target = rayFactor(after)
    this.raysS.popUntil = now + 500
    if (after > before) { const b = this.bars[after - 1]; b.bloomAt = now; b.bloomIn = 160; b.bloomOut = 240 }
  }

  private limit(dir: 1 | -1, now: number): void {
    if (this.bright) {
      /* brightness: a flash, not a kick — every lit bar blooms for 200 ms */
      this.bars.forEach((b, i) => { if (i < this.lit) { b.bloomAt = now; b.bloomIn = 70; b.bloomOut = 130 } })
    } else {
      this.beatUntil = now + 150
      this.bars.forEach((b) => { b.popUntil = now + 450 })
    }
    this.stretchIsland(dir, !this.bright)
  }

  /**
   * The directional rubber band on the island's own element: its width grows by the stretch and it shifts by half of
   * it so only the pressed edge moves; the content wrapper shifts back so the glyph and bars stay centred on the
   * camera (the mockup's drawShape). Additive animations, so a spring Island.tsx is still running is left alone; the
   * squeeze is a clip of the bottom (Island owns `height`). A second press mid-stretch restarts it from rest.
   */
  private stretchIsland(dir: 1 | -1, squeeze: boolean): void {
    const island = this.island
    if (!island) return
    for (const a of this.stretch) a.cancel()
    const frames = limitStretchFrames(squeeze)
    const opts: KeyframeAnimationOptions = { duration: frames.length * 8, easing: 'linear' }
    const add: KeyframeAnimationOptions = { ...opts, composite: 'add' }
    const r = parseFloat(getComputedStyle(island).borderBottomLeftRadius) || 16
    this.stretch = [
      island.animate(frames.map((f) => ({ width: `${f.s.toFixed(2)}px`, transform: `translateX(${(dir * f.s / 2).toFixed(2)}px)` })), add),
    ]
    if (squeeze) this.stretch.push(island.animate(frames.map((f) => ({ clipPath: `inset(0 0 ${f.q.toFixed(2)}px 0 round 0 0 ${r}px ${r}px)` })), opts))
    if (this.wrapper) this.stretch.push(this.wrapper.animate(frames.map((f) => ({ transform: `translateX(${(-dir * f.s / 2).toFixed(2)}px)` })), add))
  }

  /* bar targets: wedge at rest, music under the wedge outline while playing, 14 px flat for brightness, nub when unlit;
     mute freezes the wedge (red cast). On open each lit bar waits at its nub until riseAt. */
  private barTargets(t: number, dt: number, tn: number): void {
    const n = this.lit, bright = this.bright, moving = this.moving
    const m = moving ? this.dance(t, dt, n) : null
    const kick = tn < this.beatUntil
    this.bars.forEach((b, i) => {
      const on = i < n
      b.target = tn < b.riseAt ? NUB : slotTarget({ i, lit: n, bright, moving, kick, dance: m ? m[i] : undefined })
      if (on !== b.on) { b.on = on; b.popUntil = tn + 500 }
      if (b.riseAt && tn >= b.riseAt) { b.popUntil = tn + 500; b.riseAt = 0 }
    })
  }

  private bloom(b: Bar, tn: number): number {
    const dt = tn - b.bloomAt
    if (dt < 0) return 0
    if (dt < b.bloomIn) return dt / b.bloomIn
    return Math.max(0, 1 - (dt - b.bloomIn) / b.bloomOut)
  }

  private drawBars(tn = performance.now()): void {
    const n = this.lit, bright = this.bright, muted = this.data.muted && !bright
    this.bars.forEach((b, i) => {
      const h = Math.max(NUB, b.x), on = i < n
      b.el.style.height = h.toFixed(2) + 'px'
      b.el.style.marginTop = (-h / 2).toFixed(2) + 'px'
      b.el.classList.toggle('on', on && !muted)
      b.el.classList.toggle('dim', on && muted)
      if (bright && on) {
        const lum = brightLuminance(i), g = this.bloom(b, tn)
        b.el.style.opacity = Math.min(1, lum + (1 - lum) * g).toFixed(3)
        b.el.style.boxShadow = g > 0.01 ? `0 0 6px rgba(255,255,255,${(0.55 * g).toFixed(3)})` : ''
      } else { b.el.style.opacity = ''; b.el.style.boxShadow = '' }
    })
  }

  private drawSun(): void {
    if (!this.rays) return
    this.rays.innerHTML = sunRays(this.raysS.x).map((l) => `<line x1="${l.x1.toFixed(2)}" y1="${l.y1.toFixed(2)}" x2="${l.x2.toFixed(2)}" y2="${l.y2.toFixed(2)}"/>`).join('')
  }

  private settled(tn: number): boolean {
    if (this.moving || tn < this.revealAt + 200 || tn < this.beatUntil) return false
    if (Math.abs(this.b.x - this.b.target) > 0.002 || Math.abs(this.b.v) > 0.01) return false
    if (tn < this.raysS.popUntil || Math.abs(this.raysS.x - this.raysS.target) > 0.002 || Math.abs(this.raysS.v) > 0.01) return false
    for (const b of this.bars) {
      if (b.riseAt || tn < b.popUntil || Math.abs(b.x - b.target) > 0.02 || Math.abs(b.v) > 0.5) return false
      if (tn - b.bloomAt < b.bloomIn + b.bloomOut) return false
    }
    return true
  }

  private readonly frame = (tn: number): void => {
    this.raf = 0
    const dt = Math.min(0.032, Math.max(0, tn - this.last) / 1000)
    this.last = tn
    const t = (tn - this.t0) / 1000
    this.barTargets(t, dt, tn)
    /* content reveal (blur + opacity): a timed ease, 140 → 340 ms, so the pour at 300 ms lands on a sharp glyph */
    const u = Math.max(0, Math.min(1, (tn - this.revealAt) / 200))
    const c = 1 - Math.pow(1 - u, 3)
    this.b.target = tn >= this.revealAt ? 1 : 0
    stepSpring(this.b, dt, 0.32, 1)
    const rayPop = tn < this.raysS.popUntil
    stepSpring(this.raysS, dt, rayPop ? 0.3 : 0.14, rayPop ? 0.55 : 1)
    for (const b of this.bars) { const pop = tn < b.popUntil; stepSpring(b, dt, pop ? 0.3 : 0.14, pop ? 0.55 : 1) }
    this.drawBars(tn)
    if (this.bright) this.drawSun()
    this.content.style.opacity = c.toFixed(3)
    this.content.style.filter = c > 0.995 ? 'none' : `blur(${(8 * (1 - c)).toFixed(2)}px)`
    this.barsWrap.style.opacity = Math.max(0, Math.min(1, this.b.x)).toFixed(3)
    if (!this.settled(tn)) this.raf = requestAnimationFrame(this.frame)
  }

  private start(): void {
    if (this.raf) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  private stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  dispose(): void {
    this.stop()
    for (const a of this.stretch) a.cancel()
    this.stretch = []
  }
}

/* ---------- the device glyphs: the helper's SF Symbol export, else a drawn stand-in at the export's frame ---------- */

const W = '#fff'
const RED = '#ff453a'

/** speaker.fill's silhouette in an export frame: a body and a cone, the cone's edge straight. Local box 80×85. */
const Cone = ({ dx = 0, dy = 0, fill = W }: { dx?: number; dy?: number; fill?: string }): JSX.Element => (
  <path transform={`translate(${dx} ${dy})`} fill={fill} stroke={fill} strokeWidth="4" strokeLinejoin="round"
    d="M14 30 H30 L52 10.5 Q56 8 56 13 V72 Q56 77 52 74.5 L30 55 H14 Q12 55 12 53 V32 Q12 30 14 30 Z" />
)
const Waves = ({ n, dx = 0, dy = 0 }: { n: 1 | 2 | 3; dx?: number; dy?: number }): JSX.Element => (
  <g transform={`translate(${dx} ${dy})`} fill="none" stroke={W} strokeWidth="7" strokeLinecap="round">
    <path d="M70 29 A20 20 0 0 1 70 56" />
    {n >= 2 && <path d="M80 17 A34 34 0 0 1 80 68" />}
    {n >= 3 && <path d="M90 6 A48 48 0 0 1 90 79" />}
  </g>
)
const Spk0 = ({ on }: { on: boolean }): JSX.Element => <svg className={'spk0' + (on ? ' show' : '')} viewBox="0 0 80 85" width="13.5" height="14.3"><Cone /></svg>
const Spk1 = ({ on }: { on: boolean }): JSX.Element => <svg className={'spk1' + (on ? ' show' : '')} viewBox="0 0 95 85" width="17.9" height="16"><Cone /><Waves n={1} /></svg>
const Spk2 = ({ on }: { on: boolean }): JSX.Element => <svg className={'spk2' + (on ? ' show' : '')} viewBox="0 0 113 85" width="21.3" height="16"><Cone /><Waves n={2} /></svg>
const Spk3 = ({ on }: { on: boolean }): JSX.Element => <svg className={'spk3' + (on ? ' show' : '')} viewBox="0 0 131 93" width="22.5" height="16"><Cone dy={4} /><Waves n={3} dy={4} /></svg>
/** speaker.slash.fill in red: the cone cut by a diagonal with a dark gap either side of the slash. */
const Mute = ({ on }: { on: boolean }): JSX.Element => (
  <svg className={'mute' + (on ? ' show' : '')} viewBox="0 0 84 98" width="13.7" height="16">
    <Cone dx={4} dy={7} fill={RED} />
    <line x1="9" y1="15" x2="75" y2="85" stroke="#000" strokeWidth="18" strokeLinecap="round" />
    <line x1="9" y1="15" x2="75" y2="85" stroke={RED} strokeWidth="7" strokeLinecap="round" />
  </svg>
)
/** airpods: two buds, head and stem. */
const Pods = ({ on }: { on: boolean }): JSX.Element => (
  <svg className={'pods' + (on ? ' show' : '')} viewBox="0 0 99 91" width="18.5" height="17" fill={W}>
    <ellipse cx="29" cy="24" rx="19" ry="15" /><rect x="29" y="30" width="12" height="52" rx="6" />
    <ellipse cx="70" cy="24" rx="19" ry="15" /><rect x="58" y="30" width="12" height="52" rx="6" />
  </svg>
)

function Device({ glyphs, want }: { glyphs: VolumeData['glyphs']; want: Glyph }): JSX.Element {
  const img = (k: Exclude<Glyph, 'sun'>, src: string | undefined, cls: string, Draw: (p: { on: boolean }) => JSX.Element): JSX.Element =>
    src ? <img key={k} className={cls + (want === k ? ' show' : '')} src={src} alt="" draggable={false} /> : <Draw key={k} on={want === k} />
  const g = glyphs ?? {}
  return (
    <div className="dev">
      {img('spk0', g.spk0, 'spk0', Spk0)}
      {img('spk1', g.spk1, 'spk1', Spk1)}
      {img('spk2', g.spk2, 'spk2', Spk2)}
      {img('spk3', g.spk3, 'spk3', Spk3)}
      {img('mute', g.spkslash, 'mute', Mute)}
      {img('pods', g.airpods, 'pods', Pods)}
      {/* the sun is live: SF sun.max.fill's core, rays drawn at the level's length by the meter (header J) */}
      <svg className={'sun' + (want === 'sun' ? ' show' : '')} viewBox="0 0 132 132"><circle cx="66" cy="66" r="26.5" fill={W} /><g className="rays" stroke={W} strokeWidth="11" strokeLinecap="round" /></svg>
    </div>
  )
}

export function VolumeScreen({ view, still, reduce }: ScreenProps<'volume'>): JSX.Element {
  const d = view.data
  const rootRef = useRef<HTMLDivElement>(null)
  const meterRef = useRef<Meter | null>(null)
  const prevRef = useRef<VolumeData | null>(null)
  // Every new view (a key press) reaches the meter here; the component never remounts for one.
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const prev = prevRef.current
    prevRef.current = d
    const m = meterRef.current ?? (meterRef.current = new Meter(root, d))
    if (still || reduce) { m.setData(d); m.drawFinal(); return }
    if (prev) m.change(prev, d)
    else m.open()
    // A new view object is a new press, level changed or not (see the header).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, still, reduce])
  useLayoutEffect(() => () => { meterRef.current?.dispose(); meterRef.current = null; prevRef.current = null }, [])
  return (
    <Island testId={`volume.${view.state}`} box={{ w: 425, h: 32, r: 16 }} still={still} reduce={reduce} contentIn={false}>
      <div ref={rootRef} className={'ny-volume' + (reduce ? ' reduce' : '')} data-notchy-kind={d.kind} data-notchy-level={d.level}>
        <div className="content"><Device glyphs={d.glyphs} want={glyphFor(d)} /></div>
        <div className="barsWrap">
          <div className="bars">
            {Array.from({ length: STEPS }, (_, i) => <i key={i} style={{ left: `${(i * SLOT_PITCH).toFixed(1)}px` }} />)}
          </div>
        </div>
      </div>
    </Island>
  )
}
