// The row under the open notch: the Home tab, then round buttons — the lock, Home's Edit and the Settings gear
// (plan Task 4). Ported from docs/design/notchy/mockups/tabs.html (v2, passed): 30 tall, 3-pt padding, 8 pt under the
// island, radii 15 / 12; the Home segment is 80×24, house + word (12 Medium); selected 16% white fill. It rides the
// island's bottom on the island's own spring (Island.tsx moves it) and fades in as it starts. The source app's second
// tab (its agents list) is removed: Notchy has none.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LOCK_FILL, LOCK_INK_REST } from '../../../shared/notch-hold'
import type { NotchyAction } from './types'

// The lock and edit buttons carry an inline all: unset, which beats a class rule, so the peek rules need !important.
const CSS = `
.ny-tabs{position:absolute;left:50%;transform:translateX(-50%);height:30px;padding:3px;background:#000;border-radius:15px;box-shadow:0 4px 10px rgba(0,0,0,.18);display:flex;align-items:center;gap:2px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",sans-serif;-webkit-font-smoothing:antialiased}
.ny-tabs .t{all:unset;display:flex;align-items:center;justify-content:center;width:80px;height:24px;border-radius:12px;color:rgba(255,255,255,.45);gap:5px;cursor:default}
.ny-tabs .t svg{width:14px;height:14px;display:block;flex:none;color:rgba(255,255,255,.45)}
.ny-tabs .t span{font-size:12px;line-height:24px;font-weight:500;letter-spacing:-0.05px;white-space:nowrap}
.ny-tabs .t.on{background:rgba(255,255,255,.16);color:rgba(255,255,255,.75)}
.ny-tabs .t.on svg{color:rgba(255,255,255,.9)}
.ny-tabs.pk{transition:background-color 150ms ease,box-shadow 150ms ease}
.ny-tabs.pk>.t,.ny-tabs.pk>[data-notchy-lock],.ny-tabs.pk>[data-notchy-edit]{transition:opacity 150ms ease,visibility 0s,background 160ms ease,color 160ms ease!important}
.ny-tabs.pk.hid{background:transparent;box-shadow:none;transition:background-color 300ms ease,box-shadow 300ms ease}
.ny-tabs.pk.hid>.t,.ny-tabs.pk.hid>[data-notchy-edit],.ny-tabs.pk.hid>[data-notchy-lock="off"]{opacity:0!important;visibility:hidden!important;transition:opacity 300ms ease,visibility 0s linear 300ms!important}
.ny-tabs.pk.hid>[data-notchy-lock="on"]{opacity:.55!important;transition:opacity 300ms ease!important}
`
/** Also the agents list's house (AgentCards ListHomeButton, 2026-11-18), at `size`. */
export const House = ({ size }: { size?: number } = {}): JSX.Element => <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden={size ? true : undefined}><path fill="currentColor" d="M7.3 1.9a1 1 0 0 1 1.4 0l5.6 5.1c.5.4.2 1.2-.5 1.2h-.8v5.2c0 .6-.4 1-1 1H9.8V11a1.2 1.2 0 0 0-1.2-1.2h-1.2A1.2 1.2 0 0 0 6.2 11v3.4H4c-.6 0-1-.4-1-1V8.2h-.8c-.7 0-1-.8-.5-1.2z" /></svg>

/** A box on screen (client coordinates). */
export interface PeekArea { left: number; right: number; top: number; bottom: number }
const inside = (b: PeekArea | null | undefined, x: number, y: number): boolean => !!b && b.right > b.left && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom

export function TabsPill({ top, on, act, still, reduce, locked, segments = true, home = true, edit, gear, peek, area }: { top: number; on: 'home' | null; act: (a: NotchyAction) => void; still: boolean; reduce: boolean; /** The open notch's lock (shared/notch-hold.ts); undefined: no lock button. */ locked?: boolean; /** Settings → Notch → "Home | Agents pill" off (2026-11-13): the two tabs go, the lock stays where it was. */ segments?: boolean; /** The Home tab; off, the row keeps only its round buttons. */ home?: boolean; /** Settings (plan Task 4): a round gear button after Edit; lit while Settings is open. */ gear?: { on: boolean; toggle: () => void }; /** Home's edit mode (owner, 2026-11-14, "B Floats below"): a round sliders button beside the lock, where Home's top-right "Edit" was. */ edit?: { on: boolean; toggle: () => void }; /** Under an open view (owner, 2026-11-15: "Unless you're hovering on the actual Home or Agents, I would just remove Home and Agents and the lock from view"): the row is hidden at rest and fades in (150 ms) only while the pointer is over its spot (data-tabs-zone: the row's width + 24, 44 pt tall) or a button has focus, out 300 ms after it leaves. A lock that is ON stays, dimmed. Hidden parts are visibility:hidden, so they catch no clicks.
  Since 2026-11-15 (owner: "you'd have to have your cursor perfectly in the middle bottom of the screen for that little menu to pop up. But I want it anytime you're on any part of the notch"): the pointer ANYWHERE on the open view counts too — `area`, or, unset, the island this row hangs under (Island.tsx draws them side by side). */ peek?: boolean
  /** The open view the row belongs to, in client coordinates (the agents list passes its panel and the band above it). Unset: the sibling island. */ area?: () => PeekArea | null }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [over, setOver] = useState(false)
  const [focused, setFocused] = useState(false)
  const leaveT = useRef<number | undefined>(undefined)
  const overRef = useRef(false)
  useEffect(() => () => window.clearTimeout(leaveT.current), [])
  const enter = (): void => { window.clearTimeout(leaveT.current); leaveT.current = undefined; overRef.current = true; setOver(true) }
  const leave = (): void => { window.clearTimeout(leaveT.current); leaveT.current = window.setTimeout(() => { leaveT.current = undefined; overRef.current = false; setOver(false) }, 300) }
  // The whole open view is the hover target (2026-11-15). Tested by the pointer's position against boxes, not by
  // enter/leave on each child, so crossing from a tile to a row to the gap above the row never flickers it; leaving the
  // view (or the window) starts the same 300 ms grace, and coming back inside it cancels the hide.
  const areaRef = useRef(area)
  areaRef.current = area
  useEffect(() => {
    if (!peek) return
    const viewBox = (): PeekArea | null => {
      const a = areaRef.current
      if (a) return a()
      const island = ref.current?.parentElement?.parentElement?.querySelector(':scope > [data-notchy-island]')
      return island ? island.getBoundingClientRect() : null
    }
    const move = (e: PointerEvent): void => {
      const row = ref.current
      const zone = row?.querySelector('[data-tabs-zone]')
      const on = inside(viewBox(), e.clientX, e.clientY) || inside(zone?.getBoundingClientRect(), e.clientX, e.clientY) || inside(row?.getBoundingClientRect(), e.clientX, e.clientY)
      if (on) { if (!overRef.current || leaveT.current !== undefined) enter() }
      else if (overRef.current && leaveT.current === undefined) leave()
    }
    const out = (e: PointerEvent): void => { if (!e.relatedTarget && overRef.current && leaveT.current === undefined) leave() }
    document.addEventListener('pointermove', move, { passive: true })
    document.addEventListener('pointerout', out, { passive: true })
    return () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerout', out) }
    // enter / leave only touch refs and state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peek])
  const hidden = !!peek && !over && !focused
  const pillW = segments ? 87 : 167
  const rowW = pillW + (locked !== undefined ? 38 : 0) + (edit ? 38 : 0) + (gear ? 38 : 0)
  // Drops once per opening, not on every size change of the card above it.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || still) return
    if (reduce) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: 200, fill: 'backwards' }); return }
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 60, fill: 'backwards', easing: 'ease-out' })
  }, [still, reduce])
  return (
    <div ref={ref} data-notchy-tabs={on ?? 'hover'} data-notchy-tabs-off={segments ? undefined : ''} data-tabs-peek={peek ? (hidden ? 'hidden' : 'shown') : undefined} className={`ny-tabs${peek ? ' pk' : ''}${hidden ? ' hid' : ''}`} style={segments ? { top } : { top, width: 167, background: 'none', boxShadow: 'none', pointerEvents: peek ? 'auto' : 'none' }}
      onPointerEnter={peek ? enter : undefined} onPointerLeave={peek ? leave : undefined}
      onFocus={peek ? (e) => { if ((e.target as HTMLElement).matches?.(':focus-visible')) setFocused(true) } : undefined} onBlur={peek ? () => setFocused(false) : undefined}>
      <style>{CSS}</style>
      {/* The row's own spot: what the pointer hovers to bring it back. The notch window counts it as a target (NotchIndicator's hit test). */}
      {peek && <div data-tabs-zone aria-hidden style={{ position: 'absolute', left: -12, top: -7, width: rowW + 24, height: 44, zIndex: -1, pointerEvents: 'auto' }} />}
      {segments && <>
      {home && <button type="button" className={`t${on === 'home' ? ' on' : ''}`} data-notchy-tab="home" data-notchy-action="tab-home" aria-label="Home" aria-current={on === 'home' ? 'page' : undefined} onClick={(e) => { e.stopPropagation(); act('tab-home') }}><House /><span>Home</span></button>}
      </>}
      {locked !== undefined && (
        // The agents notch's lock (NotchIndicator's corner lock, the owner's 2026-11-09 pick), beside the pill: the open
        // Notchy card stays through clicks elsewhere and Esc while it is on. Black like the pill so it reads as its own.
        <button type="button" data-notchy-lock={locked ? 'on' : 'off'} data-notchy-action="notch-lock" aria-pressed={locked} aria-label={locked ? 'Unlock the notch' : 'Lock the notch open'}
          onClick={(e) => { e.stopPropagation(); act('notch-lock') }}
          style={{ all: 'unset', pointerEvents: 'auto', position: 'absolute', left: 'calc(100% + 8px)', top: 0, width: 30, height: 30, borderRadius: 15, display: 'grid', placeItems: 'center', cursor: 'default',
            background: locked ? LOCK_FILL : '#000', color: locked ? '#fff' : LOCK_INK_REST, boxShadow: '0 4px 10px rgba(0,0,0,.18)', transition: 'background 160ms ease, color 160ms ease' }}>
          <svg width="10" height="12" viewBox="0 0 12 14" aria-hidden><path d="M3 6V4a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><rect x="0.5" y="6" width="11" height="7.5" rx="2" fill="currentColor" /></svg>
        </button>
      )}
      {edit && (
        // Home's Edit, beside the lock: the same 30-pt round black button; lit while Home is in edit mode.
        <button type="button" data-notchy-edit={edit.on ? 'on' : 'off'} data-home-edit-button data-notchy-action="home-edit" aria-pressed={edit.on} aria-label={edit.on ? 'Done editing Home' : 'Edit Home'}
          onClick={(e) => { e.stopPropagation(); edit.toggle() }}
          style={{ all: 'unset', pointerEvents: 'auto', position: 'absolute', left: `calc(100% + ${locked !== undefined ? 46 : 8}px)`, top: 0, width: 30, height: 30, borderRadius: 15, display: 'grid', placeItems: 'center', cursor: 'default',
            background: edit.on ? LOCK_FILL : '#000', color: edit.on ? '#fff' : LOCK_INK_REST, boxShadow: '0 4px 10px rgba(0,0,0,.18)', transition: 'background 160ms ease, color 160ms ease' }}>
          <svg width="13" height="12" viewBox="0 0 13 12" aria-hidden><path d="M1 3h11M1 9h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><circle cx="4.5" cy="3" r="2" fill="currentColor" /><circle cx="8.5" cy="9" r="2" fill="currentColor" /></svg>
        </button>
      )}
      {gear && (
        // Settings (plan Task 4): the same 30-pt round black button, after Edit; lit while Settings is open.
        <button type="button" data-notchy-gear={gear.on ? 'on' : 'off'} aria-pressed={gear.on} aria-label={gear.on ? 'Close settings' : 'Settings'}
          onClick={(e) => { e.stopPropagation(); gear.toggle() }}
          style={{ all: 'unset', pointerEvents: 'auto', position: 'absolute', left: `calc(100% + ${8 + (locked !== undefined ? 38 : 0) + (edit ? 38 : 0)}px)`, top: 0, width: 30, height: 30, borderRadius: 15, display: 'grid', placeItems: 'center', cursor: 'default',
            background: gear.on ? LOCK_FILL : '#000', color: gear.on ? '#fff' : LOCK_INK_REST, boxShadow: '0 4px 10px rgba(0,0,0,.18)', transition: 'background 160ms ease, color 160ms ease' }}>
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden><path fill="currentColor" fillRule="evenodd" d="M6.9 1h2.2l.4 1.9 1.2.5 1.6-1.1 1.6 1.6-1.1 1.6.5 1.2 1.9.4v2.2l-1.9.4-.5 1.2 1.1 1.6-1.6 1.6-1.6-1.1-1.2.5-.4 1.9H6.9l-.4-1.9-1.2-.5-1.6 1.1-1.6-1.6 1.1-1.6-.5-1.2L1 9.1V6.9l1.9-.4.5-1.2-1.1-1.6 1.6-1.6 1.6 1.1 1.2-.5zM8 5.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8z" /></svg>
        </button>
      )}
    </div>
  )
}
