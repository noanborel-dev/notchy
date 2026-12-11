// The music mockup's animated waveform (music.html wave()/setBars): rounded bars, right-aligned, that move while music
// plays. Stylised — never real audio (spec §2 anti-goals). Still when paused, under Reduce animation, or `still`.
import { useEffect, useId, useRef } from 'react'

export function Wave(p: { className: string; w: number; h: number; bw: number; pitch: number; heights: number[]; colour: string; grad?: boolean; moving: boolean }): JSX.Element {
  const ref = useRef<SVGSVGElement>(null)
  const id = 'wg' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const n = p.heights.length
  useEffect(() => {
    const bars = Array.from(ref.current?.querySelectorAll('rect') ?? [])
    const set = (t: number): void => bars.forEach((r, i) => {
      const base = p.heights[i]
      const h = !p.moving ? base : Math.max(2, Math.min(p.h, base * (0.72 + 0.42 * Math.sin(t * (4.3 + i * 1.7) + i * 1.3) * Math.sin(t * 1.9 + i))))
      r.setAttribute('height', h.toFixed(2))
      r.setAttribute('y', ((p.h - h) / 2).toFixed(2))
    })
    set(0)
    if (!p.moving) return
    const t0 = performance.now()
    let raf = requestAnimationFrame(function tick(now) { set((now - t0) / 1000); raf = requestAnimationFrame(tick) })
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.moving, p.h, p.heights.join(',')])
  return (
    <svg ref={ref} className={p.className} viewBox={`0 0 ${p.w} ${p.h}`}>
      {p.grad && (
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--tint-dim)" /><stop offset=".5" stopColor={p.colour} /><stop offset="1" stopColor="var(--tint-dim)" /></linearGradient></defs>
      )}
      {p.heights.map((h, i) => {
        const x = p.w - (n - i) * p.pitch + (p.pitch - p.bw)
        return <rect key={i} x={x.toFixed(2)} width={p.bw} rx={p.bw / 2} height={h} y={(p.h - h) / 2} fill={p.grad ? `url(#${id})` : p.colour} />
      })}
    </svg>
  )
}
