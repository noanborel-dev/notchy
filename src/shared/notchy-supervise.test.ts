import { describe, it, expect } from 'vitest'
import { afterDeath, splitLines, EMPTY_LINE_BUFFER, FRESH_SUPERVISION, MAX_LINE, GIVE_UP_DEATHS } from './notchy-supervise'

describe('afterDeath', () => {
  it('backs off 1, 2, 4 s and resets after a healthy run', () => {
    let s = FRESH_SUPERVISION
    const waits: (number | null)[] = []
    let t = 0
    for (let i = 0; i < 3; i++) { t += 10_000; const r = afterDeath(s, t - 5_000, t); s = r.next; waits.push(r.restartInMs) }
    expect(waits).toEqual([1_000, 2_000, 4_000])
    t += 60 * 60_000
    expect(afterDeath(s, t - 3 * 60_000, t).restartInMs).toBe(1_000)
  })
  it('gives up after five deaths in ten minutes', () => {
    let s = FRESH_SUPERVISION
    let last: number | null = 0
    for (let i = 0; i < GIVE_UP_DEATHS; i++) { const r = afterDeath(s, i * 1000, i * 1000 + 500); s = r.next; last = r.restartInMs }
    expect(last).toBeNull()
  })
  it('never waits more than a minute', () => {
    expect(afterDeath({ deaths: [], streak: 30 }, 0, 1).restartInMs).toBe(60_000)
  })
})

describe('splitLines', () => {
  it('carries a half line to the next chunk', () => {
    const a = splitLines(EMPTY_LINE_BUFFER, '{"type":"hello"}\n{"type":"bat')
    expect(a.lines).toEqual(['{"type":"hello"}'])
    const b = splitLines(a.buffer, 'tery"}\n\n')
    expect(b.lines).toEqual(['{"type":"battery"}'])
    expect(b.buffer.rest).toBe('')
  })
  it('drops a runaway line whole and keeps the next', () => {
    const big = 'x'.repeat(MAX_LINE + 1)
    const a = splitLines(EMPTY_LINE_BUFFER, big)
    expect(a.buffer.skipping).toBe(true)
    const b = splitLines(a.buffer, 'more of it\n{"type":"hello"}\n')
    expect(b.lines).toEqual(['{"type":"hello"}'])
    expect(b.dropped).toBe(1)
  })
})
