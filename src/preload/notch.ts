// The notch page's only door to main: the Notchy view to draw, and the user's clicks back. Nothing else is exposed.
import { contextBridge, ipcRenderer, webUtils } from 'electron'

type Perms = { ax: boolean }

const api = {
  onState: (fn: (state: string) => void): void => { ipcRenderer.on('notch:state', (_e, s: unknown) => { if (typeof s === 'string') fn(s) }) },
  onGeometry: (fn: (g: { notch: { width: number; height: number }; pillTop: number | null }) => void): void => { ipcRenderer.on('notch:geometry', (_e, g) => fn(g)) },
  onPrefs: (fn: (p: { tabsPill: boolean }) => void): void => { ipcRenderer.on('notch:prefs', (_e, p) => fn(p)) },
  onLive: (fn: (l: unknown) => void): void => { ipcRenderer.on('notch:live', (_e, l) => fn(l)) },
  action: (a: { action: string; index?: number; text?: string }): void => ipcRenderer.send('notch:action', a),
  pointer: (on: boolean): void => ipcRenderer.send('notch:pointer', on),
  bandClick: (): void => ipcRenderer.send('notch:band-click'),
  /** Home's Today field needs the keyboard: the panel takes key focus only while it is being typed in. */
  keys: (on: boolean): void => ipcRenderer.send('notch:keys', on),
  /** Settings in the notch (shared/settings-schema.ts): read, change one thing, open the source code's page. */
  settingsGet: (): Promise<unknown> => ipcRenderer.invoke('settings:get'),
  settingsSet: (change: unknown): Promise<unknown> => ipcRenderer.invoke('settings:set', change),
  madeBy: (): void => ipcRenderer.send('settings:made-by'),
  openAtLogin: (): Promise<boolean> => ipcRenderer.invoke('app:open-at-login'),
  setOpenAtLogin: (on: boolean): Promise<boolean> => ipcRenderer.invoke('app:set-open-at-login', on === true),
  quit: (): void => ipcRenderer.send('app:quit'),
  /** The first-launch window (main/onboarding.ts). */
  onb: {
    permissions: (): Promise<Perms | null> => ipcRenderer.invoke('onb:permissions'),
    askAx: (): Promise<Perms | null> => ipcRenderer.invoke('onb:ask-ax'),
    openSettings: (): Promise<void> => ipcRenderer.invoke('onb:open-settings'),
    spotify: (op: 'running' | 'play' | 'pause'): Promise<boolean> => ipcRenderer.invoke('onb:spotify', op),
    finish: (): void => ipcRenderer.send('onb:finish'),
  },
  drop: (files: File[]): void => ipcRenderer.send('notch:drop', files.map((f) => webUtils.getPathForFile(f)).filter(Boolean)),
}

export type NotchApi = typeof api
contextBridge.exposeInMainWorld('notch', api)
