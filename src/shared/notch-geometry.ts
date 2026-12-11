// Notch geometry — pure math, no Electron imports, so it can be unit
// tested and reused from both the main process and the renderer.
//
// READ FROM macOS SINCE 2026-11-28 (owner: "find a way to get better at
// making the notch accurate on every sort of Mac… That it auto adjusts").
// Electron still exposes neither NSScreen.safeAreaInsets nor
// auxiliaryTopLeftArea (electron#31478), so the notch add-on reads them
// (native/notch-window, `notchScreens`) and `measuredCutout` below turns a
// reading into the cutout:
//
//   • HEIGHT = safeAreaInsets.top. Not the menu bar: on the owner's 16"
//     (Mac17,8, 1728×1117) the bar is 33pt and the housing 32pt.
//   • WIDTH = the run between auxiliaryTopLeftArea and
//     auxiliaryTopRightArea, widened to be symmetric about the screen's
//     centre (the drawn notch is centred; the hardware sat 0.5pt left of
//     centre on the measured Mac: 771 | 185 | 772).
//   • Both are in POINTS of the current display mode, so a scaled mode
//     ("More Space", "Larger Text") changes them on its own — the reason
//     no fixed number or per-model table could be right.
//   • The bottom corner radius is not exposed by any API; it scales with
//     the height (`housingCornerRadius`), calibrated once on the 16".
//
// The old estimate below (menu-bar height, a 150pt start and the Settings
// ruler) is now only the FALLBACK: an add-on that failed to load, or
// macOS 11, which has no auxiliary areas.

/** The subset of an Electron Display this module needs. Points, not pixels. */
export interface DisplayMetrics {
  /** Full display bounds width. */
  widthPt: number
  /** bounds.y — top of the display in the global coordinate space. */
  boundsY: number
  /** workArea.y — top of the usable area, i.e. immediately below the menu bar. */
  workAreaY: number
  /**
   * Whether this is macOS. Only Apple ships a notch, so everywhere else
   * the answer is no regardless of what the metrics say.
   *
   * This is not defensive tidiness. The height test below reads the gap
   * between the display top and the usable area, which on macOS is the
   * menu bar. On Windows that same gap is the TASKBAR — and a taskbar
   * docked to the top of the screen is ~40px, comfortably over the 29pt
   * threshold. Without this flag, moving the Windows taskbar to the top
   * makes Notchy draw a notch shape on hardware that has no notch.
   *
   * Defaults to true when omitted so existing macOS callers are
   * unaffected.
   */
  isMac?: boolean
  /**
   * Electron's `Display.internal`: the built-in panel. No external
   * monitor has a notch, and the menu bar alone can no longer tell: on
   * the owner's Studio Display (2048pt) it measures 30pt, over the
   * threshold, so it was read as notched and the notch folded "home"
   * into a housing that isn't there (notchy.log, 2026-09-28).
   *
   * Defaults to true when omitted, like isMac.
   */
  internal?: boolean
}

export interface NotchGeometry {
  hasNotch: boolean
  /** Notch height in points: safeAreaInsets.top when measured, else the menu bar height. */
  height: number
  /** The band's inner width in points (the renderer adds NOTCH_BAND_SAFETY_PT each side). Measured: cutout − 2 × that. */
  width: number
  /** True when `width` came from an explicit override rather than the estimate. */
  widthIsOverride: boolean
  /**
   * True when width and height were read from macOS (`measuredCutout`).
   * The Settings ruler, the saved width and the height offset then do
   * nothing on this display: there is nothing to calibrate.
   */
  measured: boolean
  /**
   * The hardware cutout's own width in points: the measured one, or the
   * band the estimate implies (width + 2 × NOTCH_BAND_SAFETY_PT).
   */
  cutoutWidth: number
}

/**
 * Menu bar height in points. On a notched Mac this is also the notch
 * height, because macOS sizes the menu bar to clear the camera housing.
 */
export function menuBarHeight(m: DisplayMetrics): number {
  return Math.max(0, m.workAreaY - m.boundsY)
}

/**
 * Menu bars at or above this height mean a notch.
 *
 * Measured, not assumed: a 16" MacBook Pro (M5 Pro, 1728pt wide) reports
 * 33pt. Pre-notch laptops sit at 24-25pt. 29 splits that gap with ~4pt of
 * headroom on both sides.
 *
 * External displays DO NOT reliably sit there: a Studio Display at 2048pt
 * measured 30pt (2026-09-28). They are excluded by `internal` instead,
 * because no threshold can separate 30 from 33 safely.
 *
 * An earlier 32 was picked from a secondhand "notched Macs are 37-38pt"
 * figure and left only 1pt of margin against the real measurement — close
 * enough that a macOS update or an unusual scaling mode could have flipped
 * detection off entirely.
 */
export const NOTCHED_MENUBAR_MIN_PT = 29

export function hasNotch(m: DisplayMetrics): boolean {
  if (m.isMac === false) return false
  if (m.internal === false) return false
  return menuBarHeight(m) >= NOTCHED_MENUBAR_MIN_PT
}

/**
 * Where the notch width STARTS, on every notched Mac, until the user drags
 * the slider. Owner, 2026-09-22: "for the notch, I'd probably start it at
 * 150 PT." The beta tester found the old starting width too big and
 * resized it by hand; the owner's own Mac, estimated at 167, is set to 162.
 *
 * THIS REPLACED AN ESTIMATE, and what it gave up is worth knowing.
 * `notchWidthPt` scaled a fixed aspect ratio (5.55, tuned by eye from 5.79
 * via 5.35 on one machine) by the menu-bar height, which is the one notch
 * dimension Electron lets us read. That tracked the display's scaling
 * mode: a MacBook Pro on "More Space" reports a 37pt bar and got 205pt,
 * on "Larger Text" 29pt and 161pt. A fixed start does not. On "More
 * Space" the band now starts narrower than the housing, so the edges of
 * the indicator can sit under the hardware until the slider is widened.
 * Accepted: every estimate this produced was calibrated against one
 * machine anyway, and both machines on record came out too wide.
 *
 * Since 2026-11-28 the cutout is read from macOS (measuredCutout) and this
 * is only the fallback when no reading exists.
 */
export const NOTCH_DEFAULT_WIDTH_PT = 150

/** A saved width outside this band is certainly wrong; clamp rather than trust. */
export const NOTCH_WIDTH_MIN_PT = 140
export const NOTCH_WIDTH_MAX_PT = 340

/**
 * Full geometry for a display. `widthOverride` short-circuits the
 * default — it's what a settings value or a future native probe feeds in.
 */
export function readNotchGeometry(
  m: DisplayMetrics,
  widthOverride?: number | null,
  /** What macOS says about this display (the add-on's `notchScreens`), when it could be read. */
  reading?: ScreenNotchReading | null,
): NotchGeometry {
  // A reading wins outright: it knows whether there is a cutout (an external
  // display, an Air from 2020 and a notched MacBook all answer for themselves),
  // and its size, in this display mode's points.
  if (reading && m.isMac !== false) {
    const cut = measuredCutout(reading)
    if (cut) {
      return {
        hasNotch: true,
        height: cut.height,
        width: cut.width - 2 * NOTCH_BAND_SAFETY_PT,
        widthIsOverride: false,
        measured: true,
        cutoutWidth: cut.width,
      }
    }
    if (readingSaysNoNotch(reading)) {
      const height = menuBarHeight(m)
      return { hasNotch: false, height, width: NOTCH_DEFAULT_WIDTH_PT, widthIsOverride: false, measured: true, cutoutWidth: 0 }
    }
  }
  const height = menuBarHeight(m)
  const override =
    typeof widthOverride === 'number' && widthOverride > 0 ? Math.round(widthOverride) : null
  const width = override ?? NOTCH_DEFAULT_WIDTH_PT
  return {
    hasNotch: hasNotch(m),
    height,
    width,
    widthIsOverride: override !== null,
    measured: false,
    cutoutWidth: width + 2 * NOTCH_BAND_SAFETY_PT,
  }
}

/**
 * The width a page that draws the hardware notch itself (the What's New card's `nw`) should use: the measured
 * cutout when macOS reported one, else `width` exactly as before 2026-11-28 (150, or the saved width) — never the
 * estimate's band, which would widen the card's notch by 28pt on every unmeasured Mac (Publishing review, round 1).
 */
export function drawnNotchWidth(g: Pick<NotchGeometry, 'hasNotch' | 'measured' | 'width' | 'cutoutWidth'>): number {
  return g.hasNotch && g.measured ? g.cutoutWidth : g.width
}

// ---------------------------------------------------------------------------
// The cutout, read from macOS (2026-11-28)
// ---------------------------------------------------------------------------

/**
 * One NSScreen, as native/notch-window's `notchScreens()` reports it. Points.
 * `leftWidth`/`rightWidth` are auxiliaryTopLeftArea/auxiliaryTopRightArea's
 * widths: the menu-bar space either side of the camera housing (macOS 12+,
 * null on a screen without one). `safeTop` is safeAreaInsets.top: the
 * housing's height, 0 on a screen without one.
 */
export interface ScreenNotchReading {
  /** CGDirectDisplayID — the same number as Electron's `Display.id` on macOS. */
  id: number
  /** frame.size.width. */
  width: number
  safeTop: number
  leftWidth: number | null
  rightWidth: number | null
  /** backingScaleFactor: logged, not used — every other value is already in points. */
  scale: number
}

/** A cutout outside this band is a misread, not a Mac; fall back rather than draw it. */
export const CUTOUT_MIN_PT = 100
export const CUTOUT_MAX_PT = 420
export const CUTOUT_HEIGHT_MIN_PT = 16
export const CUTOUT_HEIGHT_MAX_PT = 64

/**
 * The camera housing from one reading, or null when the reading has none
 * (or is not believable).
 *
 * Width: the housing runs from `leftWidth` to `width − rightWidth`. The
 * drawn notch is centred on the display, so the width returned is the
 * smallest CENTRED run that covers the housing — twice the larger distance
 * from the centre to either edge. On the measured 16" the housing is
 * 771…956 (185pt, centre 863.5 against the screen's 864): 186. Covering
 * matters more than a point of width: a drawn edge short of the housing is
 * a lit seam beside the cutout, one past it is black on black.
 *
 * Fractions (a scaled mode can report half points) round UP, for the same
 * reason. Height is safeAreaInsets.top as reported, rounded up likewise.
 */
export function measuredCutout(r: ScreenNotchReading): { width: number; height: number; left: number; right: number } | null {
  if (!r || !(r.safeTop > 0) || !(r.width > 0)) return null
  if (typeof r.leftWidth !== 'number' || typeof r.rightWidth !== 'number') return null
  if (!(r.leftWidth > 0) || !(r.rightWidth > 0)) return null
  const left = r.leftWidth
  const right = r.width - r.rightWidth
  if (!(right > left)) return null
  const centre = r.width / 2
  const half = Math.max(centre - left, right - centre)
  const width = Math.ceil(2 * half - 1e-6)
  const height = Math.ceil(r.safeTop - 1e-6)
  if (right - left < CUTOUT_MIN_PT || width > CUTOUT_MAX_PT) return null
  if (height < CUTOUT_HEIGHT_MIN_PT || height > CUTOUT_HEIGHT_MAX_PT) return null
  return { width, height, left, right }
}

/** A clean reading of a screen with no housing: no safe-area top, no auxiliary areas. */
export function readingSaysNoNotch(r: ScreenNotchReading): boolean {
  return r.safeTop === 0 && r.leftWidth === null && r.rightWidth === null
}

/**
 * The reading for an Electron display: by id (Electron's `Display.id` is
 * the CGDirectDisplayID on macOS), else none. Never by position or size —
 * two displays of the same width are common and a wrong match would draw
 * one screen's notch on another.
 */
export function readingFor(readings: readonly ScreenNotchReading[] | null | undefined, displayId: number): ScreenNotchReading | null {
  if (!readings) return null
  return readings.find((r) => r.id === displayId) ?? null
}

/**
 * How far the drawn centre band reaches past the estimated cutout on each
 * side (the renderer's NOTCH_SAFETY, notch-states.ts). With a MEASURED
 * cutout, `width` is reported as cutout − 2 × this, so the band the
 * renderer builds (width + 2 × this) is the housing exactly — which is
 * what the owner had tuned by hand: his saved 156 drew a 184pt band over
 * this 185pt housing (notchy.log, 3,902 geometry reads at 156).
 */
export const NOTCH_BAND_SAFETY_PT = 14

/** The height the housing's corner radius was calibrated at (the measured 16", safeAreaInsets.top). */
export const CALIBRATION_HEIGHT_PT = 32
/**
 * The housing's own bottom corner radius at CALIBRATION_HEIGHT_PT. No API
 * reports it. 6 is notch-states.ts's long-standing estimate (2026-10-05,
 * the smaller end of the ~6–8pt it reads as, so a wrong guess covers).
 * For comparison, boring.notch draws its closed notch with a fixed bottom
 * radius of 14 (`cornerRadiusInsets.closed.bottom`, sizing/matters.swift) —
 * a drawn shape's corner, larger than the hardware's, like Notchy's RADIUS.
 */
export const HOUSING_CORNER_AT_CALIBRATION_PT = 6

/**
 * The hardware housing's bottom corner radius, in points, for a housing
 * this tall. The housing is one physical object, so every dimension of it
 * scales by the same factor between display modes: a mode that makes it
 * 38pt tall makes its corner 38/32 as round in points. One calibration
 * (the 16") then holds for every mode and every model whose housing has
 * the same proportions.
 */
export function housingCornerRadius(height: number): number {
  if (!(height > 0)) return HOUSING_CORNER_AT_CALIBRATION_PT
  return Math.round((HOUSING_CORNER_AT_CALIBRATION_PT * height / CALIBRATION_HEIGHT_PT) * 2) / 2
}

// ---------------------------------------------------------------------------
// Wing clamping
// ---------------------------------------------------------------------------

export interface WingClampInput {
  /** Notch width in points. */
  notchWidth: number
  /** Full display width in points. */
  displayWidth: number
  leftWing: number
  rightWing: number
  /**
   * Points reserved at the left edge for the  menu and the app name,
   * which must never be covered.
   */
  leftReserve: number
  /** Points reserved at the right edge before the shape may extend. */
  rightReserve: number
  /** Breathing room between the shape's edge and whatever it must clear. */
  clearance: number
}

/**
 * Clamp configured wing widths so the shape can never reach the app name
 * on the left or run off the display on the right.
 *
 * The handoff makes this the safety property that lets the state table be
 * edited freely: raising a wing width can shorten it to fit, but can never
 * silently overlap the menu bar.
 *
 * The real menu bar can't be measured from Electron the way the prototype
 * measured its mock one, so both sides use a caller-supplied reserve
 * instead of a measured item edge. The right reserve is deliberately small
 * — macOS already hides its own status items when space runs out, and the
 * wide states (peek, clipboard, expanded) need the room.
 */
export function clampWings(input: WingClampInput): { leftWing: number; rightWing: number } {
  const { notchWidth, displayWidth, leftReserve, rightReserve, clearance } = input
  const center = displayWidth / 2
  const half = notchWidth / 2

  const maxLeft = Math.max(0, center - half - clearance - leftReserve)
  const maxRight = Math.max(0, center - half - clearance - rightReserve)

  return {
    leftWing: Math.round(Math.min(Math.max(0, input.leftWing), maxLeft)),
    rightWing: Math.round(Math.min(Math.max(0, input.rightWing), maxRight)),
  }
}

/**
 * Total width of the shape and its left offset from display centre.
 * The centre `notchWidth` band must always land exactly over the notch,
 * so the offset is measured from centre rather than from the left wing.
 */
export function shapeMetrics(notchWidth: number, leftWing: number, rightWing: number): {
  width: number
  offsetFromCenter: number
} {
  return {
    width: notchWidth + leftWing + rightWing,
    offsetFromCenter: -(notchWidth / 2 + leftWing),
  }
}

// ---------------------------------------------------------------------------
// Black bleed — keeping colour off the housing
// ---------------------------------------------------------------------------

/**
 * How far true black extends past each edge of the notch band, in points.
 *
 * Sized against the old width estimate's error bar: its aspect constant was
 * walked 5.79 -> 5.35 -> 5.55, which at a 33pt bar spans 191 -> 177 ->
 * 183pt, so it was good to roughly +-8pt and 14 cleared that with room.
 * The fixed 150pt start that replaced it (2026-09-22) is a wider guess on
 * some Macs, which is what the slider is for; the bleed is left as it was.
 *
 * It is a floor, not a guess: black wider than the housing is invisible
 * (black on black), while black narrower than it is a bright seam along
 * the cutout. The asymmetry means erring wide is free.
 */
export const NOTCH_BLACK_BLEED_PT = 14

/**
 * The run of true black across the shape, in points from its left edge.
 *
 * The bug this exists to kill: the wing gradient used PERCENTAGE stops
 * (`#000 32%` to `#000 68%`) while the notch is a fixed absolute width in
 * the middle. The wings animate per state, so 32% slid around in real
 * pixels while the hardware did not. At narrow wings it landed inside the
 * cutout and charcoal showed against the housing.
 *
 * Resizing could never fix it either: notchWidthOverride scales bandWidth,
 * and the percentages scaled with it, so the un-blacked fraction of the
 * notch stayed constant at every override value.
 *
 * Anchoring to the band in points makes the black cover the notch plus
 * `bleed` on each side at every wing width and every override.
 */
export function blackSpan(
  leftWing: number,
  bandWidth: number,
  rightWing: number,
  bleed: number = NOTCH_BLACK_BLEED_PT,
): { start: number; end: number; total: number } {
  const total = Math.max(0, leftWing + bandWidth + rightWing)
  return {
    start: Math.max(0, leftWing - bleed),
    end: Math.min(total, leftWing + bandWidth + bleed),
    total,
  }
}

/**
 * The wing gradient as a CSS value, with absolute stops.
 *
 * Ramp proportions are carried over from the percentage version it
 * replaces (abyss sat 0.44 of the way out on the left, 0.56 on the right),
 * so the shape reads the same — only its anchoring changed.
 */
export function wingGradient(opts: {
  leftWing: number
  bandWidth: number
  rightWing: number
  charcoal: string
  abyss: string
  bleed?: number
  /**
   * The concave ears are drawn by the same element since 2026-09-28
   * (notchOutline), which makes it `ear` wider on each side. Every stop
   * moves in by it and the ears are solid charcoal, the wing's own edge.
   */
  ear?: number
}): string {
  const { start, end, total } = blackSpan(
    opts.leftWing, opts.bandWidth, opts.rightWing, opts.bleed,
  )
  if (total <= 0) return '#000'
  const e = Math.max(0, Math.round(opts.ear ?? 0))
  const leadIn = Math.round(start * 0.44)
  const leadOut = Math.round(end + (total - end) * 0.56)
  const earIn = e > 0 ? `${opts.charcoal} 0px, ` : ''
  const earOut = e > 0 ? `, ${opts.charcoal} ${Math.round(total) + 2 * e}px` : ''
  return `linear-gradient(90deg, ${earIn}${opts.charcoal} ${e}px, ${opts.abyss} ${leadIn + e}px, `
    + `#000 ${Math.round(start) + e}px, #000 ${Math.round(end) + e}px, `
    + `${opts.abyss} ${leadOut + e}px, ${opts.charcoal} ${Math.round(total) + e}px${earOut})`
}
