// Home ↔ Agents as ONE motion (2026-11-13, second round). The owner, on 6d20245d in the try build: "There's a long pause
// every time you click on Home or Agents: it glitches and then it just pops up… rather than everything moving together, it
// just removes everything on agents and then goes down. Everything should kind of disappear as it goes up… Not just
// disappear and then move. It feels too robotic."
//
// What he saw: on the click the old view's content was unmounted with the old view (React drops it in the commit the
// answer from main causes), the shape then sprang empty, and the new content arrived 180–420 ms later — clear, move, fill.
// Now the old content leaves AS the shape moves: on the click itself (no wait for main) its DOM is cloned into a fixed
// overlay where it was, the original hidden, and the copy fades and rises out over the first ~55 % of the island's spring,
// clipped every frame to the island that is actually on screen (the old one until main answers, then the new one as it
// springs). The new content fades in from 90 ms, overlapping it — never after it. The choreograph skill's "duplicate
// view" crossfade for a container that changes in both dimensions.
//
// Timeline (both directions), round 3 (2026-11-14; the owner's four frames off a screen recording on the external display's
// pill: "It's still a bit off… you could do a better job" — rows smeared by blur, accent colours flashing in the copy, the
// shelf's strip over Home's tiles): shape ONE spring, settled by ~320 ms (HAND_SPRING) · outgoing 0 → 120 ms, opacity
// 1 → 0, 4 px up, no blur · incoming from 140 ms (the shape is ~80 % there), 180 ms, 4 px rise, no blur. They no longer
// overlap: two half-faded layers under a 3–4 px blur is exactly what read as "heavily blurred ghosts". Reduced motion:
// a 120 ms fade, nothing moves.
//
// Round 2's numbers, kept for the record: outgoing 260 ms, 14 px up, 3 px blur; incoming from 90 ms, 300 ms, 8 px rise.

import { visibleOfClip } from './island-handoff'
import { outFrom, inTiming, NOTCH_EASE_OUT, NOTCH_FADE_OUT, NOTCH_MOTION } from '../../shared/notch-motion'

/** The outgoing copy's exit: short, so it is gone before the shape has travelled a third of the way. */
export const OUT_MS = 120
/** The incoming content waits for the shape to be mostly settled (HAND_SPRING is ~80 % of the way at 140 ms). */
export const IN_DELAY_MS = 140
export const IN_MS = 180
/** How far the content moves: a hint of direction, never a slide (owner's frames: the 14 px rise read as smear). */
export const RISE_PX = 4
/**
 * The island's one spring for the hand: no overshoot (an overshoot in height is what let the frost's lagging native view
 * show as a lighter frame below the panel), ~95 % settled at 300 ms. Used by the agents body and Notchy's island alike.
 */
export const HAND_SPRING_MS = 340
export const HAND_EASE = 'cubic-bezier(.2,.9,.25,1)'
const OUT_EASE = 'cubic-bezier(.3, 0, .6, 1)'

export interface Box { left: number; top: number; right: number; bottom: number; radius: number }

/** clip-path for an overlay at `at` that shows only what lies inside `island` (its bottom corners rounded). PURE. */
export function clipTo(at: { left: number; top: number; width: number; height: number }, island: Box | null): string {
  if (!island) return 'none'
  const t = Math.max(0, island.top - at.top)
  const l = Math.max(0, island.left - at.left)
  const r = Math.max(0, at.left + at.width - island.right)
  const b = Math.max(0, at.top + at.height - island.bottom)
  const n = (v: number) => Math.round(v * 10) / 10
  return `inset(${n(t)}px ${n(r)}px ${n(b)}px ${n(l)}px round 0 0 ${n(island.radius)}px ${n(island.radius)}px)`
}

/** The island on screen now: a visible Notchy island, else the agents body's clipped shape. */
function liveIsland(): Box | null {
  for (const e of Array.from(document.querySelectorAll<HTMLElement>('[data-notchy-island]'))) {
    if (getComputedStyle(e).visibility === 'hidden') continue
    const r = e.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, radius: parseFloat(getComputedStyle(e).borderBottomLeftRadius) || 36 }
  }
  const body = document.querySelector<HTMLElement>('[data-notch-body]')
  if (!body) return null
  const r = body.getBoundingClientRect()
  const span = visibleOfClip(getComputedStyle(body).clipPath)
  const left = span ? r.left + span.x : r.left
  const width = span ? span.w : r.width
  return { left, top: r.top, right: left + width, bottom: r.bottom, radius: Number(body.dataset.islandRadius) || 30 }
}

/**
 * The data- names stylesheets key on (light-tint.css, glass-frost.css, glass.css: `[data-ny-tint=light] .ny-home` and the
 * like). Round 2 stripped every data- name, so the copy lost them and painted in the default colours — the owner's
 * "accent red/blue labels appear, then disappear" was the copy, not the views. These stay; nothing reads the page by them.
 */
export const STYLE_KEYS: readonly string[] = ['data-ny-tint', 'data-glass-tone', 'data-notchy-screen', 'data-ny-frost', 'data-ny-pill', 'data-phase', 'data-done', 'data-held', 'data-brand', 'data-glass-ready']

/** The old view's decorative glass (rims, wash, frost): never copied — only the shape draws an outline. */
export const DECOR = '.ny-frost, .yg-glass, [data-glass-layers]'

/** No identifying data- names in the copy: nothing that reads the page (main's hit tests, e2e, the hand-off) may find it. */
function strip(el: Element): void {
  for (const a of Array.from(el.attributes)) if ((a.name.startsWith('data-') && !STYLE_KEYS.includes(a.name)) || a.name === 'id') el.removeAttribute(a.name)
  for (const c of Array.from(el.children)) strip(c)
}

/** The styling context the original sat in (its ancestors' style keys and inherited text), for the copy's wrapper. */
function context(src: HTMLElement, wrap: HTMLElement): void {
  for (let a = src.parentElement; a && a !== document.body; a = a.parentElement) {
    for (const k of STYLE_KEYS) { const v = a.getAttribute(k); if (v !== null && !wrap.hasAttribute(k)) wrap.setAttribute(k, v) }
  }
  const cs = src.parentElement ? getComputedStyle(src.parentElement) : null
  if (cs) for (const k of ['color', 'font-family', 'font-size', 'line-height', 'letter-spacing', 'text-shadow', 'font-weight'] as const) wrap.style.setProperty(k, cs.getPropertyValue(k))
}

let live: { stop: () => void } | null = null

/**
 * The outgoing content leaves with the shape. `content`: the view's content (not the island's background). `clip`: keep
 * the copy inside the island as it springs (false for a pill hanging under it). Restores the original if no new view
 * replaced it (Agents off, a dictation took the notch).
 */
export function crossfadeOut(parts: { el: HTMLElement | null; clip: boolean }[], o: { reduce: boolean }): void {
  live?.stop()
  const made: { wrap: HTMLElement; at: DOMRect; clip: boolean; src: HTMLElement }[] = []
  for (const p of parts) {
    const src = p.el
    if (!src || !src.isConnected) continue
    const at = src.getBoundingClientRect()
    if (at.width <= 0 || at.height <= 0) continue
    const copy = src.cloneNode(true) as HTMLElement
    // Round 4 (owner, live, 2026-11-14: "you can still see there's an overlay" — a second, larger panel outline over the
    // tiles): the copy is the CONTENT only. Its own glass layers (Notchy's .ny-frost rim and wash, the agents' GlassLayers)
    // drew the old panel's outline at the old size while the new shape already drew its own. The shape is the one outline.
    for (const g of Array.from(copy.querySelectorAll(DECOR))) g.remove()
    strip(copy)
    copy.style.position = 'absolute'; copy.style.left = '0'; copy.style.top = '0'; copy.style.margin = '0'
    copy.style.width = `${at.width}px`; copy.style.height = `${at.height}px`; copy.style.transform = 'none'; copy.style.animation = 'none'
    for (const k of Array.from(copy.querySelectorAll<HTMLElement>('*'))) k.style.animation = 'none'
    const wrap = document.createElement('div')
    wrap.setAttribute('aria-hidden', 'true')
    wrap.style.cssText = `position:fixed;left:${at.left}px;top:${at.top}px;width:${at.width}px;height:${at.height}px;pointer-events:none;z-index:2147483000;contain:layout paint`
    context(src, wrap)
    wrap.appendChild(copy)
    if (p.clip) wrap.style.clipPath = clipTo({ left: at.left, top: at.top, width: at.width, height: at.height }, liveIsland())
    document.body.appendChild(wrap)
    src.style.visibility = 'hidden'
    made.push({ wrap, at, clip: p.clip, src })
    const frames = o.reduce
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: `translateY(-${RISE_PX}px)` }]
    copy.animate(frames, { duration: o.reduce ? 120 : OUT_MS, easing: OUT_EASE, fill: 'forwards' })
  }
  if (!made.length) return
  let raf = 0
  const t0 = performance.now()
  const end = (): void => {
    cancelAnimationFrame(raf)
    for (const m of made) {
      m.wrap.remove()
      // Still on screen after the hand: nothing replaced it — show it again.
      if (m.src.isConnected) m.src.style.visibility = ''
    }
    live = null
  }
  const tick = (now: number): void => {
    const island = liveIsland()
    for (const m of made) if (m.clip) m.wrap.style.clipPath = clipTo({ left: m.at.left, top: m.at.top, width: m.at.width, height: m.at.height }, island)
    if (now - t0 < (o.reduce ? 140 : OUT_MS + 40)) raf = requestAnimationFrame(tick)
    else end()
  }
  raf = requestAnimationFrame(tick)
  live = { stop: end }
}

// ── The slot crossfade (2026-11-28, shared/notch-motion.ts) ───────────────────────────────────────────────────────────
// A card → the next card, a card → the list, the list → a card. Unlike the hand above, the old view is gone by the time
// anyone hears of the change (React drops it in the commit), so the copy is PREPARED during the render that replaces it
// — the old DOM is still on screen then — and PLAYED in the layout effect after the commit, before the first paint of
// the new view. Same copy rules as the hand: content only (no glass layers), no identifying data- names, inert.


export interface SwapCopy { wrap: HTMLElement; copy: HTMLElement; at: DOMRect; from: number }

/** Copies what `src` shows now, at the opacity it has now (a view still fading in is copied part-faded). Not attached. */
export function prepareSwapOut(src: HTMLElement): SwapCopy | null {
  const at = src.getBoundingClientRect()
  if (at.width <= 0 || at.height <= 0) return null
  const from = Number(getComputedStyle(src).opacity)
  const copy = src.cloneNode(true) as HTMLElement
  for (const g of Array.from(copy.querySelectorAll(DECOR))) g.remove()
  strip(copy)
  copy.style.position = 'absolute'; copy.style.left = '0'; copy.style.top = '0'; copy.style.margin = '0'
  copy.style.width = `${at.width}px`; copy.style.height = `${at.height}px`; copy.style.transform = 'none'; copy.style.animation = 'none'
  // Its children are drawn as they were at rest: a running entrance would restart from 0 in the copy and blink.
  for (const k of Array.from(copy.querySelectorAll<HTMLElement>('*'))) k.style.animation = 'none'
  const wrap = document.createElement('div')
  wrap.setAttribute('aria-hidden', 'true')
  wrap.setAttribute('data-slot-out', '')
  wrap.style.cssText = `position:fixed;left:${at.left}px;top:${at.top}px;width:${at.width}px;height:${at.height}px;pointer-events:none;z-index:2147483000;contain:layout paint`
  context(src, wrap)
  wrap.appendChild(copy)
  return { wrap, copy, at, from: Number.isFinite(from) ? from : 1 }
}

/** The copy fades out where the old view was, kept inside the shape every frame as the shape moves to the new size. */
export function playSwapOut(s: SwapCopy, o: { reduce: boolean }): void {
  const box = { left: s.at.left, top: s.at.top, width: s.at.width, height: s.at.height }
  s.wrap.style.clipPath = clipTo(box, liveIsland())
  document.body.appendChild(s.wrap)
  const t = outFrom(s.from, o.reduce)
  const frames = o.reduce
    ? [{ opacity: t.from }, { opacity: 0 }]
    : [{ opacity: t.from, transform: 'none' }, { opacity: 0, transform: `translateY(-${NOTCH_MOTION.risePx}px)` }]
  const anim = s.copy.animate(frames, { duration: t.ms, easing: NOTCH_FADE_OUT, fill: 'forwards' })
  let raf = 0
  const tick = (): void => { s.wrap.style.clipPath = clipTo(box, liveIsland()); raf = requestAnimationFrame(tick) }
  raf = requestAnimationFrame(tick)
  const end = (): void => { cancelAnimationFrame(raf); s.wrap.remove() }
  anim.finished.then(end, end)
  // A hidden page can stop the frames: the copy never stays behind.
  window.setTimeout(end, t.ms + 400)
}

/** The new view fades in (a 4 px settle) while the copy is still half there — the panel is never empty. */
export function playSwapIn(el: HTMLElement, o: { reduce: boolean }): void {
  const t = inTiming(o.reduce)
  const frames = t.rise
    ? [{ opacity: 0, transform: `translateY(${t.rise}px)` }, { opacity: 1, transform: 'none' }]
    : [{ opacity: 0 }, { opacity: 1 }]
  el.animate(frames, { duration: t.ms, delay: t.delay, easing: NOTCH_EASE_OUT, fill: 'backwards' })
}
