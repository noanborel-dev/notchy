// notch-hold.ts: one rule for every surface the open notch shows (2026-11-09, owner: "when you click on a session or
// whatever, it stays open until you click elsewhere" and "you still don't have the lock").
import { describe, expect, it } from 'vitest'
import { actionIsClick, holdVerdict, type CloseCause, type HoldSurface } from './notch-hold'

const ALL: CloseCause[] = ['pointer', 'outside', 'esc', 'taken', 'x', 'later', 'answered', 'gone']

function rule(surface: HoldSurface): void {
  it('clicked open: the pointer leaving never closes it', () => {
    expect(holdVerdict({ surface, openedBy: 'click', locked: false, cause: 'pointer' })).toBe('keep')
  })
  it('clicked open: a click elsewhere or Esc closes it', () => {
    expect(holdVerdict({ surface, openedBy: 'click', locked: false, cause: 'outside' })).toBe('close')
    expect(holdVerdict({ surface, openedBy: 'click', locked: false, cause: 'esc' })).toBe('close')
  })
  it('clicked open: everything else keeps its older rules', () => {
    for (const cause of ['taken', 'x', 'later', 'answered', 'gone'] as CloseCause[]) expect(holdVerdict({ surface, openedBy: 'click', locked: false, cause })).toBe('legacy')
  })
  it('came by itself: its older rules, the pointer included', () => {
    for (const cause of ALL) expect(holdVerdict({ surface, openedBy: 'self', locked: false, cause })).toBe('legacy')
  })
  it('locked: nothing closes it — not the pointer, a click elsewhere, Esc, a dictation, its own going', () => {
    for (const opened of ['click', 'self'] as const) for (const cause of ['pointer', 'outside', 'esc', 'taken', 'gone'] as CloseCause[]) {
      expect(holdVerdict({ surface, openedBy: opened, locked: true, cause })).toBe('keep')
    }
  })
  it('locked: its × or Later shows the list, so the notch stays open', () => {
    expect(holdVerdict({ surface, openedBy: 'click', locked: true, cause: 'x' })).toBe('list')
    expect(holdVerdict({ surface, openedBy: 'click', locked: true, cause: 'later' })).toBe('list')
  })
  it('locked: an answer never closes it', () => {
    expect(['keep', 'list']).toContain(holdVerdict({ surface, openedBy: 'click', locked: true, cause: 'answered' }))
  })
}

describe('the list', () => rule('list'))
describe('a session card, any state (needs you, working, done)', () => {
  rule('card')
  it('locked: an answered card keeps showing its session', () => {
    expect(holdVerdict({ surface: 'card', openedBy: 'click', locked: true, cause: 'answered' })).toBe('keep')
  })
})
describe('a drop-down (came by itself; clicked in, it is clicked open)', () => {
  rule('dropdown')
  it('locked: answered, it stays', () => expect(holdVerdict({ surface: 'dropdown', openedBy: 'self', locked: true, cause: 'answered' })).toBe('keep'))
})
describe('the Apps grid', () => rule('apps'))
describe('an app or Hey Notchy card', () => {
  rule('hey')
  it('words being written are never lost to a click elsewhere or Esc', () => {
    expect(holdVerdict({ surface: 'hey', openedBy: 'click', locked: false, cause: 'outside', holdsWords: true })).toBe('legacy')
    expect(holdVerdict({ surface: 'hey', openedBy: 'click', locked: false, cause: 'esc', holdsWords: true })).toBe('legacy')
    // …and still never to the pointer.
    expect(holdVerdict({ surface: 'hey', openedBy: 'click', locked: false, cause: 'pointer', holdsWords: true })).toBe('keep')
  })
})
describe('the New task card', () => {
  rule('newTask')
  it('locked: Send shows the list, never an empty card', () => expect(holdVerdict({ surface: 'newTask', openedBy: 'click', locked: true, cause: 'answered' })).toBe('list'))
})
describe('the route card', () => rule('route'))
describe('a question', () => rule('question'))

describe('which notch actions are his clicks', () => {
  it('a press on anything is a click', () => {
    for (const a of ['panel-open', 'card', 'option', 'apps-open', 'apps-pick', 'bar-open', 'back', 'run-step', 'notch-lock', 'hey-open']) expect(actionIsClick(a)).toBe(true)
  })
  it('the page reporting a leave, a read or typing is not', () => {
    for (const a of ['panel-close', 'card-read', 'reply-draft', 'new-task-draft', 'box-keys', 'dnd-down']) expect(actionIsClick(a)).toBe(false)
  })
})
