// A display with no notch gets a FLOATING PILL (owner, 2026-11-14, on Droppy's version: "when you're on… your studio
// display… it uses a little UI pill, which I almost find cleaner"). Mock-ups: .claude/notch-looks/droppy-2026-11-13/
// set1-A-closed.png and set1-A-open.png. A black capsule a few points under the menu bar, centred, every corner round,
// a soft shadow; whatever opens (a dictation, the list, a card, Notchy's screens) grows down out of it, detached from
// the top edge, all four corners round. A Mac WITH a notch is untouched: the shape still hangs from the housing.
//
// Pure: the indicator (NotchIndicator.tsx), Notchy's island (notchy/Island.tsx) and the e2e read these numbers.

/** Superseded 2026-11-14 by PILL_TOP_DEFAULT (the pill no longer sits under the menu bar); kept for older readers. */
export const PILL_GAP = 6
/**
 * The closed pill's default height. 34 until 2026-11-14, when the owner, on his external display: "I would make it still a
 * little higher than the little UI pill" — 38 now; Settings → Notch → "Notch height" moves it (pillHeightFor).
 */
export const PILL_HEIGHT = 38
/** Never shorter than this (the rings and a label need the row) nor taller than this, whatever the slider says. */
export const PILL_HEIGHT_MIN = 30
export const PILL_HEIGHT_MAX = 48

/** The pill's height after Settings → Notch → "Notch height" (the same per-install offset a notched Mac's band uses). */
export function pillHeightFor(offset: number | null | undefined): number {
  const o = typeof offset === 'number' && Number.isFinite(offset) ? Math.round(offset) : 0
  return Math.min(PILL_HEIGHT_MAX, Math.max(PILL_HEIGHT_MIN, PILL_HEIGHT + o))
}

/**
 * How far macOS's glass view runs ABOVE the shape's top (native glassShape's 12th argument). A notched shape hangs from
 * the window's top edge, so the view runs a radius past it and its top corners are cut square by the edge. The pill
 * floats under the menu bar: that run showed as a frosted slab above its card (owner, 2026-11-14: "weird attachments on
 * the sides, like random backgrounds"), so in the pill it is 0 and the view is the card's own rounded box.
 */
export function glassAbove(radius: number, pill: boolean): number {
  return pill ? 0 : Math.max(0, radius)
}

/**
 * How far the notch's root has moved off its own place (a page scroll, a transform): its box top minus its laid-out
 * top. The pill's root is PLACED pill.top down, which the "Notch page had scrolled" check read as a 36 pt scroll on
 * every open (his log, 2026-11-14).
 */
export function notchShift(boxTop: number, offsetTop: number): number {
  return boxTop - offsetTop
}
/**
 * Notchy's screens were drawn round a hardware notch: their cards keep the top band empty (black) for it. In the pill a
 * card has no housing, so that band is lifted off — all but PILL_CARD_TOP_PAD, which stands in for the room the notch's
 * edge gave the content. 8 puts Home's tiles 18 under the card's top, about the mock-up's 20.
 */
export const PILL_CARD_TOP_PAD = 8

/**
 * Where the pill sits: its top, in points from the display's top edge (the menu bar's top). Owner, 2026-11-14: "it's way
 * too low… it should be much higher, almost at the top." It was the menu bar plus PILL_GAP (~31 pt on his display); the
 * default is now 2, and Settings → Notch → "Pill position" moves it 0–24 (settings.notchPillTop, null = the default).
 */
export const PILL_TOP_DEFAULT = 2
export const PILL_TOP_MIN = 0
export const PILL_TOP_MAX = 24
/** A stored "Pill position", clamped; anything not a finite number is the default. PURE. */
export function clampPillTop(top: number | null | undefined): number {
  if (typeof top !== 'number' || !Number.isFinite(top)) return PILL_TOP_DEFAULT
  return Math.round(Math.min(PILL_TOP_MAX, Math.max(PILL_TOP_MIN, top)))
}

/**
 * Whether the pill's black body is drawn (owner, 2026-11-14: "Only show the black pill when there's actual information,
 * like when you're dictating, or a notification… the pill is a lot of dead space"). At rest it is not: the side bubbles
 * (rings, music, screenshots) float round the empty spot. It comes in for anything the shape shows (`busy`: a dictation,
 * a card, the list — whatever resolve() does not call idle) and for the needs-you preview.
 * 2026-11-15 (owner): the pointer on its spot no longer draws it — the Home | Agents switch pops up there instead
 * (pillTabsHalf) — and it never draws while Home or Agents is open (`home`: it showed as a black capsule over Home's top).
 * PURE.
 */
export function pillDrawn(o: { busy: boolean; peek: boolean; home?: boolean }): boolean {
  return !o.home && (o.busy || o.peek)
}

/** The Home | Agents switch (notchy/TabsPill.tsx .ny-tabs: 3 + 80 + 2 + 80 + 3 pt), shown in the idle pill's spot on hover. */
export const PILL_TABS_WIDTH = 168
/** The switch with ONE tab (TabsPill pillW 87: 3 + 80 + 3, rounded up) — what the resting pill shows since agents-first. */
export const PILL_TAB_ONE_WIDTH = 87

/**
 * Half the space the side bubbles keep round the undrawn idle pill's centre (owner, 2026-11-14: "When it's not in use,
 * there should be no space"). At rest -4: the bubbles' own 8-pt gap (side-bubbles.ts BUBBLE_GAP) then puts the two
 * nearest ones exactly one gap apart, as close as their neighbours. With the switch up they part to its sides.
 * `tabs`: how many tabs the switch shows. Since agents-first (2026-11-18, restSwitch) the resting switch is ONE tab, but
 * the bubbles still parted for two, leaving ~40 pt of empty black on each side of a lone "Agents" (owner, 2026-11-19,
 * screenshot: "there's a ton of space… there should be less space"). PURE.
 */
export function pillTabsHalf(tabsUp: boolean, tabs: 1 | 2 = 2): number {
  if (!tabsUp) return -4
  return (tabs === 1 ? PILL_TAB_ONE_WIDTH : PILL_TABS_WIDTH) / 2
}

/**
 * The needs-you preview INSIDE the pill (owner, 2026-11-14: "Every time an agent needs you, it drops down from the pill.
 * There's no point… Put the notification IN the pill"). One line, "Title · ask", no drop below; the pill keeps its height
 * and may widen to PILL_PEEK_MAX_WIDTH for the words (an estimate: Geist 12.5 averages ~6.4 pt a character), never
 * narrower than it is. PURE.
 */
// 2026-11-20 (owner, a screenshot of the peek on a no-notch display: "this is too wide"): 420 drew a long black capsule
// with the words cut at its middle ("The apps tip now says "Hold C…"") — the text was kept to the left half. Now the
// capsule stops at 300 and the words use all of it (NotchIndicator.tsx data-needs-peek="pill").
export const PILL_PEEK_MAX_WIDTH = 300
/** Two lines like an agent row (owner, 2026-11-15: the one cramped line on the external display): the session's name bold,
 * then the ask in grey. The pill grows to this height (a capsule, radius height / 2) and to PILL_PEEK_MAX_WIDTH. */
export const PILL_PEEK_HEIGHT = 54
/** The width a two-line peek wants: its longer line (the bold name counted ~10% wider). PURE. */
export function pillPeekTwoLineWidth(bandWidth: number, title: string, line: string): number {
  const t = title.trim(), l = line.trim()
  return pillPeekWidth(bandWidth, 'x'.repeat(Math.max(Math.ceil(t.length * 1.1), l.length)))
}
export const PILL_PEEK_PAD = 18
export function pillPeekText(title: string, line: string): string {
  const t = title.trim()
  const l = line.trim()
  return t && l ? `${t} · ${l}` : t || l
}
export function pillPeekWidth(bandWidth: number, text: string): number {
  const want = Math.round(text.length * 6.4 + 2 * PILL_PEEK_PAD)
  return Math.max(bandWidth, Math.min(PILL_PEEK_MAX_WIDTH, want))
}

export interface NotchPill {
  /** The pill's top in the notch window (which starts at the display's top): "Pill position" (clampPillTop). */
  top: number
  /** The closed pill: its height and its radius (a capsule, height / 2). Its width is the drawn band's. */
  height: number
  radius: number
  /** Where an opened card starts: the pill's top — it grows down out of the pill. */
  cardTop: number
  /** The menu bar above it: at idle nothing is drawn, so the hover zone stays here (it takes no click from an app). */
  menuBar: number
}

/** The pill for a display, or null where the shape hangs from a hardware notch (nothing changes there). */
export function notchPill(g: { hasNotch: boolean; height: number; heightOffset?: number | null; pillTop?: number | null }): NotchPill | null {
  if (g.hasNotch) return null
  const menuBar = Math.max(0, Math.round(g.height))
  const top = clampPillTop(g.pillTop)
  const height = pillHeightFor(g.heightOffset)
  return { top, height, radius: height / 2, cardTop: top, menuBar }
}

/**
 * The corner radius of the pill-mode shape, all four corners. A row (no drawer under it) is a capsule — half its height,
 * whatever the state's own bottom radius. A drawer or a card keeps its own radius, never tighter than the closed pill's,
 * never more than half its height.
 */
export function pillRadius(o: { height: number; drawer: boolean; radius: number }): number {
  const half = Math.max(0, o.height / 2)
  if (!o.drawer) return half
  return Math.min(half, Math.max(o.radius, PILL_HEIGHT / 2))
}

/** How much of a Notchy card's top band the pill lifts off (0 for a compact island, which has no band to lose). */
export function pillLift(boxHeight: number, notchHeight: number): number {
  return boxHeight > notchHeight + PILL_CARD_TOP_PAD ? Math.max(0, notchHeight - PILL_CARD_TOP_PAD) : 0
}

/** A Notchy island's radius in the pill, all four corners: a compact one (one row) a capsule, a card its own. */
export function pillIslandRadius(height: number, radius: number): number {
  return height <= PILL_HEIGHT + 8 ? Math.max(0, height / 2) : Math.min(radius, height / 2)
}

/**
 * The pill's outline, `x` in from the left of the element it clips: every corner round. The SAME command list as
 * notchOutlineAt (M L A L A L A L A Z), so CSS interpolates one pill outline into another (closed → a card); the top
 * arcs sweep the other way (convex, not the notch's concave ears), so a pill path never interpolates with a notch path —
 * one display never draws both.
 */
export function pillOutlineAt(o: { x: number; width: number; height: number; radius: number }): string {
  const n = (v: number) => String(Math.round(v * 100) / 100)
  const X = o.x
  const W = Math.max(0, o.width)
  const H = Math.max(0, o.height)
  const r = Math.max(0, Math.min(o.radius, H / 2, W / 2))
  return `path('M ${n(X + r)} 0 L ${n(X + W - r)} 0`
    + ` A ${n(r)} ${n(r)} 0 0 1 ${n(X + W)} ${n(r)}`
    + ` L ${n(X + W)} ${n(H - r)}`
    + ` A ${n(r)} ${n(r)} 0 0 1 ${n(X + W - r)} ${n(H)}`
    + ` L ${n(X + r)} ${n(H)}`
    + ` A ${n(r)} ${n(r)} 0 0 1 ${n(X)} ${n(H - r)}`
    + ` L ${n(X)} ${n(r)}`
    + ` A ${n(r)} ${n(r)} 0 0 1 ${n(X + r)} 0 Z')`
}

/** The hover/click zone at idle: the menu bar over the (undrawn) pill, as wide as the band — what it was before. */
export function pillRestZone(windowWidth: number, bandWidth: number, pill: NotchPill): { left: number; right: number; bottom: number } {
  const mid = windowWidth / 2
  return { left: mid - bandWidth / 2, right: mid + bandWidth / 2, bottom: pill.menuBar }
}

/** The drawn pill's zone (window coordinates): the band, moved down to the pill. */
export function pillZone(windowWidth: number, bandWidth: number, pill: NotchPill, bandHeight: number): { left: number; right: number; bottom: number } {
  const mid = windowWidth / 2
  return { left: mid - bandWidth / 2, right: mid + bandWidth / 2, bottom: pill.top + bandHeight }
}

/**
 * The hit test's ceiling: while the pill is drawn, the menu bar strip above it is the menu bar's, never the notch's —
 * the hit test only knows bottoms (everything used to hang from y 0).
 */
export function abovePill(y: number, pill: NotchPill | null, drawn: boolean): boolean {
  return !!pill && drawn && y < pill.top
}

/**
 * The screenshot shelf in the pill: a round side bubble on the pill's row, BUBBLE_SIZE-ish (34) and 8 pt off the pill's
 * right end — never the notched tab with its stem (owner, 2026-11-14). `bodyRight` is the pill's right edge in the
 * shape's box; the row is the pill's height.
 */
export const SHELF_BUBBLE_SIZE = 34
export const SHELF_BUBBLE_GAP = 8
export function shelfBubble(o: { bodyRight: number; rowHeight: number; musicReach?: number; notched?: boolean }): { size: number; left: number; top: number } {
  // Grows with the pill like Notchy's bubbles (rowHeight − 4; 38 → 34), never past the row (owner, 2026-11-14).
  // Beside a hardware notch (owner, 2026-11-14, the tab retired) it is the band less 4 — 29 under a 33pt notch.
  const size = o.notched ? Math.max(0, Math.round(o.rowHeight - 4)) : Math.max(0, Math.min(o.rowHeight, Math.max(SHELF_BUBBLE_SIZE, o.rowHeight - 4)))
  // Notchy's music bubble sits on the same side (8 pt off ITS island, notchy-bubbles.ts, and that island can be wider
  // than the pill): when both show, the music bubble keeps its spot and the shelf goes 8 pt beyond its right edge
  // (`musicReach`, same coordinates as bodyRight), so they never overlap (owner decision, 2026-11-14).
  const from = Math.max(o.bodyRight, o.musicReach ?? o.bodyRight)
  return { size, left: Math.round(from + SHELF_BUBBLE_GAP), top: Math.round((o.rowHeight - size) / 2) }
}

/**
 * Home on a NOTCHED Mac floats like the pill's (owner, 2026-11-14, look "B Floats below",
 * .claude/notch-looks/home-notched-2026-11-14/b.png): a fully rounded glass card this far under the hardware notch's
 * bottom, centred, the notch left as it is (nothing joined to it). It grows down out of the notch and folds back into it.
 */
export const HOME_FLOAT_GAP = 10
/**
 * Which Notchy views float under a hardware notch instead of hanging from it: Home, and the music card's player and
 * lyrics (owner, 2026-11-16: "fix the black… have it hanging below like the Home already is on the notch"). The
 * music compact pill stays round the notch. Focus, timer, AirDrop and the rest still hang from it.
 */
export function floatsUnderNotch(v: { screen: string; state?: string } | null | undefined): boolean {
  if (!v) return false
  return v.screen === 'home' || (v.screen === 'music' && v.state !== 'compact')
}
/** Where Home's card starts in the notch window under a hardware notch of this height. */
export function homeFloatTop(notchHeight: number): number {
  return Math.max(0, Math.round(notchHeight)) + HOME_FLOAT_GAP
}

/**
 * The listening pill on a display with no notch (2026-11-15, look round 2; owner: the dictating pill was "way too big,
 * make it literally half the size" — measured on his display ~620 x 48pt). A 26pt row plus the 2pt lip for the blue
 * light (28 in all; the lip was 6 until 2026-11-16, LISTEN_LIP), as wide as the idle pill (156) and never over 200: the destination's words
 * ellipsize first. notch-states.ts resolve() pillRow.
 */
export const PILL_LISTEN = { height: 26, min: 156, max: 200 } as const
