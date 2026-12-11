// One supervised child process that speaks JSON lines (2026-11-12): native/notchy-kit, and the now-playing adapter's
// stream. Restart policy and line splitting are shared/notchy-supervise.ts (tested). Not a polling loop: it waits
// for stdout and for the child to exit.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { logError, logInfo } from '../log'
import { afterDeath, splitLines, EMPTY_LINE_BUFFER, FRESH_SUPERVISION, type LineBuffer, type Supervision } from '../../shared/notchy-supervise'

export interface Supervised {
  /** Write one line to stdin; dropped while the child is down. */
  write(line: string): void
  /** Stop for good (quit). */
  stop(): void
  /** After a give-up: try again now (wake from sleep). */
  revive(): void
  running(): boolean
}

export function supervise(o: {
  name: string
  command: string
  args: string[]
  onLine: (line: string) => void
  /** Each fresh start, after the spawn (to resend state the child forgot). */
  onStart?: () => void
  /** Gave up after repeated deaths. */
  onGiveUp?: () => void
  /** The child is down (each death, before any restart): release what only a live child could serve. */
  onDown?: () => void
}): Supervised {
  let child: ChildProcessWithoutNullStreams | null = null
  let sup: Supervision = FRESH_SUPERVISION
  let buf: LineBuffer = EMPTY_LINE_BUFFER
  let startedAt = 0
  let stopped = false
  let gaveUp = false
  let timer: ReturnType<typeof setTimeout> | null = null

  const start = (): void => {
    timer = null
    if (stopped) return
    buf = EMPTY_LINE_BUFFER
    startedAt = Date.now()
    let c: ChildProcessWithoutNullStreams
    try {
      c = spawn(o.command, o.args, { stdio: ['pipe', 'pipe', 'pipe'] })
    } catch (err) {
      logError(`Notchy: ${o.name} could not start`, err)
      died(null)
      return
    }
    child = c
    c.stdout.setEncoding('utf8')
    c.stdout.on('data', (chunk: string) => {
      const r = splitLines(buf, chunk)
      buf = r.buffer
      if (r.dropped) logInfo(`Notchy: ${o.name} dropped an oversized line`, { dropped: r.dropped })
      for (const l of r.lines) {
        try { o.onLine(l) } catch (err) { logError(`Notchy: ${o.name} line handler threw`, err) }
      }
    })
    let said = ''
    c.stderr.setEncoding('utf8')
    c.stderr.on('data', (s: string) => { said = (said + s).slice(-400) })
    // A write after the child died is an EPIPE on stdin: never a crash of main.
    c.stdin.on('error', () => {})
    c.on('error', (err) => logError(`Notchy: ${o.name} error`, err))
    c.on('exit', (code, signal) => {
      if (child !== c) return
      child = null
      // Close our end of its stdin now, so a watcher reading it (now-playing.ts STREAM_WATCHER) ends with it.
      try { c.stdin.destroy() } catch { /* already gone */ }
      if (stopped) return
      logInfo(`Notchy: ${o.name} exited`, { code, signal, said: said.trim().slice(-200) })
      died(code)
    })
    o.onStart?.()
  }

  const died = (_code: number | null): void => {
    try { o.onDown?.() } catch (err) { logError(`Notchy: ${o.name} onDown threw`, err) }
    const r = afterDeath(sup, startedAt, Date.now())
    sup = r.next
    if (r.restartInMs === null) {
      gaveUp = true
      logInfo(`Notchy: ${o.name} keeps dying — left down until wake or next launch`, { deaths: sup.deaths.length })
      o.onGiveUp?.()
      return
    }
    timer = setTimeout(start, r.restartInMs)
  }

  start()
  return {
    write(line) {
      if (child && !child.stdin.destroyed) child.stdin.write(line)
    },
    stop() {
      stopped = true
      if (timer) clearTimeout(timer)
      timer = null
      const c = child
      child = null
      if (c) { c.stdin.end(); c.kill() }
    },
    revive() {
      if (stopped || !gaveUp) return
      gaveUp = false
      sup = FRESH_SUPERVISION
      start()
    },
    running: () => child !== null,
  }
}
