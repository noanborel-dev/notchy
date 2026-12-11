// AirDrop for Notchy (2026-11-13). Rules and the honest-signal reasoning: shared/notchy-airdrop.ts.
// Send: macOS's own sheet through the notch add-on (notch-window.ts airDropSend). Receive: a watch on ~/Downloads
// (FSEvents through fs.watch, no polling), each new file's quarantine tag read once.
//
// The watch reads the Downloads folder, which macOS guards with a prompt (NSDownloadsFolderUsageDescription). So it
// starts only while the caller says so (`receiveOn`, wired from a user's own action or a switch), never on its own at
// launch.
import { watch, statSync, type FSWatcher } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { logError, logInfo } from '../log'
import { airDropSend, quarantineTag } from '../notch-window'
import { isAirDropArrival, isTransient, watchRetryDelay } from '../../shared/notchy-airdrop'
import type { AirDropEvent } from '../../shared/notchy-events'

type Share = (paths: string[], done: (outcome: 'sent' | 'cancelled' | 'failed') => void) => 'opened' | 'no-files' | 'unavailable'
/**
 * A test copy's sharing service (2026-11-15): e2e never opens macOS's AirDrop window or sends anything. Set from
 * index.ts's E2E hooks only; null in a real run.
 */
let fakeShare: Share | null = null
export function setAirDropFake(f: Share | null): void { fakeShare = f }

/** sharingd writes a file whole, but a large one takes a moment: wait for its size to hold. */
const SETTLE_MS = 800

export interface AirDrop {
  send(paths: string[]): void
  /** Start or stop the Downloads watch to match `receiveOn()`. */
  sync(): void
  stop(): void
}

export function createAirDrop(o: { emit: (e: AirDropEvent) => void; receiveOn: () => boolean }): AirDrop {
  let watcher: FSWatcher | null = null
  let retry: ReturnType<typeof setTimeout> | null = null
  let failures = 0
  const reported = new Set<string>()
  const pending = new Map<string, ReturnType<typeof setTimeout>>()
  const downloads = join(homedir(), 'Downloads')

  const look = (path: string, lastSize: number): void => {
    pending.delete(path)
    let size: number
    try {
      const st = statSync(path)
      if (!st.isFile()) return
      size = st.size
    } catch { return }
    if (size !== lastSize) { pending.set(path, setTimeout(() => look(path, size), SETTLE_MS)); return }
    if (reported.has(path) || !isAirDropArrival(basename(path), quarantineTag(path), Date.now())) return
    reported.add(path)
    if (reported.size > 500) reported.delete(reported.values().next().value as string)
    o.emit({ type: 'airdrop', state: 'received', name: basename(path), count: 1, path })
  }

  /** A failed watch tries again a few times (watchRetryDelay); only the last failure is reported as an error. */
  const failed = (err: unknown): void => {
    failures += 1
    const wait = watchRetryDelay(failures)
    if (wait === null) { logError('Notchy AirDrop: could not watch Downloads', err); return }
    logInfo('Notchy AirDrop: watch failed, trying again', { wait, reason: String(err).slice(0, 80) })
    retry = setTimeout(() => { retry = null; if (o.receiveOn()) start() }, wait)
    retry.unref?.()
  }

  const start = (): void => {
    if (watcher || retry) return
    try {
      watcher = watch(downloads, { persistent: false }, (_ev, file) => {
        if (!file || isTransient(String(file))) return
        const path = join(downloads, String(file))
        const t = pending.get(path)
        if (t) clearTimeout(t)
        pending.set(path, setTimeout(() => look(path, -1), SETTLE_MS))
      })
      watcher.on('error', (err) => { closeWatch(); failed(err) })
      failures = 0
      logInfo('Notchy AirDrop: watching Downloads for arrivals')
    } catch (err) {
      watcher = null
      failed(err)
    }
  }
  const closeWatch = (): void => {
    watcher?.close()
    watcher = null
  }
  const stopWatch = (): void => {
    if (retry) clearTimeout(retry)
    retry = null
    failures = 0
    closeWatch()
    for (const t of pending.values()) clearTimeout(t)
    pending.clear()
  }

  return {
    send(paths) {
      const files = paths.filter(p => typeof p === 'string' && p.startsWith('/'))
      const name = files[0] ? basename(files[0]) : ''
      const opened = (fakeShare ?? airDropSend)(files, (outcome) => o.emit({ type: 'airdrop', state: outcome, name, count: files.length }))
      o.emit({ type: 'airdrop', state: opened === 'opened' ? 'sending' : 'unavailable', name, count: files.length })
      logInfo('Notchy AirDrop: send', { result: opened, count: files.length })
    },
    sync() { if (o.receiveOn()) start(); else stopWatch() },
    stop: stopWatch,
  }
}
