// The notch page: Notchy's island (notchy/NotchyStage.tsx) under the hardware notch, or floating under the menu bar on
// a display without one. Main decides what shows (shared/notchy-painter.ts) and sends it as one state string; this page
// only draws it and sends the user's clicks back. The window lets every click through except over what is drawn here.
import { useCallback, useEffect, useRef, useState } from 'react'
import { NotchyStage } from './notchy/NotchyStage'
import type { NotchyAction } from './notchy/types'
import { decodeNotchyView, type NotchyView } from '../../shared/notchy-view'
import { NotchyBubbles } from './notchy/NotchyBubbles'
import { NO_LIVE, notchyBubbles, type NotchyLive } from '../../shared/notchy-bubbles'

interface Geometry { notch: { width: number; height: number }; pillTop: number | null }
const NO_NOTCH: Geometry = { notch: { width: 185, height: 32 }, pillTop: null }

export function NotchApp(): JSX.Element {
  const [view, setView] = useState<NotchyView | null>(null)
  const [geo, setGeo] = useState<Geometry>(NO_NOTCH)
  const [tabsPill, setTabsPill] = useState(true)
  const [live, setLive] = useState<NotchyLive>(NO_LIVE)
  const bubbles = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const band = useRef<HTMLDivElement>(null)
  const onNotch = useRef(false)

  useEffect(() => {
    window.notch?.onState((s) => setView(s === 'idle' ? null : decodeNotchyView(s)))
    window.notch?.onGeometry((g) => setGeo(g))
    window.notch?.onPrefs((p) => setTabsPill(p.tabsPill))
    window.notch?.onLive((l) => setLive(l as NotchyLive))
  }, [])

  // The window ignores the mouse except over the band or the island: told on every move (forwarded while ignored).
  useEffect(() => {
    const move = (e: MouseEvent): void => {
      const el = document.elementFromPoint(e.clientX, e.clientY)
      const hit = !!el && el !== document.body && el !== document.documentElement && el.id !== 'root'
        && (!!band.current?.contains(el) || !!stage.current?.contains(el) || !!bubbles.current?.contains(el))
      if (hit !== onNotch.current) { onNotch.current = hit; window.notch?.pointer(hit) }
    }
    window.addEventListener('mousemove', move)
    return () => window.removeEventListener('mousemove', move)
  }, [])

  const act = useCallback((action: NotchyAction, index?: number, text?: string) => {
    window.notch?.action({ action, ...(index !== undefined ? { index } : {}), ...(text !== undefined ? { text } : {}) })
  }, [])

  // The island's sides, or the bare notch's when nothing is open: the bubbles sit just outside them.
  const anchor = useCallback((): { left: number; right: number } | null => {
    const el = (stage.current?.firstElementChild as HTMLElement | null) ?? band.current
    if (!el) return null
    const r = el.getBoundingClientRect()
    return r.width > 0 ? { left: r.left, right: r.right } : null
  }, [])

  const bandTop = geo.pillTop ?? 0
  return (
    <div
      style={{ position: 'fixed', inset: 0 }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); window.notch?.drop(Array.from(e.dataTransfer.files)) }}
    >
      {/* The bare notch: a click opens Home. */}
      <div
        ref={band}
        data-notch-band=""
        onClick={() => window.notch?.bandClick()}
        style={{ position: 'absolute', top: bandTop, left: '50%', transform: 'translateX(-50%)', width: geo.notch.width, height: geo.notch.height, cursor: 'default' }}
      />
      <NotchyStage ref={stage} view={view} notch={geo.notch} act={act} pillTop={geo.pillTop} tabsPill={tabsPill} />
      {/* The side bubbles: a running focus or timer on the left, the song on the right (shared/notchy-bubbles.ts). */}
      <div ref={bubbles}>
        <NotchyBubbles
          bubbles={notchyBubbles({ live, showing: view?.screen ?? null, state: view ? 'notchy' : 'idle' })}
          live={live}
          pillTop={geo.pillTop}
          bandHeight={geo.notch.height}
          anchor={anchor}
          track={view ? `${view.screen}.${view.state}` : '-'}
          act={act}
        />
      </div>
    </div>
  )
}
