// Headless screenshots of the real notch page for the README and the site (scripts/shots/shoot.sh).
// Stands in for the preload: hands the page one fake scenario from the URL, ?s=<screen>&st=<state>.
import { fakeView } from '../../src/shared/notchy-fake'
import { encodeNotchyView, type NotchyScreen } from '../../src/shared/notchy-view'

const q = new URLSearchParams(location.search)
const view = fakeView((q.get('s') ?? 'home') as NotchyScreen, q.get('st') ?? 'everything')
const later = (fn: () => void): void => { setTimeout(fn, 50) }
;(window as unknown as { notch: unknown }).notch = {
  onState: (fn: (s: string) => void) => later(() => fn(view ? encodeNotchyView(view) : 'idle')),
  onGeometry: (fn: (g: unknown) => void) => later(() => fn({ notch: { width: 185, height: 32 }, pillTop: null })),
  onPrefs: (fn: (p: unknown) => void) => later(() => fn({ tabsPill: true })),
  onLive: () => {},
  action: () => {}, pointer: () => {}, bandClick: () => {}, keys: () => {}, drop: () => {}, madeBy: () => {}, quit: () => {},
  settingsGet: async () => ({}), settingsSet: async () => ({}), openAtLogin: async () => false, setOpenAtLogin: async () => false,
  onb: {},
}
