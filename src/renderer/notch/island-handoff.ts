// The island handed from one surface to the other (2026-11-13). Owner, after Notchy's Home → Agents: "when you click on
// agents, it opens up super weirdly, it glitches in, whereas everything should be super smooth." Before: Notchy's painter
// rested the notch (its island went home, one idle frame), then the agents list grew from the bare notch — two motions.
// Now whoever is leaving notes the island it was drawing (window coordinates); whoever opens next takes it and morphs
// from it on ONE spring. Both live in the same page (NotchIndicator mounts NotchyStage), so this is a page-level hand.
//
//   Home → Agents: main's painter calls hubOpenList({ fromIsland: true }) WITHOUT rest(); the list paint arrives with
//   `from: 'island'`; NotchIndicator reads Notchy's `[data-notchy-island]` box as the message lands (before React drops
//   it) — `note()` — and the body's open morph starts from it (morphFrames).
//   Agents → Home: the list's Home button notes the body's box before it sends tab-home; main hands the notch over without
//   resting it (hubHandToHome); Notchy's Island takes() the rect on mount and springs from it. The body folds with no
//   close spring and no ghost (it is under Notchy's island the whole time).
//
// The rect is good for HANDOFF_MS: a hand that never completes (Agents off, a dictation took the notch) leaves nothing
// that a later, unrelated open could grow from.
import { notchOutline, notchOutlineAt } from './notch-outline'

export interface IslandRect { left: number; top: number; width: number; height: number; /** Bottom corner radius. */ radius: number }

/** Long enough for the click → main → paint round trip (≈ 20–60 ms measured in e2e), short enough to never go stale. */
export const HANDOFF_MS = 700

/** Who drew the island that was noted: Notchy's (read as each message lands) or the agents body (the list's Home tab). */
export type HandoffFrom = 'notchy' | 'agents'

export function createIslandHandoff() {
  let last: { rect: IslandRect; at: number; by: HandoffFrom } | null = null
  const fresh = (now: number, by: HandoffFrom): IslandRect | null => (last && last.by === by && now - last.at <= HANDOFF_MS ? last.rect : null)
  return {
    note(rect: IslandRect, now: number, by: HandoffFrom): void { last = { rect, at: now, by } },
    /** The rect without taking it (the side that only needs to know a hand is under way). */
    peek(now: number, by: HandoffFrom): IslandRect | null { return fresh(now, by) },
    /** The rect, once — only one the other side noted (the agents list takes Notchy's, Notchy's Home the list's). */
    take(now: number, by: HandoffFrom): IslandRect | null { const r = fresh(now, by); if (r) last = null; return r },
  }
}

/** The page's one hand-off (NotchIndicator and, once it merges, notchy/Island.tsx). */
export const islandHandoff = createIslandHandoff()

/** The island a DOM element draws, as a rect (its bottom radius from data-notchy-glass / data-island-radius, else 36; minus data-island-ear each side). */
export function rectOf(el: Element | null | undefined): IslandRect | null {
  if (!el) return null
  const b = el.getBoundingClientRect()
  if (b.width <= 0 || b.height <= 0) return null
  const d = (el as HTMLElement).dataset ?? {}
  const radius = Number(d.notchyGlass ?? d.islandRadius) || 36
  // The agents body carries its ears inside its box (data-island-ear): the island itself is between them.
  const ear = Number(d.islandEar) || 0
  return { left: b.left + ear, top: b.top, width: b.width - 2 * ear, height: b.height, radius }
}

/**
 * The body's open morph from a handed island: two keyframes, height and clip-path, in the body's own coordinates. The
 * first is the handed island (no ears — Notchy's island has none; it sits `from.left - body.left` in), the last the
 * outline the body settles on. Same commands either side, so the browser interpolates the path. PURE.
 */
export function morphFrames(o: { from: IslandRect; body: { left: number; width: number; ear: number }; to: { height: number; radius: number }; /** The no-notch display's floating pill (shared/notch-pill.ts): both outlines round on top. */ pill?: boolean }): { height: string; clipPath: string }[] {
  const x = o.from.left - o.body.left
  return [
    { height: `${Math.round(o.from.height)}px`, clipPath: notchOutlineAt({ x, width: o.from.width, height: o.from.height, radius: o.from.radius, ear: 0, pill: o.pill }) },
    { height: `${Math.round(o.to.height)}px`, clipPath: notchOutline({ width: o.body.width, height: o.to.height, radius: o.to.radius, ear: o.body.ear, pill: o.pill }) },
  ]
}

/**
 * The horizontal span the body's clip-path shows (its x and width inside the body, ears left out), from the computed
 * style — mid-morph the browser reports the interpolated path. The native glass sits under THIS, not the body's box,
 * which is already the list's full width while the clip is still the handed island. Null for anything not a notch path.
 */
export function visibleOfClip(clip: string): { x: number; w: number } | null {
  if (!clip.startsWith('path(')) return null
  const n = (clip.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
  // M X 0 L X+W 0 A e e 0 0 0 …
  if (n.length < 5) return null
  const [x, , right, , e] = n
  // The pill's outline (shared/notch-pill.ts pillOutlineAt): M X+r 0 L X+W-r 0 A r r 0 0 1 — its top arcs sweep 1.
  if (n.length >= 9 && n[8] === 1) return { x: x - e, w: right - x + 2 * e }
  return { x: x + e, w: right - x - 2 * e }
}
