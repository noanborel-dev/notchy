import { describe, expect, it } from 'vitest'
import { clockText, decodeNotchyView, DEFAULT_NOTCHY_SETTINGS, encodeNotchyView, HOME_WIDGETS, notchyFeatureOn, notchyMayShow, readHomeWidgets, readNotchySettings, readTodos, springLinear, NOTCHY_PREFIX } from './notchy-view'
import { fakeView } from './notchy-fake'

describe('the notchy: state', () => {
  it('round-trips a view and refuses anything that is not one', () => {
    const v = fakeView('music', 'expanded')!
    expect(decodeNotchyView(encodeNotchyView(v))).toEqual(v)
    expect(decodeNotchyView('agent:{"kind":"list"}')).toBeNull()
    expect(decodeNotchyView(NOTCHY_PREFIX + '{"screen":"music","state":"huge","data":{}}')).toBeNull()
    expect(decodeNotchyView(NOTCHY_PREFIX + '{"screen":"radio","state":"on","data":{}}')).toBeNull()
    expect(decodeNotchyView(NOTCHY_PREFIX + '{nope')).toBeNull()
    expect(decodeNotchyView('recording')).toBeNull()
  })
})

describe('when a Notchy view may show (spec §2: never over a dictation; DND)', () => {
  const base = { screen: 'music' as const, dictating: false, dnd: false, popup: false, popupsOn: true }
  it('never during a dictation, whatever the screen', () => {
    expect(notchyMayShow({ ...base, dictating: true })).toBe(false)
    expect(notchyMayShow({ ...base, screen: 'focus', dictating: true })).toBe(false)
    // 2026-11-15: in focus the volume/brightness keys showed nothing ("Notchy view held back {screen:volume,
    // state:brightness, dnd:true, popup:true}"). The HUD answers a key; AirPods and the charger still wait.
    expect(notchyMayShow({ ...base, screen: 'volume', dnd: true, popup: true })).toBe(true)
    expect(notchyMayShow({ ...base, screen: 'airpods', dnd: true, popup: true })).toBe(false)
    expect(notchyMayShow({ ...base, screen: 'charging', dnd: true, popup: true })).toBe(false)
    expect(notchyMayShow({ ...base, screen: 'volume', dnd: true, popup: true, dictating: true })).toBe(false)
  })
  it('under Do Not Disturb only focus, meeting mode and the key HUD', () => {
    expect(notchyMayShow({ ...base, dnd: true })).toBe(false)
    expect(notchyMayShow({ ...base, screen: 'volume', dnd: true })).toBe(true) // the HUD answers a key (2026-11-15)
    expect(notchyMayShow({ ...base, screen: 'focus', dnd: true })).toBe(true)
    expect(notchyMayShow({ ...base, screen: 'meetingmode', dnd: true })).toBe(true)
  })
  // Owner, 2026-11-13: in focus a click on the notch did nothing — Home was "held back" like a pop-up.
  it('under Do Not Disturb a view he opened (a click, the Home tab) still shows', () => {
    expect(notchyMayShow({ ...base, screen: 'home', dnd: true, opened: true })).toBe(true)
    expect(notchyMayShow({ ...base, screen: 'home', dnd: true, popup: true, opened: false })).toBe(false)
  })
  it('a pop-up only when Pop-ups is on; something opened by hand always', () => {
    expect(notchyMayShow({ ...base, popup: true, popupsOn: false })).toBe(false)
    expect(notchyMayShow({ ...base, popup: false, popupsOn: false })).toBe(true)
  })
})

describe('Settings → Notchy', () => {
  it('reads anything stored safely, defaulting every switch on', () => {
    expect(readNotchySettings(undefined)).toEqual(DEFAULT_NOTCHY_SETTINGS)
    expect(readNotchySettings('junk')).toEqual(DEFAULT_NOTCHY_SETTINGS)
    const r = readNotchySettings({ popups: false, features: { music: false, radio: true }, musicApp: 'tidal' })
    expect(r.popups).toBe(false)
    expect(r.features.music).toBe(false)
    expect(r.features.airpods).toBe(true)
    expect('radio' in r.features).toBe(false)
    expect(r.musicApp).toBe('apple')
  })
  it('Home v2: the layout, the widget order and the Today list are read safely (home-v2, 2026-11-13)', () => {
    const r = readNotchySettings({ homeLayout: 'pages', homeWidgets: ['todo', 'music', 'weather', 'music'], todos: [{ id: 'a', text: '  Pick up   the charger ', done: true }, { id: 'a', text: 'twice' }, { id: 'b', text: '   ' }, { text: 'no id' }, 'junk'] })
    expect(r.homeLayout).toBe('pages')
    expect(r.homeWidgets).toEqual(['todo', 'music'])
    expect(r.todos).toEqual([{ id: 'a', text: 'Pick up the charger', done: true }])
    expect(readNotchySettings({ homeLayout: 'grid', homeWidgets: 'music' }).homeLayout).toBe('all')
    expect(readNotchySettings({ homeWidgets: 'music' }).homeWidgets).toEqual(HOME_WIDGETS)
    // An empty order is a choice (everything taken off Home), not a missing one.
    expect(readHomeWidgets([])).toEqual([])
    expect(readHomeWidgets(null)).toBeNull()
    expect(readTodos(Array.from({ length: 60 }, (_, i) => ({ id: String(i), text: 'x' }))).length).toBe(50)
    expect(readTodos([{ id: 'l', text: 'y'.repeat(300) }])[0].text.length).toBe(200)
  })
  it('volume needs "Replace Apple\'s volume pop-up" too; Notchy off turns every screen off', () => {
    const s = readNotchySettings({ enabled: true, replaceVolumeHud: false })
    expect(notchyFeatureOn(s, 'volume')).toBe(false)
    expect(notchyFeatureOn(s, 'music')).toBe(true)
    expect(notchyFeatureOn(readNotchySettings({ enabled: false, enabledBy: 'user' }), 'music')).toBe(false)
  })
})

describe('clockText', () => {
  it('writes the mockups\' times', () => {
    expect(clockText(155)).toBe('2:35')
    expect(clockText(91)).toBe('1:31')
    expect(clockText(12 * 60 + 4)).toBe('12:04')
    expect(clockText(3723)).toBe('1:02:03')
    expect(clockText(-4)).toBe('0:00')
  })
})

describe('springLinear', () => {
  it('starts at 0, ends at exactly 1 and overshoots like a damped 0.75 spring', () => {
    const s = springLinear(0.42, 0.75, 1, 90)
    const pts = s.slice('linear('.length, -1).split(',').map(Number)
    expect(pts).toHaveLength(91)
    expect(pts[0]).toBe(0)
    expect(pts[90]).toBe(1)
    expect(Math.max(...pts)).toBeGreaterThan(1)
  })
})
