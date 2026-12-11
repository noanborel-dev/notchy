import { describe, expect, it } from 'vitest'
import { EMPTY_NOTCHY_STATE, reduceNotchy, sampleNotchyEvents, type BatteryEvent, type NotchyState } from './notchy-events'
import { AIRPODS_PICTURE_WAIT_MS, nextLyricsAt, restPill, shelfFromDrops, createNotchyFeed, homeView, HUD_KEY_WINDOW_MS, meetingView, momentFor, musicView, refreshedView } from './notchy-moments'
import { decodeNotchyView, encodeNotchyView, type NotchyView } from './notchy-view'

const NOW = Date.UTC(2026, 10, 12, 9, 41)
const none = new Map<string, string>()
const o = { now: NOW, lastHudKeyAt: null, images: none }
const batt = (b: Partial<BatteryEvent>): BatteryEvent => ({ type: 'battery', present: true, percent: 64, charging: false, pluggedIn: false, full: false, lowPower: false, minutesToFull: null, minutesToEmpty: null, ...b })
const after = (...evs: Parameters<typeof reduceNotchy>[1][]): NotchyState => evs.reduce(reduceNotchy, EMPTY_NOTCHY_STATE)

describe('charging moments', () => {
  it('the charger going in drops the ring; nothing for the next percent', () => {
    const m = momentFor(after(batt({ pluggedIn: false })), batt({ pluggedIn: true, charging: true, percent: 75 }), o)
    expect(m?.view).toMatchObject({ screen: 'charging', state: 'plug', data: { level: 75, drop: true } })
    expect(m?.popup).toBe(true)
    expect(momentFor(after(batt({ pluggedIn: true, percent: 75 })), batt({ pluggedIn: true, percent: 76 }), o)).toBeNull()
  })
  it('full on the charger once; low once when crossing 20% off it', () => {
    expect(momentFor(after(batt({ pluggedIn: true, percent: 99 })), batt({ pluggedIn: true, full: true, percent: 100 }), o)?.view.state).toBe('full')
    expect(momentFor(after(batt({ percent: 21 })), batt({ percent: 20 }), o)?.view.state).toBe('low')
    expect(momentFor(after(batt({ percent: 20 })), batt({ percent: 19 }), o)).toBeNull()
  })
  it('a desktop Mac never shows charging', () => {
    expect(momentFor(EMPTY_NOTCHY_STATE, batt({ present: false, pluggedIn: true }), o)).toBeNull()
  })
})

describe('AirPods', () => {
  const ev = sampleNotchyEvents(NOW).find((e) => e.type === 'airpods')!
  it('a popping event brings the card, with its pictures by role; a reading without pop does not', () => {
    const images = new Map([['b788:left', 'data:image/png;base64,AAAA'], ['b788:case', 'data:image/png;base64,BBBB']])
    const m = momentFor(EMPTY_NOTCHY_STATE, { ...ev, images: ['b788:left', 'b788:case'] } as typeof ev, { ...o, images })
    expect(m?.view).toMatchObject({ screen: 'airpods', state: 'pro', data: { left: 88, right: 86, case: 54 } })
    expect(m?.view.screen === 'airpods' && m.view.data.images?.left).toBe('data:image/png;base64,AAAA')
    const charging = momentFor(EMPTY_NOTCHY_STATE, { ...ev, charging: { left: true, right: false, case: false, single: false } } as typeof ev, o)
    expect(charging?.view.screen === 'airpods' && charging.view.data.charging).toEqual({ buds: true, case: false })
    expect(momentFor(after(ev), { ...ev, pop: false }, o)).toBeNull()
    expect(momentFor(EMPTY_NOTCHY_STATE, { ...ev, pop: undefined }, o)).toBeNull()
  })
  it('Max shows its one battery and no case', () => {
    const max = { ...ev, id: 'max', model: 'airpods-max', battery: { left: null, right: null, case: null, single: 100 } } as typeof ev
    expect(momentFor(EMPTY_NOTCHY_STATE, max, o)?.view).toMatchObject({ state: 'max', data: { left: 100, right: 100, case: null } })
  })
})

describe('the volume HUD', () => {
  const vol = { type: 'volume' as const, level: 10 / 16, muted: false, device: 'MacBook Pro Speakers', transport: 'builtin' as const, settable: true }
  it('only right after a key the helper held back for Notchy', () => {
    expect(momentFor(EMPTY_NOTCHY_STATE, vol, o)).toBeNull()
    expect(momentFor(EMPTY_NOTCHY_STATE, vol, { ...o, lastHudKeyAt: NOW - HUD_KEY_WINDOW_MS - 1 })).toBeNull()
    expect(momentFor(EMPTY_NOTCHY_STATE, vol, { ...o, lastHudKeyAt: NOW - 50 })?.view).toMatchObject({ screen: 'volume', state: 'volume', data: { level: 10 } })
  })
  it('mute, the ends, AirPods and brightness each have their state', () => {
    const k = { ...o, lastHudKeyAt: NOW }
    expect(momentFor(EMPTY_NOTCHY_STATE, { ...vol, muted: true }, k)?.view.state).toBe('mute')
    expect(momentFor(EMPTY_NOTCHY_STATE, { ...vol, level: 1 }, k)?.view.state).toBe('max')
    expect(momentFor(EMPTY_NOTCHY_STATE, { ...vol, level: 0 }, k)?.view.state).toBe('zero')
    expect(momentFor(EMPTY_NOTCHY_STATE, { ...vol, device: 'AirPods Pro', transport: 'bluetooth' }, k)?.view.state).toBe('airpods')
    expect(momentFor(EMPTY_NOTCHY_STATE, { type: 'brightness', available: true, level: 0.75 }, k)?.view).toMatchObject({ state: 'brightness', data: { level: 12 } })
    expect(momentFor(EMPTY_NOTCHY_STATE, { ...vol, settable: false }, k)).toBeNull()
  })
})

describe('the open notch, from the state', () => {
  const s = after(...sampleNotchyEvents(NOW))
  it('music: Spotify gets its own look; elapsed runs on while playing', () => {
    const v = musicView(s, { now: NOW + 10_000, images: none })
    expect(v).toMatchObject({ screen: 'music', state: 'spotify', data: { title: 'Paper Lanterns', source: 'spotify', playing: true } })
    expect(v?.screen === 'music' && v.data.elapsed).toBe(71)
    expect(musicView(EMPTY_NOTCHY_STATE, { now: NOW, images: none })).toBeNull()
  })
  it('the meeting: minutes to go, the provider by name, Now at the start', () => {
    const clock = (ms: number) => new Date(ms).toISOString().slice(11, 16)
    expect(meetingView(s, { now: NOW, clock })).toMatchObject({ state: 'soon', data: { title: 'Design review', mins: 4, app: 'Google Meet' } })
    expect(meetingView(s, { now: NOW + 5 * 60_000, clock })?.state).toBe('now')
  })
  it('every view it makes survives the state channel', () => {
    const v = musicView(s, { now: NOW, images: none })!
    expect(decodeNotchyView(encodeNotchyView(v))).toEqual(v)
  })
})

describe('the feed main runs', () => {
  it('folds the helper\'s sample stream, caches a picture, and shows only the moments', () => {
    const shown: string[] = []
    let t = NOW
    const f = createNotchyFeed({ show: (v) => shown.push(`${v.screen}.${v.state}`), now: () => t })
    for (const e of sampleNotchyEvents(NOW)) f.feed(e)
    // The charger was in from the start (a plug-in), the pair connected; the volume came with no key: no HUD.
    expect(shown).toEqual(['charging.plug', 'airpods.pro', 'music.compact'])
    f.feed({ type: 'image', key: 'art:1', data: 'AAAA', mime: 'image/png', width: 1, height: 1 })
    expect(f.images().get('art:1')).toBe('data:image/png;base64,AAAA')
    f.feed({ type: 'image', key: 'art:2', data: 'BBBB', mime: 'image/jpeg', width: 1, height: 1 } as unknown as Parameters<typeof f.feed>[0])
    expect(f.images().get('art:2')).toBe('data:image/jpeg;base64,BBBB')
    f.feed({ type: 'hudKey', key: 'volumeUp', fine: false })
    t += 40
    f.feed({ type: 'volume', level: 11 / 16, muted: false, device: 'MacBook Pro Speakers', transport: 'builtin', settable: true })
    expect(shown.at(-1)).toBe('volume.volume')
    expect(f.state().volume?.level).toBe(11 / 16)
  })
})

describe('Home', () => {
  const clock = (ms: number) => new Date(ms).toISOString().slice(11, 16)
  it('everything at once: the player, the meeting, the battery; a timer only while it runs', () => {
    const all = after(...sampleNotchyEvents(NOW))
    const v = homeView(all, { now: NOW, images: none, clock, timer: { label: 'Timer', total: 300, remaining: 120, paused: false } })
    expect(v).toMatchObject({ screen: 'home', state: 'everything', home: true })
    expect(v.screen === 'home' && v.data.music?.title).toBe('Paper Lanterns')
    expect(v.screen === 'home' && v.data.meeting?.title).toBe('Design review')
    expect(v.screen === 'home' && v.data.battery).toEqual({ level: 64, charging: true })
    expect(v.screen === 'home' && v.data.timer?.remaining).toBe(120)
    const idle = homeView(all, { now: NOW, images: none, clock, timer: { label: 'Timer', total: 300, remaining: 300, paused: true } })
    expect(idle.screen === 'home' && idle.data.timer).toBeUndefined()
  })
  it('Home v2: the batteries (Mac and AirPods), the toggles from their sources, the Today list, the layout as the state', () => {
    const all = after(...sampleNotchyEvents(NOW))
    const v = homeView(all, { now: NOW, images: none, clock, timer: null, focus: { total: 1500, remaining: 900, held: 0, ends: '' }, layout: 'pages', widgets: ['todo', 'music'], todos: [{ id: 'a', text: 'Call the bank', done: false }], toggles: { dark: true } })
    expect(v.state).toBe('pages')
    if (v.screen !== 'home') throw new Error('not home')
    expect(v.data.airpods).toMatchObject({ left: 88, right: 86, case: 54 })
    expect(v.data.toggles).toEqual({ mute: false, dark: true })
    expect(v.data.todos).toEqual([{ id: 'a', text: 'Call the bank', done: false }])
    expect(v.data.widgets).toEqual(['todo', 'music'])
    // No helper yet: Mute, Dark and AirDrop are not claimed.
    const bare = homeView(EMPTY_NOTCHY_STATE, { now: NOW, images: none, clock, timer: null })
    expect(bare.screen === 'home' && bare.data.toggles).toEqual({})
    expect(bare.screen === 'home' && bare.data.airpods).toBeUndefined()
    expect(bare.state).toBe('everything')
  })
  it('nothing playing: the idle music tile\'s app rides along; a song on the card wins over it', () => {
    const bare = homeView(EMPTY_NOTCHY_STATE, { now: NOW, images: none, clock, timer: null, musicIdle: { app: 'spotify' } })
    expect(bare.screen === 'home' && bare.data.musicIdle).toEqual({ app: 'spotify' })
    const playing = homeView(after(...sampleNotchyEvents(NOW)), { now: NOW, images: none, clock, timer: null, musicIdle: { app: 'spotify' } })
    expect(playing.screen === 'home' && playing.data.musicIdle).toBeUndefined()
  })
  it('the music carries the lyrics window for the lyrics card', () => {
    const all = after(...sampleNotchyEvents(NOW))
    const v = homeView(all, { now: NOW, images: none, clock, timer: null })
    expect(v.screen === 'home' && (v.data.music?.lyricsWindow === undefined || Array.isArray(v.data.music.lyricsWindow.lines))).toBe(true)
  })
  it('"Music only" is the player alone; with nothing playing it falls back to everything', () => {
    const all = after(...sampleNotchyEvents(NOW))
    expect(homeView(all, { now: NOW, images: none, clock, timer: null, musicOnly: true }).state).toBe('music')
    expect(homeView(EMPTY_NOTCHY_STATE, { now: NOW, images: none, clock, timer: null, musicOnly: true }).state).toBe('everything')
  })
})

describe('the AirPods card waits for Apple\'s pictures (owner\'s live try, 2026-11-13: "never a cartoon")', () => {
  const pods = { ...sampleNotchyEvents(NOW).find((e) => e.type === 'airpods')!, images: ['B788:left', 'B788:right', 'B788:case', 'B788:glyph'] } as Extract<ReturnType<typeof sampleNotchyEvents>[number], { type: 'airpods' }>
  const img = (key: string) => ({ type: 'image', key, data: 'AAAA', mime: 'image/png', width: 1, height: 1 }) as unknown as Parameters<ReturnType<typeof createNotchyFeed>['feed']>[0]
  const rig = () => {
    const shown: { screen: string; state: string; left?: string }[] = []
    const timers: { fn: () => void; ms: number; live: boolean }[] = []
    const f = createNotchyFeed({
      show: (v) => shown.push({ screen: v.screen, state: v.state, left: v.screen === 'airpods' ? v.data.images?.left : undefined }),
      now: () => NOW,
      setTimer: (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return t },
      clearTimer: (h) => { (h as { live: boolean }).live = false },
    })
    return { f, shown, timers }
  }
  it('the card comes down only once its renders are here, with them', () => {
    const r = rig()
    r.f.feed(pods)
    expect(r.shown).toEqual([])
    r.f.feed(img('B788:left')); r.f.feed(img('B788:right'))
    expect(r.shown).toEqual([])
    r.f.feed(img('B788:case'))
    expect(r.shown).toEqual([{ screen: 'airpods', state: 'pro', left: 'data:image/png;base64,AAAA' }])
    expect(r.timers.filter((t) => t.live)).toHaveLength(0)
  })
  // Since 2026-11-13 the card draws the app's own 3D renders (owner: "looks clean, let's add it to the version"), so a
  // Mac with no Apple renders still gets the full card — never the pill, and never a drawn stand-in.
  it('no renders on this Mac: after the wait, still the full card (the app\'s own 3D renders)', () => {
    const r = rig()
    r.f.feed(pods)
    expect(r.timers[0].ms).toBe(AIRPODS_PICTURE_WAIT_MS)
    r.timers[0].fn()
    expect(r.shown).toEqual([{ screen: 'airpods', state: 'pro', left: undefined }])
  })
  it('pictures already cached (a second connect): at once', () => {
    const r = rig()
    for (const k of ['B788:left', 'B788:right', 'B788:case']) r.f.feed(img(k))
    r.f.feed(pods)
    expect(r.shown[0]).toMatchObject({ screen: 'airpods', state: 'pro' })
  })
})

describe('Home\'s shelf tile', () => {
  it('only dragged files, newest first — never a screenshot or a copy (owner\'s rule)', () => {
    expect(shelfFromDrops([
      { path: '/Users/x/Desktop/Site Plan.pdf', source: 'drop', at: 1 },
      { path: '/tmp/1731000000000-Screenshot.png', source: 'saved', at: 3 },
      { path: '/Users/x/IMG_2841.jpg', source: 'drop', at: 2 },
      { path: '/tmp/copied.png', source: 'copied', at: 4 },
    ])).toEqual([{ name: 'IMG_2841.jpg', kind: 'image' }, { name: 'Site Plan.pdf', kind: 'pdf' }])
  })
})

describe('the music pill at rest (the passed "Playing, small" round)', () => {
  const np = (title: string, playing: boolean) => ({ type: 'nowPlaying', source: 'mediaremote', track: { title, artist: 'A', album: '', duration: 200, elapsed: 10, at: NOW, playing, bundleId: '', app: 'music', artwork: null } }) as Parameters<ReturnType<typeof createNotchyFeed>['feed']>[0]
  it('a song starting brings the compact pill as a resting moment; the same song again does not; a pause takes it away', () => {
    const shown: string[] = []; let gone = 0
    const f = createNotchyFeed({ show: (v, o) => shown.push(`${v.screen}.${v.state}${o.rest ? ':rest' : ''}`), now: () => NOW, restGone: () => { gone++ } })
    f.feed(np('One', true))
    f.feed(np('One', true))
    expect(shown).toEqual(['music.compact:rest'])
    f.feed(np('One', false))
    expect(gone).toBe(1)
    f.feed(np('Two', true))
    expect(shown).toEqual(['music.compact:rest', 'music.compact:rest'])
  })
  it('restPill: the pill while something plays, nothing otherwise', () => {
    expect(restPill(after(np('One', true)), { now: NOW, images: none })?.state).toBe('compact')
    expect(restPill(after(np('One', false)), { now: NOW, images: none })).toBeNull()
  })
})

describe('lyrics on the music card (the native session\'s LRCLIB lines)', () => {
  const track = { title: 'One', artist: 'A', album: 'B', duration: 200, elapsed: 10, at: NOW, playing: true, bundleId: 'com.spotify.client', app: 'spotify' as const, artwork: null }
  const np = { type: 'nowPlaying', source: 'mediaremote', track } as Parameters<typeof reduceNotchy>[1]
  const lines = [{ at: 0, text: 'first' }, { at: 9_000, text: 'second' }, { at: 12_000, text: 'third' }]
  it('this song\'s lines become [current, next] with its colours; another song\'s never do', async () => {
    const { trackKey } = await import('./notchy-nowplaying')
    const s = after(np, { type: 'lyrics', trackKey: trackKey(track), state: 'ready', lines, colors: { background: '#334', text: '#fff', highlight: '#fff' } } as Parameters<typeof reduceNotchy>[1])
    const v = musicView(s, { now: NOW, images: none })
    expect(v?.screen === 'music' && v.data.lyrics).toEqual(['second', 'third'])
    expect(v?.screen === 'music' && v.data.lyricsColors?.background).toBe('#334')
    const other = after(np, { type: 'lyrics', trackKey: 'someone-else', state: 'ready', lines, colors: null } as Parameters<typeof reduceNotchy>[1])
    expect(musicView(other, { now: NOW, images: none })?.screen === 'music' && (musicView(other, { now: NOW, images: none }) as { data: { lyrics?: unknown } }).data.lyrics).toBeFalsy()
  })
  it('the one timer: when the lit line changes next', async () => {
    const { trackKey } = await import('./notchy-nowplaying')
    const s = after(np, { type: 'lyrics', trackKey: trackKey(track), state: 'ready', lines, colors: null } as Parameters<typeof reduceNotchy>[1])
    expect(nextLyricsAt(s, NOW)).toBe(NOW + 2_000)
  })
})

describe('the open card follows the player (owner, 2026-11-13: pause and next did not show)', () => {
  const music = (title: string, playing: boolean) => ({ screen: 'music', state: 'spotify', data: { title, artist: 'A', elapsed: 1, duration: 200, playing, source: 'spotify' } }) as unknown as NotchyView
  it('a music card takes the new song and its pause, keeping lyrics and its pill', () => {
    const shown = { ...music('Miami', true), state: 'lyrics', home: true } as unknown as NotchyView
    const next = refreshedView(shown, { home: () => null, music: () => music('Gettin\' Jiggy wit It', false) })
    expect(next).toMatchObject({ screen: 'music', state: 'lyrics', home: true, data: { title: 'Gettin\' Jiggy wit It', playing: false } })
  })
  it('Home is rebuilt whole; any other card is left alone', () => {
    const home = { screen: 'home', state: 'everything', data: {}, home: true } as unknown as NotchyView
    expect(refreshedView(home, { home: () => home, music: () => null })).toBe(home)
    expect(refreshedView({ screen: 'timer', state: 'running', data: {} } as unknown as NotchyView, { home: () => home, music: () => null })).toBeNull()
    expect(refreshedView(null, { home: () => home, music: () => null })).toBeNull()
  })
})

describe('AirPods battery is never blank (owner\'s third try, 2026-11-13)', () => {
  it('a part missing from this reading keeps the pair\'s last value', () => {
    const base = sampleNotchyEvents(NOW).find((e) => e.type === 'airpods')! as Extract<ReturnType<typeof sampleNotchyEvents>[number], { type: 'airpods' }>
    const first = { ...base, id: 'pair-x', pop: true, battery: { left: 80, right: 82, case: 40, single: null } }
    momentFor(EMPTY_NOTCHY_STATE, first as typeof base, o)
    const second = { ...base, id: 'pair-x', pop: true, battery: { left: 79, right: 81, case: null, single: null } }
    const m = momentFor(EMPTY_NOTCHY_STATE, second as typeof base, o)
    expect(m?.view).toMatchObject({ screen: 'airpods', data: { left: 79, right: 81, case: 40 } })
  })
})

describe('play/pause answers at the click (owner, 2026-11-13: half a second late)', () => {
  it('flips the music card and Home\'s player at once; other cards untouched', async () => {
    const { playPauseFlipped } = await import('./notchy-moments')
    const music = { screen: 'music', state: 'spotify', data: { title: 'Miami', playing: true } } as unknown as NotchyView
    expect((playPauseFlipped(music) as unknown as { data: { playing: boolean } }).data.playing).toBe(false)
    const home = { screen: 'home', state: 'everything', data: { music: { title: 'Miami', playing: false } } } as unknown as NotchyView
    expect((playPauseFlipped(home) as unknown as { data: { music: { playing: boolean } } }).data.music.playing).toBe(true)
    expect(playPauseFlipped({ screen: 'timer', state: 'running', data: {} } as unknown as NotchyView)).toBeNull()
    expect(playPauseFlipped(null)).toBeNull()
  })
})

describe('play/pause keeps the bar where the song is (owner, 2026-11-13: the bar jumped on play)', () => {
  it('pausing carries the position to the click; playing again starts from there', async () => {
    const { trackPlayingFlipped } = await import('./notchy-moments')
    const t = { elapsed: 60, at: 1_000_000, playing: true, duration: 200 }
    const paused = trackPlayingFlipped(t, 1_010_000)
    expect(paused).toMatchObject({ elapsed: 70, at: 1_010_000, playing: false })
    const playing = trackPlayingFlipped(paused, 1_300_000)
    expect(playing).toMatchObject({ elapsed: 70, at: 1_300_000, playing: true })
    expect(trackPlayingFlipped({ ...t, elapsed: 199 }, 1_100_000).elapsed).toBe(200)
  })
})

describe('the feed\'s player read (shuffle and queue, 2026-11-14)', () => {
  it('carries shuffle across songs and the queue only for its own song', async () => {
    const { createNotchyFeed, musicView } = await import('./notchy-moments')
    const feed = createNotchyFeed({ show: () => {}, now: () => 1000 })
    const track = (title: string) => ({ type: 'nowPlaying', source: 'mediaremote', track: { title, artist: 'The Quiet Hours', album: 'Low Tide', duration: 200, elapsed: 0, at: 1000, playing: true, bundleId: 'com.apple.Music', app: 'music', artwork: null } })
    feed.feed(track('Paper Lanterns') as never)
    feed.setPlayer({ shuffle: false, queue: [{ title: 'Harbour', artist: 'X' }] })
    let v = musicView(feed.state(), { now: 1000, images: feed.images() })
    expect(v?.screen === 'music' && v.data.shuffle).toBe(false)
    expect(v?.screen === 'music' && v.data.queue?.length).toBe(1)
    feed.setPlayer({ shuffle: true })
    v = musicView(feed.state(), { now: 1000, images: feed.images() })
    expect(v?.screen === 'music' && v.data.shuffle).toBe(true)
    feed.feed(track('Harbour') as never)
    v = musicView(feed.state(), { now: 1000, images: feed.images() })
    expect(v?.screen === 'music' && v.data.shuffle).toBe(true)
    expect(v?.screen === 'music' && v.data.queue).toBeUndefined()
  })
})
