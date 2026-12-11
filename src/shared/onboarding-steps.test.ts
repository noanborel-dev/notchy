import { describe, expect, it } from 'vitest'
import { ONBOARDING_STEPS, stepsFor, nextStep, avatarScenes } from './onboarding-steps'

describe('onboarding steps', () => {
  it('the show, then Accessibility', () => {
    expect(ONBOARDING_STEPS).toEqual(['show', 'accessibility'])
  })
  it('Accessibility already given: only the show', () => {
    expect(stepsFor({ axGranted: true })).toEqual(['show'])
  })
  it('next walks the list and stops at the end', () => {
    const steps = stepsFor({ axGranted: false })
    expect(nextStep(steps, 'show')).toBe('accessibility')
    expect(nextStep(steps, 'accessibility')).toBeNull()
  })
})

describe('the avatar show (Review Focus 2)', () => {
  it('with Spotify running it presses play, dances and pauses', () => {
    expect(avatarScenes({ spotify: true })).toEqual(['drip', 'land', 'press-play', 'dance', 'pause', 'point-airdrop', 'point-battery', 'point-more'])
  })
  it('without Spotify the play scene is skipped and the show still finishes', () => {
    const s = avatarScenes({ spotify: false })
    expect(s).not.toContain('press-play')
    expect(s).not.toContain('dance')
    expect(s).not.toContain('pause')
    expect(s[s.length - 1]).toBe('point-more')
  })
})

import { spotifyScript } from './onboarding-steps'
describe('the avatar presses play only on a running Spotify', () => {
  it('Spotify running → play and pause scripts address it', () => {
    expect(spotifyScript('play', ['Spotify', 'Music'])).toBe('tell application "Spotify" to play')
    expect(spotifyScript('pause', ['Spotify'])).toBe('tell application "Spotify" to pause')
  })
  it('Spotify not running → nothing to run (it is never launched, Music is not used instead)', () => {
    expect(spotifyScript('play', ['Music'])).toBeNull()
    expect(spotifyScript('play', [])).toBeNull()
  })
})

import { playPlan, ACCESSIBILITY_PANE } from './onboarding-steps'
describe('the show leaves Spotify as it found it', () => {
  it('plays only when Spotify is running and not already playing, and only then pauses', () => {
    expect(playPlan(['Spotify'], 'paused')).toEqual({ play: true })
    expect(playPlan(['Spotify'], 'playing')).toEqual({ play: false })
    expect(playPlan([], 'paused')).toEqual({ play: false })
  })
})
describe('Accessibility opens its own Privacy pane', () => {
  it('a fixed System Settings link', () => {
    expect(ACCESSIBILITY_PANE).toBe('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility')
  })
})
