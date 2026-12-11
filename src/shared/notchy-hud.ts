// Notchy's volume and brightness HUD (2026-11-12): what a held-back key does, and the meter's segments. Spec §2.4
// ("one row, device glyph + 16-step meter") and §3B ("Keys").
//
// The key helper (native/key-server) holds back the volume and brightness keys only while Settings → Notchy →
// "Replace Apple's volume pop-up" is on, and only the kinds main names (hudKeyTypes): volume only while the output can
// be set, brightness only while the built-in display is there. Off, or for anything else, Apple's own HUD shows as
// today. The keys are never stored or sent; main turns each into one setVolume / setMuted / setBrightness for
// native/notchy-kit and the HUD draws the result the helper reports back.
//
// THE STEPS ARE APPLE'S: 16 per full scale, and with Shift+Option held a quarter step (64 per full scale). A key
// moves to the next mark on that grid, so 0.47 + one step lands on 0.5, as macOS does. Any volume key unmutes
// (macOS does too); the mute key toggles.
//
// PURE: notchy-hud.test.ts.

import type { HudKey } from './notchy-events'

export const HUD_STEPS = 16
export const HUD_FINE_STEPS = 64

/** NX_KEYTYPE_* in IOKit's ev_keymap.h: what the key helper reports as 0x10000 + type. */
export const NX_KEYTYPE = {
  SOUND_UP: 0,
  SOUND_DOWN: 1,
  BRIGHTNESS_UP: 2,
  BRIGHTNESS_DOWN: 3,
  MUTE: 7,
} as const

/** The key helper's code for a media key (native/key-server/MacKeyServer.swift MEDIA_KEY_BASE). */
export const MEDIA_KEY_BASE = 0x10000

/** A media key code from the helper → the HUD key it is, or null for any other media key (play, keyboard light…). */
export function hudKeyFromCode(code: number): HudKey | null {
  switch (code - MEDIA_KEY_BASE) {
    case NX_KEYTYPE.SOUND_UP: return 'volumeUp'
    case NX_KEYTYPE.SOUND_DOWN: return 'volumeDown'
    case NX_KEYTYPE.MUTE: return 'mute'
    case NX_KEYTYPE.BRIGHTNESS_UP: return 'brightnessUp'
    case NX_KEYTYPE.BRIGHTNESS_DOWN: return 'brightnessDown'
    default: return null
  }
}

/**
 * The key types the helper holds back right now, for its "HUD,<types>" line. Empty when the switch is off. Volume
 * only while the output can be set (an HDMI output without volume keeps Apple's own handling); brightness only while
 * the built-in display is there (on an external display Apple's HUD shows, as the spec asks).
 */
export function hudKeyTypes(f: { on: boolean; volumeSettable: boolean; brightnessAvailable: boolean }): number[] {
  if (!f.on) return []
  const out: number[] = []
  if (f.volumeSettable) out.push(NX_KEYTYPE.SOUND_UP, NX_KEYTYPE.SOUND_DOWN, NX_KEYTYPE.MUTE)
  if (f.brightnessAvailable) out.push(NX_KEYTYPE.BRIGHTNESS_UP, NX_KEYTYPE.BRIGHTNESS_DOWN)
  return out
}

/** One step from `level` on Apple's grid. A level between marks moves to the next mark in that direction. */
export function stepLevel(level: number, dir: 1 | -1, fine: boolean): number {
  const steps = fine ? HUD_FINE_STEPS : HUD_STEPS
  const raw = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0)) * steps
  // A level within a quarter step of a mark IS that mark. Hardware stores near, not exactly: the owner's Studio Display
  // keeps 0.25 as 0.2539525 (measured 2026-11-13), 0.06 of a step above; with the old hundredth-of-a-step tolerance
  // "down" from there computed 0.25 again, the display stored 0.2539 again, and the volume stuck one step down.
  const near = Math.round(raw)
  const at = Math.abs(raw - near) < 0.25 ? near : raw
  const next = dir > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1
  return Math.min(steps, Math.max(0, next)) / steps
}

export type HudAction =
  | { cmd: 'setVolume'; level: number }
  | { cmd: 'setMuted'; muted: boolean }
  | { cmd: 'setBrightness'; level: number }

/** What one held-back key does, from the last volume and brightness the helper reported. Empty when it can do nothing. */
export function hudAction(
  key: HudKey,
  fine: boolean,
  now: { volume: number; muted: boolean; brightness: number | null },
): HudAction[] {
  switch (key) {
    case 'mute': return [{ cmd: 'setMuted', muted: !now.muted }]
    case 'volumeUp':
    case 'volumeDown': {
      const level = stepLevel(now.volume, key === 'volumeUp' ? 1 : -1, fine)
      return now.muted ? [{ cmd: 'setMuted', muted: false }, { cmd: 'setVolume', level }] : [{ cmd: 'setVolume', level }]
    }
    case 'brightnessUp':
    case 'brightnessDown':
      return now.brightness === null ? [] : [{ cmd: 'setBrightness', level: stepLevel(now.brightness, key === 'brightnessUp' ? 1 : -1, fine) }]
  }
}

/** The meter: 16 segments, each 0–1 full (a quarter step fills a quarter of one). Muted reads as empty. */
export function meterSegments(level: number, muted = false): number[] {
  const v = muted ? 0 : Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0)) * HUD_STEPS
  return Array.from({ length: HUD_STEPS }, (_, i) => Math.round(Math.min(1, Math.max(0, v - i)) * 4) / 4)
}
