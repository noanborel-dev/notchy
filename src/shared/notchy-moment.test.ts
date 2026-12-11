import { describe, it, expect } from 'vitest'
import { momentOfScreen, notchyMayShow, type MomentContext } from './notchy-moment'

const REST: MomentContext = { currentState: 'idle', shownState: 'idle', dnd: false, popUps: true, panelOpen: false }

describe('notchyMayShow', () => {
  it('nothing over a dictation: recording, polishing, pasting or its clipboard drawer', () => {
    for (const currentState of ['recording', 'stopping', 'processing', 'clipboard']) {
      for (const m of ['airpods', 'charging', 'hud', 'meeting', 'music', 'focus'] as const) {
        expect(notchyMayShow(m, { ...REST, currentState })).toBe(false)
      }
    }
  })
  it('pop-ups wait for a notch at rest', () => {
    expect(notchyMayShow('airpods', REST)).toBe(true)
    expect(notchyMayShow('airpods', { ...REST, shownState: 'notchy:charging' })).toBe(true)
    expect(notchyMayShow('airpods', { ...REST, currentState: 'done', shownState: 'done' })).toBe(false)
    expect(notchyMayShow('meeting', { ...REST, shownState: 'agent:card' })).toBe(false)
    expect(notchyMayShow('charging', { ...REST, panelOpen: true })).toBe(false)
  })
  it('Do Not Disturb holds pop-ups, not its own focus moments, not the HUD', () => {
    const dnd = { ...REST, dnd: true }
    expect(notchyMayShow('airpods', dnd)).toBe(false)
    expect(notchyMayShow('meeting', dnd)).toBe(false)
    expect(notchyMayShow('focus', dnd)).toBe(true)
    expect(notchyMayShow('hud', dnd)).toBe(true)
  })
  it('Pop-ups off leaves only the HUD and focus', () => {
    const off = { ...REST, popUps: false }
    expect(notchyMayShow('charging', off)).toBe(false)
    expect(notchyMayShow('hud', off)).toBe(true)
  })
})

describe('momentOfScreen', () => {
  it('names each screen the Mac raises; the volume HUD answers a key, focus and meeting mode are their own DND', () => {
    expect(momentOfScreen('volume')).toBe('hud')
    expect(momentOfScreen('meetings')).toBe('meeting')
    expect(momentOfScreen('meetingmode')).toBe('focus')
    expect(momentOfScreen('airpods')).toBe('airpods')
  })
  it('anything unknown waits for a notch at rest, like a pop-up', () => {
    expect(momentOfScreen('airdrop')).toBe('charging')
  })
})
