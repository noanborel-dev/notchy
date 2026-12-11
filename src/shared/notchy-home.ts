// Home v2's arithmetic (the owner's approved home-v2 board, 2026-11-13; renderer screens/HomeScreen.tsx draws it):
// which widgets are on Home, how they pack into rows, and how tall the island is in each layout. Ported from the
// board's home.js / home.css: a 600-wide island, a 4-column grid — 18 pt margins, 12 pt gaps, 132 pt columns, 118 pt
// rows, the grid 44 under the notch's top — tiles 1 × 1 or 2 × 1. Rows pack greedily from the user's order, pulling a
// later 1-wide forward to fill a hole, as home.js's pack() does. "Everything" shows every row; "Pages" one row per
// page with dots under it; edit mode adds the tray (Add chips, Everything | Pages) under the rows.
// PURE; notchy-home.test.ts.
import { HOME_WIDGETS, isHomeWidget, type HomeData, type HomeWidget } from './notchy-view'

export const HOME_W = 600
export const HOME_PAD = 18
export const HOME_GAP = 12
export const HOME_COL = 132
export const HOME_ROW = 118
export const HOME_COLS = 4
export const HOME_TOP = 44
const HOME_TOP_DEFAULT = HOME_TOP
/** Under the last row: 18 in Everything; the dots' row in Pages (12 above, 7 tall, 14 under); the tray in edit (10 + 58 + 10). */
export const HOME_BOTTOM = 18
export const HOME_DOTS = { above: 12, h: 7, below: 14 } as const
export const HOME_TRAY = { above: 10, h: 58, below: 10 } as const

/** How many of the four columns each widget takes (home.js WIDGETS span). */
export const HOME_WIDGET_SPAN: Record<HomeWidget, 1 | 2> = { music: 2, battery: 1, toggles: 1, starts: 1, todo: 2 }

/** What the tray's chips and the e2e name each widget (home.js WIDGETS name). */
export const HOME_WIDGET_NAMES: Record<HomeWidget, string> = { music: 'Now Playing', battery: 'Batteries', toggles: 'Controls', starts: 'Timer & Focus', todo: 'Today' }

/**
 * The quick toggles, in the tile's reading order, each with the word under it (round 2 of the board: "I don't know
 * exactly what these things actually are" — a word under each). Owner, 2026-11-14: Focus out (the Focus TIMER stays on
 * its own tile), AirDrop in. Notchy, 2026-11-29: the lid-closed switch was cut; three, in this order, on the 2 × 2 grid.
 */
export const HOME_TOGGLES = [['airdrop', 'AirDrop'], ['mute', 'Mute'], ['dark', 'Dark']] as const
export type HomeToggle = (typeof HOME_TOGGLES)[number][0]

/**
 * The widgets Home draws, in the user's order: a widget whose data is absent is left out (the batteries with neither a
 * Mac battery nor AirPods), the rest always. The player stays with nothing playing, at rest with Play (`musicIdle`;
 * owner, 2026-11-13: "it should always be there"). PURE.
 */
export function homeWidgetsShown(order: readonly HomeWidget[] | undefined, d: HomeData): HomeWidget[] {
  return (order ?? HOME_WIDGETS).filter((id) => {
    if (id === 'music') return !!d.music || !!d.musicIdle
    if (id === 'battery') return !!d.battery || !!d.airpods
    return true
  })
}

export interface HomeCell { id: HomeWidget; col: number }

/** Rows packed greedily from the order (home.js pack): a later 1-wide is pulled forward to fill a hole before a 2-wide. PURE. */
export function packHomeRows(ids: readonly HomeWidget[]): HomeCell[][] {
  const rows: HomeCell[][] = []
  let row: HomeCell[] = []
  let used = 0
  const rest = [...ids]
  while (rest.length) {
    const k = rest.findIndex((id) => HOME_WIDGET_SPAN[id] <= HOME_COLS - used)
    if (k < 0) { rows.push(row); row = []; used = 0; continue }
    const id = rest.splice(k, 1)[0]
    row.push({ id, col: used })
    used += HOME_WIDGET_SPAN[id]
    if (used >= HOME_COLS) { rows.push(row); row = []; used = 0 }
  }
  if (row.length) rows.push(row)
  return rows
}

/** A tile's left edge and width on the grid, from its column and span. PURE. */
export const homeTileX = (col: number): number => HOME_PAD + col * (HOME_COL + HOME_GAP)
export const homeTileW = (id: HomeWidget): number => HOME_WIDGET_SPAN[id] * HOME_COL + (HOME_WIDGET_SPAN[id] - 1) * HOME_GAP

/** The rows' height together: n rows with the gaps between. */
export const homeRowsH = (rows: number): number => Math.max(1, rows) * HOME_ROW + (Math.max(1, rows) - 1) * HOME_GAP

/**
 * The island's height (home.js size()): Everything is every row; Pages is ONE row and the dots; edit mode is every row
 * and the tray. The width is always HOME_W. PURE.
 */
/**
 * Where the grid starts (2026-11-14, owner's Home on the pill: "top ≈ 18, sides ≈ 36, bottom ≈ 36" — the inset was
 * uneven): the tiles sit HOME_PAD from the glass on every side. Under a hardware notch the top is measured from below
 * the black housing (notch height + HOME_PAD); on the pill the card loses the band above its top pad (notch-pill.ts
 * pillLift: notch height − PILL_CARD_TOP_PAD), so the grid starts that band + HOME_PAD down. PURE.
 */
export function homeGridTop(o: { pill: boolean; notchH: number; cardTopPad: number }): number {
  return o.pill ? Math.max(0, o.notchH - o.cardTopPad) + HOME_PAD : o.notchH + HOME_PAD
}

export function homeHeight(o: { rows: number; layout: 'all' | 'pages'; edit: boolean; top?: number }): number {
  const HOME_TOP = o.top ?? HOME_TOP_DEFAULT
  if (o.edit) return HOME_TOP + homeRowsH(o.rows) + HOME_TRAY.above + HOME_TRAY.h + HOME_TRAY.below
  if (o.layout === 'pages') return HOME_TOP + HOME_ROW + HOME_DOTS.above + HOME_DOTS.h + HOME_DOTS.below
  return HOME_TOP + homeRowsH(o.rows) + HOME_BOTTOM
}

/** The order the renderer sends back after a remove, an add or a drag ("music,date,…"): known ids, each once; null for anything else. PURE. */
export function readHomeOrder(text: unknown): HomeWidget[] | null {
  if (typeof text !== 'string' || text.length > 200) return null
  const out: HomeWidget[] = []
  for (const part of text.split(',')) {
    const id = part.trim()
    if (!id) continue
    if (id === 'date') continue // retired 2026-11-14: an order sent by an older page still names it
    if (!isHomeWidget(id) || out.includes(id)) return null
    out.push(id)
  }
  return out
}

/** The order with `id` moved before the widget at `to` (home.js's drag: splice out, splice in). PURE. */
export function movedWidget(order: readonly HomeWidget[], id: HomeWidget, to: number): HomeWidget[] {
  const from = order.indexOf(id)
  if (from < 0) return [...order]
  const out = [...order]
  out.splice(from, 1)
  out.splice(Math.max(0, Math.min(out.length, to)), 0, id)
  return out
}

/** Which page holds a widget in Pages (its row), or 0. PURE. */
export function homePageOf(rows: readonly HomeCell[][], id: HomeWidget): number {
  const i = rows.findIndex((r) => r.some((c) => c.id === id))
  return i < 0 ? 0 : i
}

/** Settings → Notchy → "On Home": one switch per widget. Off removes it from the order; on adds it back at the end (the
 *  order Home's own Edit mode left is kept for the rest). The same list Edit mode's tray edits. PURE. */
export function homeWidgetSwitched(order: readonly HomeWidget[], id: HomeWidget, on: boolean): HomeWidget[] {
  const rest = order.filter((w) => w !== id)
  return on ? [...rest, id] : rest
}
