// AirPods for Notchy (2026-11-12): macOS's accessory power-source parts → AirPods events, and which product picture
// each model gets. Spec §3A ("AirPods").
//
// WHERE THE READING COMES FROM. Not Bluetooth: IOBluetooth needs the Bluetooth permission since macOS 11 (a prompt
// for a feature that is meant to just work), and IORegistry held no AirPods battery on macOS 26 (checked 2026-11-12).
// macOS keeps every Bluetooth accessory's battery in its accessory power-source list — what `pmset -g accps` prints
// and what the Batteries widget draws — and native/notchy-kit reads it on each change, no prompt. The real reading
// on the owner's Mac, AirPods Max connected (2026-11-12):
//   "Accessory Category" = Headset; "Current Capacity" = 46; "Group Identifier" = "9B14EE18-…";
//   "Part Identifier" = Single; "Product ID" = 8202; "Vendor ID" = 76; Name = "<owner>’s AirPods Max"
// A pair of buds lists one part per bud and one for the case, sharing a Group Identifier.
//
// PICTURES. Loaded at runtime from the Mac's own catalogues, never shipped (`assetutil --info` on macOS 26.6,
// 2026-11-12): HeadphoneAssets holds B788_airpod_left/right (Pro buds), airpod_left/right (the open-fit buds) and
// B515d-Default/-18…-22 (Max colours); HeadphoneSettingsUI holds B788_case-closed-charged/-charging. A key is
// "<Framework>/<asset name>:<role>", so main can ask the helper for exactly that and nothing else. The Max colour is not in
// the power-source list, so every Max gets the white one, B515d-19 (Starlight). Beats and unknown products get no picture (the screen
// draws its glyph).
//
// PURE: notchy-airpods.test.ts.

import type { AccessoryPart, AirPodsBattery, AirPodsCharging, AirPodsEvent, AirPodsModel } from './notchy-events'

/** Apple's Bluetooth product ids (Vendor ID 76). 8202 (0x200A) is the owner's Max; 0x2014/0x2024/0x2027 are the Pro ids his Mac lists. */
const MODELS: Record<number, AirPodsModel> = {
  0x2002: 'airpods', // AirPods (1st generation)
  0x200f: 'airpods', // AirPods (2nd)
  0x2013: 'airpods', // AirPods (3rd)
  0x2019: 'airpods', // AirPods 4
  0x201b: 'airpods', // AirPods 4 with noise cancellation
  0x200e: 'airpods-pro', // AirPods Pro
  0x2014: 'airpods-pro', // AirPods Pro 2 (Lightning)
  0x2024: 'airpods-pro', // AirPods Pro 2 (USB-C)
  0x2027: 'airpods-pro', // AirPods Pro 3
  0x200a: 'airpods-max', // AirPods Max (Lightning)
  0x201f: 'airpods-max', // AirPods Max (USB-C)
  0x2003: 'beats', 0x2005: 'beats', 0x2006: 'beats', 0x2009: 'beats', 0x200b: 'beats', 0x200c: 'beats',
  0x200d: 'beats', 0x2010: 'beats', 0x2011: 'beats', 0x2012: 'beats', 0x2016: 'beats', 0x2017: 'beats',
  0x201d: 'beats', 0x2025: 'beats', 0x2026: 'beats',
}

export function airpodsModelFor(productId: number, name = ''): AirPodsModel {
  const known = MODELS[productId]
  if (known) return known
  // A product newer than this table: the name macOS gives it still says what it is.
  if (/airpods\s*max/i.test(name)) return 'airpods-max'
  if (/airpods\s*pro/i.test(name)) return 'airpods-pro'
  if (/airpods/i.test(name)) return 'airpods'
  if (/beats/i.test(name)) return 'beats'
  return 'other'
}

/**
 * The picture keys for a model. A key is "<Framework>/<asset>:<role>" — the role ('left', 'right', 'case', 'max',
 * 'glyph') is what the card picks a picture by (the screens' ask, 2026-11-12). "SFSymbol/<name>" is one of macOS's own
 * symbols, drawn white by the helper: the compact pill's glyph.
 */
export function airpodsImageKeys(model: AirPodsModel, caseCharging = false): string[] {
  switch (model) {
    case 'airpods-pro':
      return ['HeadphoneAssets/B788_airpod_left:left', 'HeadphoneAssets/B788_airpod_right:right',
        `HeadphoneSettingsUI/B788_case-closed-${caseCharging ? 'charging' : 'charged'}:case`, 'SFSymbol/airpodspro:glyph']
    case 'airpods':
      return ['HeadphoneAssets/airpod_left:left', 'HeadphoneAssets/airpod_right:right', 'SFSymbol/airpods:glyph']
    case 'airpods-max':
      // Starlight (B515d-19), the white one, for every Max (owner, 2026-11-13: "just default all of them to white").
      // macOS keeps no readable colour for a Max without the Bluetooth prompt (checked: the accessory list, IORegistry,
      // the Bluetooth plists; /Library/Bluetooth is protected). The catalogue's variants, looked at 2026-11-13: 18 and
      // Default Midnight, 19 Starlight, 20 Blue, 21 Orange, 22 Purple.
      return ['HeadphoneAssets/B515d-19:max', 'SFSymbol/airpodsmax:glyph']
    case 'beats':
      return ['SFSymbol/beats.headphones:glyph']
    default:
      return []
  }
}

/** The role a key ends with, or null. */
export function imageRole(key: string): string | null {
  const m = /:([a-z]+)$/.exec(key)
  return m ? m[1] : null
}

/** "HeadphoneAssets/B788_airpod_left:left" → what the helper's loadImage needs; null for anything not of that shape. */
export function imageSource(key: string): { framework: string; name: string } | null {
  const m = /^([A-Za-z0-9]+)\/([A-Za-z0-9_.-]+)(?::[a-z]+)?$/.exec(key)
  if (!m || m[2].includes('..')) return null
  return { framework: m[1], name: m[2] }
}

/** The name a pair shows: macOS gives each bud its own entry; any of them names the pair. */
function pairName(parts: AccessoryPart[]): string {
  return parts.map(p => p.name).find(n => n.length > 0) ?? ''
}

function chargingOf(parts: AccessoryPart[]): AirPodsCharging {
  const c: AirPodsCharging = { left: false, right: false, case: false, single: false }
  for (const p of parts) {
    const part = p.part.toLowerCase()
    if (part === 'left' || part === 'right' || part === 'case') c[part] = p.charging
    else c.single = p.charging
  }
  return c
}

function batteryOf(parts: AccessoryPart[], buds: boolean): AirPodsBattery {
  const b: AirPodsBattery = { left: null, right: null, case: null, single: null }
  for (const p of parts) {
    const part = p.part.toLowerCase()
    if (part === 'left') b.left = p.percent
    else if (part === 'right') b.right = p.percent
    else if (part === 'case') b.case = p.percent
    else b.single = p.percent
  }
  // Buds sometimes report as ONE "Single" part (both buds, one figure) and a moment later as Left and Right (the
  // owner's AirPods Pro 3, 2026-11-13: single 80 ↔ left 80 / right 80, flipping several times a minute). For buds a
  // single figure is both buds' figure, so the card never flips between a pair and one ring.
  if (buds && b.single !== null) {
    if (b.left === null) b.left = b.single
    if (b.right === null) b.right = b.single
    b.single = null
  }
  return b
}

const BUDS: readonly AirPodsModel[] = ['airpods', 'airpods-pro']

/**
 * The id a pair keeps: its product and name. NOT macOS's "Group Identifier": the owner's AirPods Pro listed their
 * one-figure reading and their left/right reading under different groups (2026-11-13 log: disconnected → connected
 * in the same millisecond, five times in twelve seconds), which made one pair look like two coming and going.
 */
export function pairId(productId: number, name: string): string {
  return `${productId}:${name}`
}

/** Every pair in one accessories reading, as connected AirPods events (Apple headphones only; the helper already filtered). */
export function pairsFrom(parts: readonly AccessoryPart[]): AirPodsEvent[] {
  const groups = new Map<string, AccessoryPart[]>()
  for (const p of parts) {
    const id = pairId(p.productId, p.name)
    const g = groups.get(id)
    if (g) g.push(p)
    else groups.set(id, [p])
  }
  const out: AirPodsEvent[] = []
  for (const [id, list] of groups) {
    const name = pairName(list)
    const productId = list.find(p => p.productId > 0)?.productId ?? 0
    const model = airpodsModelFor(productId, name)
    const buds = BUDS.includes(model)
    const caseCharging = list.some(p => p.part.toLowerCase() === 'case' && p.charging)
    const charging = chargingOf(list)
    if (buds && charging.single) { charging.left = charging.left || charging.single; charging.right = charging.right || charging.single }
    if (buds) charging.single = false
    out.push({
      type: 'airpods', state: 'connected', name, id, model, productId,
      battery: batteryOf(list, buds),
      charging,
      images: airpodsImageKeys(model, caseCharging),
    })
  }
  return out
}

// ── WHEN THE CARD SHOWS ─────────────────────────────────────────────────────────────────────────────────────────────
// Owner, 2026-11-13, twice: "it only did it the first time it connected, never after that", then "Every single time you
// put them in, it shows connected on my Mac, so I expect the same from Notchy." So the card shows on EVERY real
// connect, like macOS's own "Connected". The only thing filtered is the list flapping, not the person:
//   - the one-figure ↔ left/right flip is one pair (pairId, by product + name);
//   - a pair is gone only after GONE_MS out of the list, so a sub-second disconnect/connect is no connect at all.
// 'appeared': the pair joined the list after being gone (opening the case, a reconnect) → always the card.
// 'output': the Mac's sound moved to them (macOS does it as they go in the ears) → the card, unless one showed in the
// last OUTPUT_AFTER_CARD_MS (the connect card, a second earlier, already said it).

/** A pair out of the list this long is gone; less is the list flapping (his log: out and back within 1 ms). */
export const GONE_MS = 1_500
/** No sound-switch card this soon after another card for the same pair. */
export const OUTPUT_AFTER_CARD_MS = 3_000
/** Readings arriving in a burst are folded into one: the list changes part by part within a few ms. */
export const SETTLE_MS = 500

export interface PairSeen {
  /** When the card last showed for this pair (ms), 0 never. */
  shownAt: number
  /** When the pair last left the list (declared gone), 0 never. */
  goneAt: number
}

export type PopReason = 'appeared' | 'output'

/** Does this pair's card come down now? */
export function shouldPop(seen: PairSeen | undefined, reason: PopReason, now: number): boolean {
  if (reason === 'appeared') return true
  return !seen || !seen.shownAt || now - seen.shownAt >= OUTPUT_AFTER_CARD_MS
}

/** The sound just moved to this output: is it one of these pairs? By name, as CoreAudio names the output after the device. */
export function pairForOutput(device: string, transport: string, pairs: readonly AirPodsEvent[]): AirPodsEvent | null {
  if (transport !== 'bluetooth' || !device) return null
  const d = device.trim().toLowerCase()
  return pairs.find(p => p.state === 'connected' && p.name.trim().toLowerCase() === d) ?? null
}

/** Same reading, field by field (id, battery, charging, pictures): a repeat line is not an event. */
export function sameReading(a: AirPodsEvent | undefined, b: AirPodsEvent): boolean {
  return !!a && a.state === b.state && JSON.stringify({ ...a, pop: undefined }) === JSON.stringify({ ...b, pop: undefined })
}
