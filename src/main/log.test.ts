// 2026-11-02, owner: a dialog "A JavaScript error occurred in the main process… write EIO… at logError" after the terminal
// that ran the dev build died. The failure arrives as an 'error' event, so the try/catch around write() never sees it.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'notchy-log-'))
vi.mock('electron', () => ({ app: { getPath: () => dir } }))

describe('a dead stdout or stderr', () => {
  it('an error on either stream raises nothing, and the log file still gets the line', async () => {
    const { logError, logInfo, getLogPath } = await import('./log')
    const eio = Object.assign(new Error('write EIO'), { code: 'EIO' })
    expect(() => process.stderr.emit('error', eio)).not.toThrow()
    expect(() => process.stdout.emit('error', eio)).not.toThrow()
    logError('Notch renderer gone', { reason: 'killed' })
    logInfo('still logging')
    const log = readFileSync(getLogPath(), 'utf8')
    expect(log).toContain('Notch renderer gone')
    expect(log).toContain('still logging')
  })
})
