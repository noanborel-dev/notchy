// THIRD_PARTY_LICENSES.md ships inside the app (electron-builder.yml extraResources). The vendored adapter is BSD
// 3-Clause and the AirPods renders are CC BY 4.0: both need their credit wherever the app goes.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(__dirname, '..')
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8')

describe('THIRD_PARTY_LICENSES.md', () => {
  const file = read('THIRD_PARTY_LICENSES.md')
  it('carries the licences that need a credit', () => {
    expect(file).toContain('BSD 3-Clause')
    expect(file).toContain(read('native/notchy-kit/vendor/mediaremote-adapter/VERSION').match(/[0-9a-f]{40}/)![0])
    expect(file).toContain('CC BY 4.0')
    expect(file).toContain('polyman Studio')
    expect(file).toContain('Mr.Philin')
  })
  it('is shipped inside the app', () => {
    expect(read('electron-builder.yml')).toMatch(/- from: THIRD_PARTY_LICENSES\.md\s+to: THIRD_PARTY_LICENSES\.md/)
  })
})
