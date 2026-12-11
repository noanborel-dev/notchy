import { describe, expect, it } from 'vitest'
import { cacheImage, MAX_ARTWORK } from './notchy-image-cache'

describe('the picture cache (notchy-image-cache.ts)', () => {
  it('a day of Spotify keeps only the last few covers (security review, 2026-11-12: main grew by hundreds of MB)', () => {
    const m = new Map<string, string>()
    for (let i = 0; i < 500; i++) cacheImage(m, `art:${i}`, 'x'.repeat(10))
    expect([...m.keys()]).toEqual(Array.from({ length: MAX_ARTWORK }, (_, i) => `art:${500 - MAX_ARTWORK + i}`))
  })

  it('never drops an AirPods picture to make room for artwork', () => {
    const m = new Map<string, string>()
    cacheImage(m, 'HeadphoneAssets/B788_airpod_left', 'l')
    for (let i = 0; i < 20; i++) cacheImage(m, `art:${i}`, 'a')
    expect(m.has('HeadphoneAssets/B788_airpod_left')).toBe(true)
    expect([...m.keys()].filter((k) => k.startsWith('art:'))).toHaveLength(MAX_ARTWORK)
  })

  it('a cover seen again becomes the newest, so a skip back keeps it', () => {
    const m = new Map<string, string>()
    for (const k of ['art:a', 'art:b', 'art:c', 'art:d']) cacheImage(m, k, k)
    cacheImage(m, 'art:a', 'a2')
    cacheImage(m, 'art:e', 'e')
    expect([...m.keys()]).toEqual(['art:c', 'art:d', 'art:a', 'art:e'])
    expect(m.get('art:a')).toBe('a2')
  })
})
