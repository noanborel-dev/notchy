// Accessibility, on its own screen with one short line of why. It is given in System Settings, so the screen checks
// every second until it is on. Never stuck: Skip is always there, and once asked the screen offers the Privacy pane.
import { useEffect, useState } from 'react'
import { Notchy } from '../avatar/Notchy'
import { api, preview } from './preview-api'

export function PermissionScreen({ onNext }: { onNext: () => void }) {
  const [granted, setGranted] = useState(false)
  const [asked, setAsked] = useState(preview.get('asked') === '1')

  useEffect(() => {
    const check = (): void => { void api().onb.permissions().then((p) => { if (p) setGranted(p.ax) }).catch(() => undefined) }
    check()
    const t = setInterval(check, 1000)
    return () => clearInterval(t)
  }, [])

  const ask = (): void => {
    void api().onb.askAx().then((p) => { if (p) setGranted(p.ax); setAsked(true) }).catch(() => setAsked(true))
  }

  return (
    <section className="screen">
      <Notchy size={110} pose={granted ? 'dance' : 'idle'} />
      <h1>{granted ? 'All set.' : 'One switch.'}</h1>
      {!granted && <p className="why">So Notchy can show your volume and close when you click away.</p>}
      {granted
        ? <button className="primary" onClick={onNext}>Done</button>
        : <>
            {asked
              ? <button className="primary" onClick={() => { void api().onb.openSettings().catch(() => undefined) }}>Open System Settings</button>
              : <button className="primary" onClick={ask}>Allow Accessibility</button>}
            <button className="quiet" onClick={onNext}>Skip</button>
          </>}
    </section>
  )
}
