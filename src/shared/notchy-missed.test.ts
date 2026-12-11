import { describe, expect, it } from 'vitest'
import { heldMomentOf, missedCardFrom } from './notchy-missed'
import { fakeView } from './notchy-fake'

describe('what you missed, fed for real', () => {
  it('agents that need him are the lifted rows, their offered answers on the row; finished ones and held moments fold', () => {
    const card = missedCardFrom({
      minutes: 29.6,
      agents: { needYou: [{ sessionId: 's1', title: 'Pricing page', line: 'Ship the annual toggle?', options: ['Yes', 'Not yet', 'Later'] }, { sessionId: 's2', title: 'Login fix', line: 'Allow npm install?', options: [] }], done: [{ sessionId: 's3', title: 'Docs', line: 'Tests green' }] },
      held: [heldMomentOf(fakeView('airpods', 'pro')!, 1)!, heldMomentOf(fakeView('charging', 'full')!, 2)!],
    })
    expect(card?.length).toBe('30 min')
    expect(card?.needYou.map((r) => [r.title, r.answers])).toEqual([['Pricing page', ['Yes', 'Not yet']], ['Login fix', ['Open']]])
    expect(card?.rest.map((r) => r.title)).toEqual(['Docs', 'Charged', 'AirPods Pro connected'])
  })
  it('nothing waited: no card — the notch just goes home', () => {
    expect(missedCardFrom({ minutes: 25, agents: null, held: [] })).toBeNull()
  })
  it('a held moment is said in its own words; a running timer is not news', () => {
    expect(heldMomentOf(fakeView('meetings', 'card')!, 0)).toMatchObject({ title: 'Design review', detail: '9:45 · Google Meet' })
    expect(heldMomentOf(fakeView('timer', 'running')!, 0)).toBeNull()
    expect(heldMomentOf(fakeView('timer', 'done')!, 0)?.title).toBe('Timer done')
  })
})
