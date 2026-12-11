import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('node-global-key-listener', () => ({
  GlobalKeyboardListener: class {
    constructor(_o: unknown) {}
    addListener() { return Promise.resolve() }
    kill() {}
  },
}))

import { handleEvent, onHudKey, onPointer, setHudKeys, startInputWatch, stopInputWatch } from './input-watch'

describe('input watch', () => {
  const pointer = vi.fn()
  const hud = vi.fn()
  beforeEach(() => { pointer.mockReset(); hud.mockReset(); onPointer(pointer); onHudKey(hud); startInputWatch() })
  afterEach(() => { stopInputWatch(); setHudKeys([]) })

  it('tells a click, and nothing about ordinary keys', () => {
    handleEvent({ name: 'MOUSE LEFT', state: 'DOWN' } as never)
    handleEvent({ name: 'A', state: 'DOWN' } as never)
    handleEvent({ name: 'LEFT CTRL', state: 'DOWN' } as never)
    expect(pointer).toHaveBeenCalledTimes(1)
    expect(hud).not.toHaveBeenCalled()
  })

  it('passes on only the media keys main named, with Shift+Option as the fine step', () => {
    setHudKeys([0, 1])
    handleEvent({ state: 'DOWN', vKey: 0x10000 + 0 } as never)
    handleEvent({ state: 'DOWN', vKey: 0x10000 + 2 } as never)
    handleEvent({ name: 'LEFT SHIFT', state: 'DOWN' } as never)
    handleEvent({ name: 'LEFT ALT', state: 'DOWN' } as never)
    handleEvent({ state: 'DOWN', vKey: 0x10000 + 1 } as never)
    expect(hud.mock.calls).toEqual([[0x10000, false], [0x10001, true]])
  })
})
