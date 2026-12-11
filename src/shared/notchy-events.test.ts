import { describe, it, expect } from 'vitest'
import {
  parseHelperLine, readEvent, readCommand, encodeCommand, reduceNotchy, describeForLog, sampleNotchyEvents,
  EMPTY_NOTCHY_STATE, NOTCHY_PROTOCOL, type NotchyEvent,
} from './notchy-events'

// Real lines native/notchy-kit printed on the owner's Mac, 2026-11-12 (Studio Display, MacBook Pro on its charger,
// AirPods Max connected). Only the AirPods name is invented (CLAUDE.md, "Every example that ships is invented").
const REAL = {
  volume: '{"device":"Studio Display Speakers","level":0.2539525032043457,"muted":false,"settable":true,"transport":"usb","type":"volume"}',
  brightness: '{"available":true,"level":0.55700000000000005,"type":"brightness"}',
  access: '{"access":"not-asked","type":"calendarAccess"}',
  calendar: '{"events":[],"type":"calendar"}',
  hello: '{"protocol":1,"type":"hello","unavailable":{}}',
  battery: '{"charging":false,"full":true,"lowPower":false,"minutesToEmpty":null,"minutesToFull":null,"percent":100,"pluggedIn":true,"present":true,"type":"battery"}',
  accessories: '{"parts":[{"charging":false,"group":"9B14EE18-9571-4B47-8A41-E09D83AA61FB","name":"Sam’s AirPods Max","part":"Single","percent":46,"productId":8202}],"type":"accessories"}',
}

describe('parseHelperLine on the helper\'s real lines', () => {
  it('reads every kind it printed', () => {
    expect(parseHelperLine(REAL.volume)).toEqual({ type: 'volume', level: 0.2539525032043457, muted: false, device: 'Studio Display Speakers', transport: 'usb', settable: true })
    expect(parseHelperLine(REAL.brightness)).toEqual({ type: 'brightness', available: true, level: 0.557 })
    expect(parseHelperLine(REAL.access)).toEqual({ type: 'calendarAccess', access: 'not-asked' })
    expect(parseHelperLine(REAL.calendar)).toEqual({ type: 'calendar', events: [] })
    expect(parseHelperLine(REAL.hello)).toEqual({ type: 'hello', protocol: NOTCHY_PROTOCOL, unavailable: {} })
    expect(parseHelperLine(REAL.battery)).toEqual({ type: 'battery', present: true, percent: 100, charging: false, pluggedIn: true, full: true, lowPower: false, minutesToFull: null, minutesToEmpty: null })
    expect(parseHelperLine(REAL.accessories)).toEqual({
      type: 'accessories',
      parts: [{ group: '9B14EE18-9571-4B47-8A41-E09D83AA61FB', part: 'Single', name: 'Sam’s AirPods Max', productId: 8202, percent: 46, charging: false }],
    })
  })

  it('drops what is not a whole line, without throwing', () => {
    for (const bad of ['', 'Timeout error raised', '{"type":"volume"', '{"type":"volume","level":"loud","muted":false}', '[1,2]', '{"type":"nope"}', 'null']) {
      expect(parseHelperLine(bad)).toBeNull()
    }
  })

  it('clamps numbers a helper fault could send', () => {
    expect(parseHelperLine('{"type":"volume","level":7,"muted":false}')).toMatchObject({ level: 1, transport: 'other', settable: true })
    expect(parseHelperLine('{"type":"battery","present":true,"percent":140}')).toMatchObject({ percent: 100, minutesToFull: null })
  })

  it('reads a product picture as the helper sends it (png) and an artwork image (data + mime)', () => {
    expect(parseHelperLine('{"type":"image","key":"HeadphoneAssets/B515d-Default","png":"iVBORw0KGgo=","width":194,"height":216}'))
      .toEqual({ type: 'image', key: 'HeadphoneAssets/B515d-Default', data: 'iVBORw0KGgo=', mime: 'image/png', width: 194, height: 216 })
    expect(readEvent({ type: 'image', key: 'art:1', data: '/9j/4AAQ', mime: 'image/jpeg', width: 0, height: 0 })).toMatchObject({ mime: 'image/jpeg' })
    expect(readEvent({ type: 'image', key: 'x', data: 'not base64!' })).toBeNull()
  })

  it('keeps only Music and Spotify on the fallback player line', () => {
    expect(parseHelperLine('{"type":"player","bundleId":"com.spotify.client","state":"Playing","title":"T","artist":"A","album":"B","duration":200,"elapsed":3,"at":1}')).toMatchObject({ type: 'player', state: 'Playing' })
    expect(parseHelperLine('{"type":"player","bundleId":"com.evil.app","state":"Playing","title":"T"}')).toBeNull()
  })

  it('caps calendar text and refuses an event without times', () => {
    const line = JSON.stringify({ type: 'calendar', events: [
      { id: 'a', title: 'x'.repeat(1000), start: 1, end: 2, notes: 'n'.repeat(20000) },
      { id: 'b', title: 'no times' },
    ] })
    const r = parseHelperLine(line)
    expect(r?.type).toBe('calendar')
    if (r?.type !== 'calendar') return
    expect(r.events).toHaveLength(1)
    expect(r.events[0].title).toHaveLength(300)
    expect(r.events[0].notes).toHaveLength(8000)
  })
})

describe('commands', () => {
  it('clamps levels before they reach CoreAudio or DisplayServices', () => {
    expect(encodeCommand({ cmd: 'setVolume', level: 7 })).toBe('{"cmd":"setVolume","level":1}\n')
    expect(encodeCommand({ cmd: 'setBrightness', level: -1 })).toBe('{"cmd":"setBrightness","level":0}\n')
    expect(encodeCommand({ cmd: 'calendarWakeAt', at: NaN })).toBe('{"cmd":"calendarWakeAt","at":0}\n')
  })

  it('accepts from the renderer only the commands it may send', () => {
    expect(readCommand({ cmd: 'setVolume', level: 0.5 })).toEqual({ cmd: 'setVolume', level: 0.5 })
    expect(readCommand({ cmd: 'setMuted', muted: 'yes' })).toBeNull()
    expect(readCommand({ cmd: 'loadImage', key: 'x', framework: '../../etc', name: 'passwd' })).toBeNull()
    expect(readCommand({ cmd: 'calendarWakeAt', at: 1 })).toBeNull()
    expect(readCommand('setVolume')).toBeNull()
  })
})

describe('reduceNotchy and the fake source', () => {
  it('folds the sample events into a state with one of each', () => {
    const now = Date.UTC(2026, 10, 12, 9, 0)
    const s = sampleNotchyEvents(now).reduce(reduceNotchy, EMPTY_NOTCHY_STATE)
    expect(s.helper).toBe('running')
    expect(s.battery?.percent).toBe(64)
    expect(Object.keys(s.airpods)).toEqual(['sample-airpods'])
    expect(s.meeting?.provider).toBe('meet')
    expect(s.nowPlaying?.track?.app).toBe('spotify')
  })

  it('every sample event passes its own validation (the fake source is held to the real one\'s rules)', () => {
    for (const e of sampleNotchyEvents(0)) expect(readEvent(JSON.parse(JSON.stringify(e)))).toEqual(e)
  })

  it('a disconnect removes the pair', () => {
    const [, , , , airpods] = sampleNotchyEvents(0)
    const on = reduceNotchy(EMPTY_NOTCHY_STATE, airpods)
    const off = reduceNotchy(on, { ...(airpods as Extract<NotchyEvent, { type: 'airpods' }>), state: 'disconnected' })
    expect(off.airpods).toEqual({})
  })
})

describe('describeForLog keeps names, titles and links out of notchy.log', () => {
  it('logs numbers only', () => {
    const now = Date.now()
    const logged = JSON.stringify(sampleNotchyEvents(now).map(describeForLog))
    for (const secret of ['Design review', 'meet.google.com', 'Paper Lanterns', 'The Quiet Hours', 'AirPods Pro', 'MacBook Pro Speakers']) {
      expect(logged).not.toContain(secret)
    }
  })
})
