import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ONE_GLASS, savedGlassView, DEFAULT_GLASS_TONE, DEFAULT_GLASS_VIEW, GLASS_TONES, GLASS_VIEWS, GLASS_VIEW_IDS, GLASS_VIEW_WORDS, glassToneOf, glassViewPlan, glassWash, nativeGlassViewOf } from './notch-glass-view'

// 2026-11-13 (owner, after the forced-dark glass read as an opaque slab over a white page: "let me toggle it in the
// settings for now, and I'll let you know which one to keep"): five views, Light the default; the Notchy session keys
// its own wash and dim on the ids.
describe('the glass view (Settings → Notch, "Glass")', () => {
  it('five ids, lightest first, Light the default; anything unknown reads as the default', () => {
    expect(GLASS_VIEW_IDS).toEqual(['light-clear', 'light', 'clear', 'dark-blur', 'dark'])
    expect(GLASS_VIEWS).toBe(GLASS_VIEW_IDS)
    expect(DEFAULT_GLASS_VIEW).toBe('light')
    expect(nativeGlassViewOf(undefined)).toBe('light')
    expect(nativeGlassViewOf('apple')).toBe('light')
    for (const id of GLASS_VIEW_IDS) expect(nativeGlassViewOf(id)).toBe(id)
    expect(GLASS_VIEW_WORDS).toEqual({ 'light-clear': 'Clearest', light: 'Light', clear: 'Smoky', 'dark-blur': 'Dark blur', dark: 'Dark' })
  })
  it("Clearest: Apple's glass on the Mac's own appearance, no wash, no dim", () => {
    expect(glassViewPlan('light-clear', 'NSGlassEffectView')).toEqual({ body: 'transparent', layers: true, tone: 'clearest', shapes: true, native: { material: -1, alpha: 1, appearance: 2 } })
  })
  it("Light (the default): Apple's glass on the Mac's own appearance under a faint wash", () => {
    expect(glassViewPlan('light', 'NSGlassEffectView')).toEqual({ body: 'transparent', layers: true, tone: 'light', shapes: true, native: { material: -1, alpha: 1, appearance: 2 } })
    expect(glassViewPlan('light', 'NSVisualEffectView')).toEqual({ body: 'transparent', layers: true, tone: 'light', shapes: true, native: { material: -1, alpha: 1, appearance: 2 } })
  })
  it("Liquid glass (e41c6871's look, kept to compare): Apple's glass forced dark under Notchy's frost", () => {
    expect(glassViewPlan('clear', 'NSGlassEffectView')).toEqual({ body: 'transparent', layers: true, tone: 'frost', shapes: true, native: { material: -1, alpha: 1, appearance: 0 } })
  })
  it("Dark blur: the heavy neutral macOS blur, dark, under Notchy's frost, shaped to the body", () => {
    expect(glassViewPlan('dark-blur', 'NSGlassEffectView')).toEqual({ body: 'transparent', layers: true, tone: 'frost', shapes: true, native: { material: 21, alpha: 1, appearance: 0 } })
  })
  it('Dark: a black body under the frost, the native view hidden, no shapes — nothing behind reads through', () => {
    expect(glassViewPlan('dark', 'NSGlassEffectView')).toEqual({ body: 'black', layers: true, tone: 'frost', shapes: false, native: 'hide' })
  })
  it('without the add-on every view is Dark', () => {
    for (const v of GLASS_VIEW_IDS) expect(glassViewPlan(v, 'none')).toEqual({ body: 'black', layers: true, tone: 'frost', shapes: false, native: 'hide' })
  })
  // 2026-11-13 (owner on the 'clear' view: "the liquid glass i have on mine is only working some times and then the
  // other it is just frosted"). Read first: NSGlassEffectView has no state / active property (the SDK header: contentView,
  // cornerRadius, tintColor, style), Reduce transparency is off, the appearance never changed, his log shows no glass-view
  // flip between his shots, and his three shots (glass over the wallpaper, a slab over white, near-black over dark) are
  // the frost over flat backgrounds — real glass has nothing to bend there. The one thing in OUR code that can take the
  // glass away under a still card: the body's tracker hid the shared native view whenever its deps changed while a Notchy
  // card was up, and Notchy's tracker (box unchanged) never re-sent. Now the body never hides while Notchy owns the
  // glass, and Notchy re-sends its box once a second.
  // The Notchy session (2026-11-13): its cards are gated on glassPlan.shapes and it maps its own wash and dim by these
  // exact id strings — 'light' and 'light-clear' must send shapes to the native view, and the ids must not move.
  it("'light' and 'light-clear' send shapes (Notchy's cards are gated on it), and the ids are exactly those strings", () => {
    for (const kind of ['NSGlassEffectView', 'NSVisualEffectView']) {
      expect(glassViewPlan('light', kind).shapes).toBe(true)
      expect(glassViewPlan('light-clear', kind).shapes).toBe(true)
      expect(glassViewPlan('light', kind).body).toBe('transparent')
      expect(glassViewPlan('light-clear', kind).body).toBe('transparent')
    }
    expect(GLASS_VIEW_IDS).toContain('light')
    expect(GLASS_VIEW_IDS).toContain('light-clear')
    expect(GLASS_VIEW_IDS.filter((id) => id !== 'dark').every((id) => glassViewPlan(id, 'NSGlassEffectView').shapes)).toBe(true)
  })
})

describe('the tone the page paints over the glass (GLASS_TONES)', () => {
  it('clearest paints nothing, light a faint wash (≤ .20) and no dim, frost is Notchy\'s Home number for number', () => {
    expect(DEFAULT_GLASS_TONE).toBe('light')
    expect(glassToneOf(undefined)).toBe('light')
    expect(glassToneOf('frost')).toBe('frost')
    expect(GLASS_TONES.clearest).toEqual({ wash: 0, dim: 0 })
    expect(GLASS_TONES.light.wash).toBeGreaterThan(0)
    expect(GLASS_TONES.light.wash).toBeLessThanOrEqual(0.2)
    expect(GLASS_TONES.light.dim).toBe(0)
    expect(GLASS_TONES.frost).toEqual({ wash: 0.5, dim: 0.26 })   // MusicGlass.tsx HOME_WASH / HOME_DIM
    expect(glassWash('frost')).toBe('rgba(12, 8, 22, 0.5)')
    expect(glassWash('clearest')).toBe('rgba(12, 8, 22, 0)')
  })
  // The native side takes the plan's appearance: Apple's view is made on the Mac's own (GlassAdd sets none) and
  // glassStyle sets it per view — 0 dark for "Liquid glass", 2 the Mac's for the light views. Main passes it through.
})

// Owner, 2026-11-13: "just make it always show the liquid glass updated look". His saved 'clear' (logged 15:36) must land on Light.
describe('one glass', () => {
  it('every saved value is Light, bar Less frosted; only the e2e drives the others', () => {
    expect(ONE_GLASS).toBe(true)
    for (const v of ['clear', 'dark', 'dark-blur', 'light', undefined, 'junk']) expect(savedGlassView(v)).toBe('light')
    expect(savedGlassView('light-clear')).toBe('light-clear')
    expect(savedGlassView('dark', true)).toBe('dark')
  })
})
