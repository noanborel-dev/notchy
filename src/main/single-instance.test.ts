import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEV_TAKEOVER, yieldsToDevBuild } from './single-instance'

// Owner, 2026-09-30: "it seems to be using whatever I had last copied and
// it always pastes it in the prompt". Two Notchy processes — `npm run dev`
// and an installed copy launched at 01:13:54 — both answered the press:
//   01:14:21.596 Hands-free: recording until the next press {"sessionId":1}
//   01:14:21.597 Hands-free: recording until the next press {"sessionId":14}
// The installed copy could start because the dev build never took the lock.
describe('one Notchy, the dev build included', () => {
  it('an installed copy yields to a dev build that asks', () => {
    expect(yieldsToDevBuild(DEV_TAKEOVER, true)).toBe(true)
  })

  it('a dev build never yields — it could be the one the owner is dictating from', () => {
    expect(yieldsToDevBuild(DEV_TAKEOVER, false)).toBe(false)
  })

  it('an ordinary second launch is not a takeover', () => {
    // Electron passes {} when the second copy sent no additionalData.
    for (const data of [undefined, null, {}, { notchyDevTakeover: true }, 'x', 1]) {
      expect(yieldsToDevBuild(data, true)).toBe(false)
    }
  })

  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const INDEX = strip(readFileSync(join(__dirname, 'index.ts'), 'utf8'))

  it('the dev build asks for the lock, with the takeover flag', () => {
    expect(INDEX).toContain('app.requestSingleInstanceLock(DEV_TAKEOVER)')
    // The packaged-only lock is what let two copies run.
    expect(INDEX).not.toContain('!app.isPackaged || app.requestSingleInstanceLock()')
  })

})

