// What the notch's Settings page shows and changes: one switch per notch feature, pop-ups, reduce animation and online
// lyrics.
// Reads the stored settings file (main/settings-store.ts) safely and turns one click into the patch that file takes —
// a feature switch rewrites only `notchy.features`, every other notch setting (Today list, Home order) is kept.
// Keep awake is not here: cut (owner, 2026-11-30). PURE. settings-schema.test.ts.
import { LYRICS_ONLINE_DEFAULT } from './lyrics-online'
import { DEFAULT_NOTCHY_SETTINGS, NOTCHY_FEATURES, readNotchySettings, type NotchyFeature } from './notchy-view'

export interface AppSettings {
  features: Record<NotchyFeature, boolean>
  popups: boolean
  reduceAnimation: boolean
  lyricsOnline: boolean
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  features: { ...DEFAULT_NOTCHY_SETTINGS.features },
  popups: DEFAULT_NOTCHY_SETTINGS.popups,
  reduceAnimation: DEFAULT_NOTCHY_SETTINGS.reduceAnimation,
  lyricsOnline: LYRICS_ONLINE_DEFAULT,
}

export type SettingsChange =
  | { kind: 'feature'; feature: NotchyFeature; on: boolean }
  | { kind: 'popups' | 'reduceAnimation' | 'lyricsOnline'; on: boolean }

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

/** The stored settings file, read for the page. Unknown or bad values fall back to the defaults. */
export function readAppSettings(stored: unknown): AppSettings {
  const s = obj(stored)
  const n = readNotchySettings(s.notchy)
  return {
    features: n.features,
    popups: n.popups,
    reduceAnimation: n.reduceAnimation,
    lyricsOnline: typeof s.lyricsOnline === 'boolean' ? s.lyricsOnline : LYRICS_ONLINE_DEFAULT,
  }
}

/** One click → the top-level patch for the settings file ({} when the change is not valid). */
export function applySettingsChange(stored: unknown, c: SettingsChange): Record<string, unknown> {
  const s = obj(stored)
  const notchy = obj(s.notchy)
  switch (c.kind) {
    case 'feature':
      if (!NOTCHY_FEATURES.includes(c.feature) || typeof c.on !== 'boolean') return {}
      return { notchy: { ...notchy, features: { ...obj(notchy.features), [c.feature]: c.on } } }
    case 'popups':
    case 'reduceAnimation':
      if (typeof c.on !== 'boolean') return {}
      return { notchy: { ...notchy, [c.kind]: c.on } }
    case 'lyricsOnline':
      return typeof c.on === 'boolean' ? { lyricsOnline: c.on } : {}
    default:
      return {}
  }
}
