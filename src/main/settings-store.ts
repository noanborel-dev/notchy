// Notchy's settings on the Mac: one JSON file in userData, read once, written on each change. Nothing leaves the Mac.
// What the notch's Settings page reads and writes is shared/settings-schema.ts (readAppSettings, applySettingsChange).
import { app } from 'electron'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'

export interface Settings {
  /** The toolkit's own settings, read through shared/notchy-view.ts readNotchySettings (never trusted raw). */
  notchy?: unknown
  /** The user has sent something with AirDrop once: only then is Downloads watched for arrivals. */
  notchyAirDropUsed?: boolean
  /** Do Not Disturb: pop-ups wait (meeting mode turns it on). */
  dnd?: boolean
  /** Look songs up on lrclib.net for lyrics. On when unset (owner, 2026-11-30; shared/lyrics-online.ts); false sends nothing. */
  lyricsOnline?: boolean
  /** The first-launch walk is done (main/onboarding.ts); unset shows it at launch. */
  onboarded?: boolean
}

let cache: Settings | null = null

function file(): string { return join(app.getPath('userData'), 'settings.json') }

export function getSettings(): Settings {
  if (cache) return cache
  try {
    const raw = JSON.parse(readFileSync(file(), 'utf8')) as unknown
    cache = raw && typeof raw === 'object' ? (raw as Settings) : {}
  } catch {
    cache = {}
  }
  return cache
}

export function setSettings(patch: Partial<Settings>): void {
  cache = { ...getSettings(), ...patch }
  try {
    mkdirSync(dirname(file()), { recursive: true })
    writeFileSync(file(), JSON.stringify(cache, null, 2))
  } catch {
    // A failed write keeps the change for this run; the next one retries the whole file.
  }
}
