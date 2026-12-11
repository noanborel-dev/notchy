import { describe, it, expect } from 'vitest'
import { airdropPressVerdict, DRAG_GRACE_MS, airDropStep, airDropTargetView, catcherOffer, dropRoute, doneLine, dropGoesToAirDrop, fileKind, filesLabel, tileAction, AIRDROP_DONE_MS, AIRDROP_TARGET_MS } from './notchy-airdrop-card'
import { decodeNotchyView, encodeNotchyView } from './notchy-view'

describe('fileKind', () => {
  it('reads the extension', () => {
    expect(fileKind('Site Plan.pdf')).toBe('pdf')
    expect(fileKind('IMG_2841.HEIC')).toBe('image')
    expect(fileKind('photo.jpeg')).toBe('image')
    expect(fileKind('Assets.zip')).toBe('doc')
    expect(fileKind('README')).toBe('doc')
  })
})

describe('airDropStep: the real flow, from the sharing service delegate', () => {
  it('sending holds the card with the file', () => {
    const s = airDropStep({ type: 'airdrop', state: 'sending', name: 'Site Plan.pdf', count: 3 }, 'data:image/png;base64,AA')
    expect(s?.kind).toBe('hold')
    const v = s && 'view' in s ? s.view : null
    expect(v).toMatchObject({ screen: 'airdrop', state: 'sending', data: { file: { name: 'Site Plan.pdf', kind: 'pdf' }, count: 3, mark: 'data:image/png;base64,AA' } })
    // every view it makes survives the wire
    expect(decodeNotchyView(encodeNotchyView(v!))).toEqual(v)
  })
  it('sent is "AirDrop Complete" for a few seconds', () => {
    const s = airDropStep({ type: 'airdrop', state: 'sent', name: '/Users/x/Site Plan.pdf', count: 1 })
    expect(s).toMatchObject({ kind: 'popup', holdMs: AIRDROP_DONE_MS, view: { state: 'done', data: { file: { name: 'Site Plan.pdf' } } } })
  })
  it('cancelled closes; failed and unavailable say one line', () => {
    expect(airDropStep({ type: 'airdrop', state: 'cancelled', name: 'a.pdf', count: 1 })).toEqual({ kind: 'close' })
    expect(airDropStep({ type: 'airdrop', state: 'failed', name: 'a.pdf', count: 1 })).toMatchObject({ kind: 'popup', view: { state: 'failed', data: { line: 'AirDrop didn’t send' } } })
    expect(airDropStep({ type: 'airdrop', state: 'unavailable', name: 'a.pdf', count: 1 })).toMatchObject({ view: { state: 'failed' } })
  })
  it('a file received shows Complete, marked received', () => {
    expect(airDropStep({ type: 'airdrop', state: 'received', name: 'IMG_0412.HEIC', count: 1 })).toMatchObject({ view: { state: 'done', data: { received: true, file: { kind: 'image' } } } })
    expect(airDropStep({ type: 'airdrop', state: 'received', name: '', count: 1 })).toBeNull()
  })
  it('never invents a person: no people, no progress number', () => {
    const s = airDropStep({ type: 'airdrop', state: 'sending', name: 'a.pdf', count: 1 })
    const d = s && 'view' in s ? (s.view.data as Record<string, unknown>) : {}
    expect(d.people).toBeUndefined()
    expect(d.progress).toBeUndefined()
    expect(d.from).toBeUndefined()
  })
})

describe('labels', () => {
  it('drops the prefix of Notchy\'s own copy of a dropped file', () => {
    expect(airDropStep({ type: 'airdrop', state: 'sent', name: '1731650000000-Site Plan.pdf', count: 1 })).toMatchObject({ view: { data: { file: { name: 'Site Plan.pdf' } } } })
  })
  it('files and the done line', () => {
    expect(filesLabel('a.pdf', 1)).toBe('a.pdf')
    expect(filesLabel('a.pdf', 3)).toBe('a.pdf and 2 more')
    expect(doneLine({ file: { name: 'Site Plan.pdf', kind: 'pdf' }, from: 'Sam Rivera' })).toBe('Site Plan.pdf from Sam')
    expect(doneLine({ file: { name: 'Site Plan.pdf', kind: 'pdf' }, count: 2 })).toBe('Site Plan.pdf and 1 more')
  })
})

describe('the Home tile', () => {
  it('sends Finder\'s selection when Finder is in front, else the drop card', () => {
    expect(tileAction({ finderFront: true, selection: ['/a.pdf', 'rel'] })).toEqual({ send: ['/a.pdf'] })
    expect(tileAction({ finderFront: false, selection: ['/a.pdf'] })).toEqual({ target: true })
    expect(tileAction({ finderFront: true, selection: [] })).toEqual({ target: true })
  })
  it('a drop goes to AirDrop only while the drop card is up and fresh', () => {
    const t = airDropTargetView()
    expect(dropGoesToAirDrop(t, 1000, 2000)).toBe(true)
    expect(dropGoesToAirDrop(t, 1000, 1000 + AIRDROP_TARGET_MS + 1)).toBe(false)
    expect(dropGoesToAirDrop(t, null, 2000)).toBe(false)
    expect(dropGoesToAirDrop({ screen: 'home', state: 'everything', data: {} } as never, 1000, 2000)).toBe(false)
  })
})

describe('the drag to the notch', () => {
  const A = (id: string) => ({ id, app: 'Claude', session: id, agent: 'claude' as const })
  it('with the AirDrop card up: AirDrop only, no agents (owner, live: "Add to an agent" replaced the card)', () => {
    expect(catcherOffer({ airdropCard: true, airdropOn: true, agents: [A('s1'), A('s2')], max: 4 })).toEqual({ mode: 'airdrop', targets: [{ id: 'airdrop', app: 'AirDrop', session: '', agent: 'airdrop' }] })
  })
  it('otherwise the agents plus one AirDrop bubble, last, within the card\'s room', () => {
    const o = catcherOffer({ airdropCard: false, airdropOn: true, agents: [A('a'), A('b'), A('c'), A('d')], max: 4 })
    expect(o.mode).toBe('pick')
    expect(o.targets.map((t) => t.id)).toEqual(['a', 'b', 'c', 'airdrop'])
    expect(catcherOffer({ airdropCard: false, airdropOn: false, agents: [A('a')], max: 4 }).targets.map((t) => t.id)).toEqual(['a'])
    expect(catcherOffer({ airdropCard: false, airdropOn: true, agents: [], max: 4 }).targets.map((t) => t.id)).toEqual(['airdrop'])
  })
  it('routes a drop', () => {
    expect(dropRoute({ mode: 'airdrop', target: null })).toBe('airdrop')
    expect(dropRoute({ mode: 'pick', target: 'airdrop' })).toBe('airdrop')
    expect(dropRoute({ mode: 'pick', target: 's1' })).toEqual({ session: 's1' })
    expect(dropRoute({ mode: 'pick', target: null })).toBeNull()
  })
})

describe('a press away while the drop card is up (owner\'s 13:26:58 log)', () => {
  it('a drag that reaches the notch keeps it', () => {
    expect(airdropPressVerdict({ pressAt: 58_535, dragNearAt: 59_697, now: 60_000 })).toBe('keep')
  })
  it('a plain click away closes it after the grace', () => {
    expect(airdropPressVerdict({ pressAt: 1000, dragNearAt: null, now: 1500 })).toBe('wait')
    expect(airdropPressVerdict({ pressAt: 1000, dragNearAt: null, now: 1000 + DRAG_GRACE_MS })).toBe('close')
    expect(airdropPressVerdict({ pressAt: 10_000, dragNearAt: 2_000, now: 20_000 })).toBe('close')
  })
})
