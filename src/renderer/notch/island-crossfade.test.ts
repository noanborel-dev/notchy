import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { clipTo, OUT_MS, IN_DELAY_MS, IN_MS, RISE_PX, HAND_SPRING_MS, STYLE_KEYS } from './island-crossfade'

// The owner on 6d20245d: "it just removes everything on agents and then goes down. Everything should kind of disappear as
// it goes up… Not just disappear and then move. It feels too robotic." The outgoing view leaves WITH the shape.
describe('Home ↔ Agents: one choreographed motion', () => {
  // Round 3 (owner's frames, 2026-11-14: blurred ghost rows, colours flashing, "you could do a better job"): out fast, in
  // once the shape is mostly there, no blur, the whole switch inside ~350 ms.
  it('out ≤ 120 ms, in after it, everything settled by ~350 ms, a 4 px hint of motion at most', () => {
    expect(OUT_MS).toBeLessThanOrEqual(120)
    expect(IN_DELAY_MS).toBeGreaterThanOrEqual(OUT_MS)
    expect(IN_DELAY_MS + IN_MS).toBeLessThanOrEqual(350)
    expect(HAND_SPRING_MS).toBeLessThanOrEqual(350)
    expect(RISE_PX).toBeLessThanOrEqual(4)
  })

  it('no blur on either side of the hand', () => {
    const src = readFileSync(join(__dirname, 'island-crossfade.ts'), 'utf8').replace(/\/\/.*$/gm, '')
    expect(src).not.toMatch(/blur\(/)
    const island = readFileSync(join(__dirname, 'notchy/Island.tsx'), 'utf8')
    expect(island).toMatch(/if \(list\) c\.animate\(\[\{ opacity: 0, transform: `translateX\(-50%\) translateY\(\$\{RISE_PX\}px\)` \}/)
  })

  it('the copy keeps the attributes the stylesheets colour by (the flashing accent labels)', () => {
    for (const k of ['data-ny-tint', 'data-glass-tone', 'data-notchy-screen']) expect(STYLE_KEYS).toContain(k)
  })

  it('clipTo keeps the copy inside the island on screen, its bottom corners rounded', () => {
    const at = { left: 100, top: 0, width: 520, height: 274 }
    expect(clipTo(at, { left: 100, top: 0, right: 620, bottom: 274, radius: 40 })).toBe('inset(0px 0px 0px 0px round 0 0 40px 40px)')
    // The new island is narrower and shorter mid-spring: the copy is cut to it.
    expect(clipTo(at, { left: 185, top: 0, right: 535, bottom: 180, radius: 36 })).toBe('inset(0px 85px 94px 85px round 0 0 36px 36px)')
    expect(clipTo(at, null)).toBe('none')
  })

})

// Round 4 (owner, live 2026-11-14: "there's still an overlay"): only the shape draws an outline during the hand.
