import { describe, it, expect } from 'vitest'
import { notchOutline, notchOutlineAt } from './notch-outline'
import { createIslandHandoff, HANDOFF_MS, morphFrames, visibleOfClip } from './island-handoff'

// Owner, 2026-11-13, after Notchy's Home → Agents: "when you click on agents, it opens up super weirdly, it glitches in,
// whereas everything should be super smooth." Notchy's island went home (rest) and the agents list grew from the bare
// notch: two motions with an idle frame between. Now the list starts from the island that was on screen.
const cmds = (d: string) => d.replace(/[^A-Za-z]/g, '')
const nums = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)

describe('the island hand-off between Notchy and the agents list', () => {
  it('notchOutlineAt draws the same path as notchOutline at x = 0', () => {
    const o = { width: 400, height: 260, radius: 30, ear: 13 }
    expect(notchOutlineAt({ ...o, x: 0 })).toBe(notchOutline(o))
  })

  it('an offset shape has the same commands, so clip-path interpolates it instead of snapping', () => {
    const from = notchOutlineAt({ x: 25, width: 350, height: 180, radius: 40, ear: 0 })
    const to = notchOutline({ width: 400, height: 300, radius: 30, ear: 13 })
    expect(cmds(from)).toBe(cmds(to))
    expect(nums(from).length).toBe(nums(to).length)
    // Every x moved by the offset: the left edge starts at 25, the right at 375.
    expect(from.startsWith("path('M 25 0 L 375 0")).toBe(true)
  })

  it('takes a rect once, only while it is fresh, and only from the other side', () => {
    const h = createIslandHandoff()
    const r = { left: 10, top: 0, width: 350, height: 180, radius: 40 }
    h.note(r, 1000, 'notchy')
    expect(h.take(1000 + HANDOFF_MS + 1, 'notchy')).toBeNull()
    h.note(r, 2000, 'notchy')
    expect(h.take(2050, 'agents')).toBeNull() // Notchy's own island is never what Notchy's next island grows from
    expect(h.take(2100, 'notchy')).toEqual(r)
    expect(h.take(2101, 'notchy')).toBeNull() // taken: a later open grows from rest again
  })

  it('peek leaves it for the other side to take', () => {
    const h = createIslandHandoff()
    const r = { left: 0, top: 0, width: 350, height: 254, radius: 40 }
    h.note(r, 0, 'agents')
    expect(h.peek(50, 'agents')).toEqual(r)
    expect(h.take(60, 'agents')).toEqual(r)
  })

  it('morphFrames: the island from the handed rect to the list, in the body\'s own coordinates — one spring, no stop at rest', () => {
    const body = { left: 100, width: 426, ear: 13 }
    const f = morphFrames({ from: { left: 138, top: 0, width: 350, height: 180, radius: 40 }, body, to: { height: 300, radius: 30 } })
    expect(f[0].height).toBe('180px')
    expect(f[1].height).toBe('300px')
    // The first frame is the handed island (38 px in from the body's box, no ears); the last is the list's outline.
    expect(f[0].clipPath.startsWith("path('M 38 0 L 388 0")).toBe(true)
    expect(f[1].clipPath).toBe(notchOutline({ width: 426, height: 300, radius: 30, ear: 13 }))
    expect(cmds(f[0].clipPath)).toBe(cmds(f[1].clipPath))
  })

  it('visibleOfClip: the part of the body the clip shows, mid-morph — what the native glass must sit under', () => {
    // Computed style reports the interpolated path; the glass follows it, never the body's final box.
    expect(visibleOfClip(notchOutlineAt({ x: 38, width: 350, height: 180, radius: 40, ear: 0 }))).toEqual({ x: 38, w: 350 })
    expect(visibleOfClip(notchOutline({ width: 426, height: 300, radius: 30, ear: 13 }))).toEqual({ x: 13, w: 400 })
    expect(visibleOfClip('none')).toBeNull()
  })

  // 2026-11-14 (owner: a display with no notch gets the floating pill, shared/notch-pill.ts): its outline starts r in
  // from the left (round top corners), so the span is read back from its first arc — the glass sits under the pill.
  it('visibleOfClip and morphFrames on the pill: every corner round, the span still the island\'s', () => {
    expect(visibleOfClip(notchOutlineAt({ x: 40, width: 360, height: 400, radius: 30, ear: 0, pill: true }))).toEqual({ x: 40, w: 360 })
    const f = morphFrames({ from: { left: 138, top: 36, width: 350, height: 180, radius: 40 }, body: { left: 100, width: 400, ear: 0 }, to: { height: 300, radius: 30 }, pill: true })
    expect(f[1].clipPath).toBe(notchOutline({ width: 400, height: 300, radius: 30, ear: 0, pill: true }))
    expect(cmds(f[0].clipPath)).toBe(cmds(f[1].clipPath))
    expect(visibleOfClip(f[0].clipPath)).toEqual({ x: 38, w: 350 })
  })
})
