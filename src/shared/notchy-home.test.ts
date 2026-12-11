// Home v2's arithmetic (notchy-home.ts; the owner's approved home-v2 board, 2026-11-13): which widgets show, how they
// pack into the 4-column grid, the island's height in each layout, the order the page sends back.
import { describe, expect, it } from 'vitest'
import { HOME_PAD, HOME_ROW, HOME_TOP, HOME_W, homeGridTop, homeHeight, homePageOf, homeTileW, homeTileX, homeWidgetsShown, movedWidget, packHomeRows, readHomeOrder } from './notchy-home'
import { fakeView } from './notchy-fake'
import { HOME_WIDGETS, type HomeData } from './notchy-view'

const passed = (() => { const v = fakeView('home', 'everything'); return v?.screen === 'home' ? v.data : null })()!

describe('which widgets show', () => {
  it('the passed Home: all five (the date tile left 2026-11-14), in the default order', () => {
    expect(homeWidgetsShown(undefined, passed)).toEqual(['music', 'battery', 'toggles', 'starts', 'todo'])
  })
  it('nothing playing: no music tile; no Mac battery and no AirPods: no batteries tile; the rest always', () => {
    const { music: _m, ...noMusic } = passed
    expect(homeWidgetsShown(undefined, noMusic)).toEqual(['battery', 'toggles', 'starts', 'todo'])
    const { battery: _b, airpods: _a, ...noPower } = passed
    expect(homeWidgetsShown(undefined, noPower)).toEqual(['music', 'toggles', 'starts', 'todo'])
    expect(homeWidgetsShown(undefined, { ...noPower, airpods: { left: 50, right: 50, case: null } })).toContain('battery')
    expect(homeWidgetsShown(undefined, {} as HomeData)).toEqual(['toggles', 'starts', 'todo'])
  })
  it('nothing playing but an app to play (owner, 2026-11-13: "it should always be there"): the music tile stays, at rest', () => {
    const { music: _m, ...noMusic } = passed
    expect(homeWidgetsShown(undefined, { ...noMusic, musicIdle: { app: 'music' } })).toEqual(['music', 'battery', 'toggles', 'starts', 'todo'])
  })
  it('the user\'s order and removals stand', () => {
    expect(homeWidgetsShown(['todo', 'music'], passed)).toEqual(['todo', 'music'])
    expect(homeWidgetsShown([], passed)).toEqual([])
  })
})

describe('packing (home.js pack)', () => {
  it('the default order is two full rows: music + battery + toggles, then starts + todo', () => {
    const rows = packHomeRows(HOME_WIDGETS)
    expect(rows.map((r) => r.map((c) => `${c.id}@${c.col}`))).toEqual([['music@0', 'battery@2', 'toggles@3'], ['starts@0', 'todo@1']])
  })
  it('a later 1-wide is pulled forward to fill a hole before a 2-wide', () => {
    const rows = packHomeRows(['music', 'battery', 'todo', 'starts'])
    expect(rows.map((r) => r.map((c) => c.id))).toEqual([['music', 'battery', 'starts'], ['todo']])
  })
  it('two 2-wides share a row; three make two rows', () => {
    expect(packHomeRows(['music', 'todo']).length).toBe(1)
    expect(packHomeRows(['music', 'todo', 'battery']).length).toBe(2)
    expect(packHomeRows([])).toEqual([])
  })
  it('tiles sit on the board\'s grid: 18 in, 132 wide, 12 apart; a 2-wide spans 276', () => {
    expect([homeTileX(0), homeTileX(1), homeTileX(3)]).toEqual([18, 162, 450])
    expect(homeTileW('battery')).toBe(132)
    expect(homeTileW('music')).toBe(276)
    expect(homeTileX(3) + homeTileW('battery')).toBe(HOME_W - 18)
  })
  it('a widget\'s page is its row', () => {
    const rows = packHomeRows(HOME_WIDGETS)
    expect(homePageOf(rows, 'todo')).toBe(1)
    expect(homePageOf(rows, 'music')).toBe(0)
  })
})

describe('the island\'s height (home.js size)', () => {
  it('Everything with two rows is 310; Pages is one row and the dots, 195; edit adds the tray, 370', () => {
    expect(homeHeight({ rows: 2, layout: 'all', edit: false })).toBe(HOME_TOP + 2 * HOME_ROW + 12 + 18)
    expect(homeHeight({ rows: 2, layout: 'all', edit: false })).toBe(310)
    expect(homeHeight({ rows: 2, layout: 'pages', edit: false })).toBe(195)
    expect(homeHeight({ rows: 3, layout: 'pages', edit: false })).toBe(195)
    expect(homeHeight({ rows: 2, layout: 'all', edit: true })).toBe(370)
    expect(homeHeight({ rows: 2, layout: 'pages', edit: true })).toBe(370)
  })
  it('one row (or none) is still a row tall', () => {
    expect(homeHeight({ rows: 1, layout: 'all', edit: false })).toBe(180)
    expect(homeHeight({ rows: 0, layout: 'all', edit: false })).toBe(180)
  })
})

describe('the order the page sends back', () => {
  it('known ids, each once; anything else is refused', () => {
    expect(readHomeOrder('music,battery,toggles,starts,todo')).toEqual(HOME_WIDGETS)
    // The retired date tile, named by an older page: dropped, not a refusal.
    expect(readHomeOrder('music,date,todo')).toEqual(['music', 'todo'])
    expect(readHomeOrder('todo, music')).toEqual(['todo', 'music'])
    expect(readHomeOrder('')).toEqual([])
    expect(readHomeOrder('music,music')).toBeNull()
    expect(readHomeOrder('music,weather')).toBeNull()
    expect(readHomeOrder(42)).toBeNull()
    expect(readHomeOrder('m'.repeat(201))).toBeNull()
  })
  it('a drag moves one widget before another', () => {
    expect(movedWidget(HOME_WIDGETS, 'todo', 0)).toEqual(['todo', 'music', 'battery', 'toggles', 'starts'])
    expect(movedWidget(HOME_WIDGETS, 'music', 5)).toEqual(['battery', 'toggles', 'starts', 'todo', 'music'])
    expect(movedWidget(['todo'], 'music', 0)).toEqual(['todo'])
  })
})

import { homeWidgetSwitched as _switched } from './notchy-home'
describe('homeWidgetSwitched (Settings → Notchy → On Home)', () => {
  it('off removes one widget and keeps the order of the rest', () => {
    expect(_switched(['music', 'battery', 'todo'], 'battery', false)).toEqual(['music', 'todo'])
  })
  it('on adds it back once, at the end', () => {
    expect(_switched(['music', 'todo'], 'battery', true)).toEqual(['music', 'todo', 'battery'])
    expect(_switched(['music', 'battery'], 'battery', true)).toEqual(['music', 'battery'])
  })
  // 2026-11-14 (owner's Home on the pill: top ≈ 18, sides and bottom ≈ 36): one inset on all four sides.
  it('the grid starts one inset under the housing on a notch, one inset under the card top on the pill', () => {
    expect(homeGridTop({ pill: false, notchH: 32, cardTopPad: 8 })).toBe(32 + HOME_PAD)
    expect(homeGridTop({ pill: true, notchH: 38, cardTopPad: 8 }) - (38 - 8)).toBe(HOME_PAD)
    expect(homeHeight({ rows: 1, layout: 'all', edit: false, top: 50 })).toBe(50 + HOME_ROW + 18)
  })
})
