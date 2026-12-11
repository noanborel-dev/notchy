// Settings, inside the notch (plan Task 4; Global Constraints: "Settings open inside the notch; no separate Settings
// window"). The gear beside the lock under Home opens it in Home's island; the house in the same row goes back. Black
// island, white type, quiet grey group names, round switches — the look of the source app's notch settings. One line per
// control, no subtext, key names in words. What it reads and writes is shared/settings-schema.ts; every click is saved
// at once (no Save button). Open at login and Quit live here too: Notchy has no Dock icon and no menu bar item. The
// small link at the very bottom opens the source code's page (shared/made-by.ts).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Island } from '../notchy/Island'
import { Frost, GLASS_UNDER, HOME_DIM, HOME_WASH, useGlass } from '../notchy/screens/MusicGlass'
import { DEFAULT_APP_SETTINGS, type AppSettings, type SettingsChange } from '../../../shared/settings-schema'
import { NOTCHY_FEATURES, NOTCHY_FEATURE_NAMES } from '../../../shared/notchy-view'
import { MADE_BY_LABEL } from '../../../shared/made-by'
import './settings.css'

const W = 440
const H = 460

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }): JSX.Element {
  return (
    <button type="button" className="row" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span>{label}</span>
      <span className={`sw${on ? ' on' : ''}`} aria-hidden><i /></span>
    </button>
  )
}

const Group = ({ name, children }: { name: string; children: ReactNode }): JSX.Element => (
  <section><h3>{name}</h3><div className="box">{children}</div></section>
)

export function SettingsScreen({ notchH, still, reduce }: { notchH: number; still: boolean; reduce: boolean }): JSX.Element {
  const glass = useGlass()
  const [s, setS] = useState<AppSettings>(DEFAULT_APP_SETTINGS)
  const [login, setLogin] = useState(false)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    window.notch?.settingsGet().then((v) => { if (live.current && v) setS(v as AppSettings) }).catch(() => undefined)
    window.notch?.openAtLogin().then((on) => { if (live.current) setLogin(on === true) }).catch(() => undefined)
    return () => { live.current = false }
  }, [])
  const change = (c: SettingsChange): void => {
    window.notch?.settingsSet(c).then((v) => { if (live.current && v) setS(v as AppSettings) }).catch(() => undefined)
  }

  return (
    <Island testId="settings" box={{ w: W, h: H, r: 40 }} still={still} reduce={reduce} shadow={glass ? GLASS_UNDER : true} notchCover glass>
      {glass && <Frost wash={HOME_WASH} dim={HOME_DIM} />}
      <div className="ny-settings" style={{ top: notchH + 10 }} onWheel={(e) => e.stopPropagation()}>
        <h2>Settings</h2>

        <Group name="In the notch">
          {NOTCHY_FEATURES.map((f) => (
            <Switch key={f} label={NOTCHY_FEATURE_NAMES[f]} on={s.features[f]} onChange={(on) => change({ kind: 'feature', feature: f, on })} />
          ))}
          <Switch label="Online lyrics" on={s.lyricsOnline} onChange={(on) => change({ kind: 'lyricsOnline', on })} />
          <Switch label="Pop-ups" on={s.popups} onChange={(on) => change({ kind: 'popups', on })} />
          <Switch label="Reduce animation" on={s.reduceAnimation} onChange={(on) => change({ kind: 'reduceAnimation', on })} />
        </Group>

        <Group name="Notchy">
          <Switch label="Open at login" on={login} onChange={(on) => { window.notch?.setOpenAtLogin(on).then((v) => { if (live.current) setLogin(v === true) }).catch(() => undefined) }} />
          <button type="button" className="row" onClick={() => window.notch?.quit()}><span>Quit Notchy</span></button>
        </Group>

        <button type="button" className="madeby" onClick={() => window.notch?.madeBy()}>{MADE_BY_LABEL}</button>
      </div>
    </Island>
  )
}
