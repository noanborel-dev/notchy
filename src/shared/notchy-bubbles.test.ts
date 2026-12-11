import { describe, expect, it } from 'vitest'
import { BUBBLE_GAP, BUBBLE_SIZE, bubbleCardState, bubblePlaces, liveKey, leftNow, notchyBubbles, notchyLiveOf, ringFraction, type NotchyLive } from './notchy-bubbles'
import { DEFAULT_NOTCHY_SETTINGS, NOTCHY_STATES, readNotchySettings, type MusicData } from './notchy-view'
import { focusStarted } from './notchy-timer'
import { PILL_HEIGHT } from './notch-pill'

// Every example is invented (CLAUDE.md).
const SONG: MusicData = { title: 'Blue Hour', artist: 'Nova Coast', elapsed: 72, duration: 228, playing: true, source: 'apple' }
const NOW = 1_800_000_000_000
const live = (o: Partial<NotchyLive> = {}): NotchyLive => ({ enabled: true, reduce: false, focus: null, timer: null, music: null, ...o })
const FOCUS = { total: 1500, left: 1500, endsAt: NOW + 1_200_000, brk: false }
const TIMER = { total: 600, left: 600, endsAt: NOW + 300_000 }
const MUSIC = { title: 'Blue Hour', artist: 'Nova Coast' }

describe('notchyBubbles: the owner\'s examples (2026-11-14)', () => {
  it('focus mini up while music plays → the music bubble on the right', () => {
    expect(notchyBubbles({ live: live({ focus: FOCUS, music: MUSIC }), showing: 'focus', state: 'idle' })).toEqual({ left: null, right: 'music' })
  })
  it('music compact up while a timer runs → the timer bubble on the left', () => {
    expect(notchyBubbles({ live: live({ timer: TIMER, music: MUSIC }), showing: 'music', state: 'idle' })).toEqual({ left: 'timer', right: null })
  })
  it('an agents card or the list open while either runs → bubbles beside it', () => {
    expect(notchyBubbles({ live: live({ focus: FOCUS, music: MUSIC }), showing: null, state: 'agent' })).toEqual({ left: 'focus', right: 'music' })
    expect(notchyBubbles({ live: live({ timer: TIMER }), showing: null, state: 'idle' })).toEqual({ left: 'timer', right: null })
  })
  it('the main view IS that thing → no bubble for it', () => {
    expect(notchyBubbles({ live: live({ music: MUSIC }), showing: 'music', state: 'idle' })).toEqual({ left: null, right: null })
    expect(notchyBubbles({ live: live({ timer: TIMER }), showing: 'timer', state: 'idle' })).toEqual({ left: null, right: null })
    expect(notchyBubbles({ live: live({ focus: FOCUS }), showing: 'focus', state: 'idle' })).toEqual({ left: null, right: null })
  })
  it('two at most, one per side: focus wins the left unless the focus is the main view', () => {
    expect(notchyBubbles({ live: live({ focus: FOCUS, timer: TIMER, music: MUSIC }), showing: null, state: 'idle' })).toEqual({ left: 'focus', right: 'music' })
    expect(notchyBubbles({ live: live({ focus: FOCUS, timer: TIMER }), showing: 'focus', state: 'idle' })).toEqual({ left: 'timer', right: null })
    expect(notchyBubbles({ live: live({ focus: FOCUS, timer: TIMER }), showing: 'timer', state: 'idle' })).toEqual({ left: 'focus', right: null })
  })
  it('never during a dictation, from the press to its result', () => {
    for (const state of ['recording', 'handsfree', 'stopping', 'processing', 'landing', 'pasting', 'done', 'clipboard', 'error']) {
      expect(notchyBubbles({ live: live({ focus: FOCUS, music: MUSIC }), showing: null, state })).toEqual({ left: null, right: null })
    }
  })
  it('never when Notchy is off, never with nothing live', () => {
    expect(notchyBubbles({ live: live({ enabled: false, focus: FOCUS, music: MUSIC }), showing: null, state: 'idle' })).toEqual({ left: null, right: null })
    expect(notchyBubbles({ live: null, showing: null, state: 'idle' })).toEqual({ left: null, right: null })
    expect(notchyBubbles({ live: live(), showing: null, state: 'idle' })).toEqual({ left: null, right: null })
  })
  it('nothing beside Home, which already shows every live thing as a tile', () => {
    expect(notchyBubbles({ live: live({ focus: FOCUS, music: MUSIC }), showing: 'home', state: 'idle' })).toEqual({ left: null, right: null })
  })
  it('beside any other Notchy card (a meeting, AirPods)', () => {
    expect(notchyBubbles({ live: live({ timer: TIMER, music: MUSIC }), showing: 'meetings', state: 'idle' })).toEqual({ left: 'timer', right: 'music' })
  })
})

describe('notchyLiveOf: what main sends', () => {
  const on = readNotchySettings({ enabled: true })
  it('Notchy on by default again in 0.1.74 (owner, 2026-11-15); the user\'s own off is off', () => {
    expect(notchyLiveOf({ settings: DEFAULT_NOTCHY_SETTINGS, focus: null, timer: null, music: SONG }).enabled).toBe(true)
    expect(notchyLiveOf({ settings: readNotchySettings({ enabled: false, enabledBy: 'user' }), focus: null, timer: null, music: SONG }).enabled).toBe(false)
  })
  it('a running timer only; a paused or finished one is not live', () => {
    expect(notchyLiveOf({ settings: on, focus: null, timer: { label: 'Tea', total: 600, endsAt: NOW + 1000, left: 600 }, music: null }).timer).toEqual({ total: 600, left: 600, endsAt: NOW + 1000 })
    expect(notchyLiveOf({ settings: on, focus: null, timer: { label: 'Tea', total: 600, endsAt: null, left: 300 }, music: null }).timer).toBeNull()
    expect(notchyLiveOf({ settings: on, focus: null, timer: { label: 'Tea', total: 600, endsAt: null, left: 0 }, music: null }).timer).toBeNull()
  })
  it('a focus, paused or not, with its Pomodoro break', () => {
    const f = focusStarted(25, 'pomodoro', NOW)!
    expect(notchyLiveOf({ settings: on, focus: f, timer: null, music: null }).focus).toEqual({ total: 1500, left: 1500, endsAt: NOW + 1_500_000, brk: false })
    expect(notchyLiveOf({ settings: on, focus: { ...f, phase: 'break' }, timer: null, music: null }).focus?.brk).toBe(true)
  })
  it('the song only while it plays, with its art when the Mac gave one', () => {
    expect(notchyLiveOf({ settings: on, focus: null, timer: null, music: { ...SONG, playing: false } }).music).toBeNull()
    expect(notchyLiveOf({ settings: on, focus: null, timer: null, music: { ...SONG, art: 'data:image/png;base64,AA' } }).music).toEqual({ title: 'Blue Hour', artist: 'Nova Coast', art: 'data:image/png;base64,AA' })
  })
  it('a feature switched off has no bubble', () => {
    const off = readNotchySettings({ enabled: true, features: { music: false } })
    expect(notchyLiveOf({ settings: off, focus: null, timer: null, music: SONG }).music).toBeNull()
  })
  it('the key changes with what is drawn, not with the clock', () => {
    const a = live({ timer: TIMER })
    expect(liveKey(a)).toBe(liveKey({ ...a }))
    expect(liveKey(a)).not.toBe(liveKey(live({ timer: { ...TIMER, endsAt: null, left: 200 } })))
    expect(liveKey(live({ music: { ...MUSIC, art: 'x' } }))).not.toBe(liveKey(live({ music: MUSIC })))
  })
})

describe('the ring and the places', () => {
  it('drains with the time left', () => {
    expect(leftNow(TIMER, NOW)).toBe(300)
    expect(ringFraction(TIMER, NOW)).toBeCloseTo(0.5)
    expect(ringFraction({ ...TIMER, endsAt: null, left: 150 }, NOW + 999_999)).toBeCloseTo(0.25)
    expect(ringFraction(TIMER, NOW + 999_999)).toBe(0)
  })
  it('34 pt circles, 8 pt from the island\'s sides, on the pill\'s row', () => {
    const p = bubblePlaces({ anchor: { left: 600, right: 900 }, pillTop: 36, bandHeight: PILL_HEIGHT })
    expect(p).toEqual({ top: 36 + PILL_HEIGHT / 2 - BUBBLE_SIZE / 2, left: 600 - BUBBLE_GAP - BUBBLE_SIZE, right: 900 + BUBBLE_GAP, size: BUBBLE_SIZE })
    // Grows with the pill's height (owner, 2026-11-14).
    expect(bubblePlaces({ anchor: { left: 600, right: 900 }, pillTop: 36, bandHeight: 50 }).size).toBe(46)
  })
  it('on a notched Mac, on the notch\'s row, never above the screen\'s top', () => {
    expect(bubblePlaces({ anchor: { left: 600, right: 900 }, pillTop: null, bandHeight: 33 })).toMatchObject({ top: 2, size: 29 })
  })
  it('each bubble opens a real state of its card', () => {
    for (const [k, o] of [['focus', {}], ['focus', { brk: true }], ['timer', {}], ['music', {}], ['music', { spotify: true }]] as const) {
      const c = bubbleCardState(k, o)
      expect((NOTCHY_STATES[c.screen] as readonly string[]).includes(c.state)).toBe(true)
    }
  })
})
