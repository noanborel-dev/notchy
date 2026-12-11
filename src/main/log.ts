import { app } from 'electron'
import { appendFileSync, mkdirSync } from 'fs'
import { join } from 'path'
import { redact, redactString } from './redact'

// Persistent log in userData so users (and we) can inspect failures after
// the fact without keeping a terminal open. Kept append-only and small.
const LOG_PATH = (() => {
  const dir = app.getPath('userData')
  mkdirSync(dir, { recursive: true })
  return join(dir, 'notchy.log')
})()

// A write to a dead terminal fails LATER, as an 'error' event on the stream, which the try/catch below can never see, and
// with no listener Electron shows "A JavaScript error occurred in the main process" (owner, 2026-11-02: "write EIO" at
// logError, the terminal that ran the dev build having died under it; reproduced with node on a closed pty). The log file
// is the record, so a stream error is dropped.
for (const stream of [process.stdout, process.stderr]) stream.on('error', () => {})

function fmt(level: string, msg: string, data?: unknown): string {
  const stamp = new Date().toISOString()
  const extra = data ? ` ${safeStringify(data)}` : ''
  return `${stamp} [${level}] ${redactString(msg)}${extra}\n`
}

// Everything here goes through redact() first. The log file is shared
// with us by users when something breaks, so it is effectively public;
// see src/main/redact.ts for why both nets are needed.
function safeStringify(v: unknown): string {
  if (v instanceof Error) {
    // An SDK error's message often quotes the failing request, so the
    // message needs scrubbing as much as any structured payload does.
    return JSON.stringify(redact({ message: v.message, stack: v.stack }))
  }
  try {
    return JSON.stringify(redact(v))
  } catch {
    return redactString(String(v))
  }
}

export function logInfo(msg: string, data?: unknown): void {
  const line = fmt('INFO', msg, data)
  // Guard against a write that throws at once. One that fails later is the listener's above.
  try { process.stdout.write(line) } catch { /* best-effort */ }
  try { appendFileSync(LOG_PATH, line) } catch { /* best-effort */ }
}

// Where a logged error goes besides the file (2026-10-14): the error
// report to `app_errors`, installed by telemetry-upload.ts at startup.
// A sink so this file stays free of the network.
let errorSink: ((msg: string, err: unknown) => void) | null = null
export function setLogErrorSink(fn: (msg: string, err: unknown) => void): void { errorSink = fn }

export function logError(msg: string, err: unknown): void {
  const line = fmt('ERROR', msg, err)
  try { process.stderr.write(line) } catch { /* best-effort */ }
  try { appendFileSync(LOG_PATH, line) } catch { /* best-effort */ }
  try { errorSink?.(msg, err) } catch { /* never let reporting break logging */ }
}

export function getLogPath(): string {
  return LOG_PATH
}
