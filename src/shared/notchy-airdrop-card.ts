// The real AirDrop flow on the notch (2026-11-15, worktree-airdrop-real; owner: "Our AirDrop looks nothing like these
// pictures. Right now it just brings you to the AirDrop in Finder… Please be exact"). PURE; notchy-airdrop-card.test.ts.
//
// WHAT macOS LETS AN APP DO (checked against the AppKit headers of the macOS 26 SDK, 2026-11-15):
// - Send: NSSharingService(named: .sendViaAirDrop).perform(withItems:) opens Apple's own AirDrop window with ITS people
//   row. Its delegate says willShare (the window is up), didShare (sent) or didFailToShare (NSUserCancelledError when the
//   window is closed, another error when the send fails). That is every signal there is: no byte progress, no recipient.
// - NOT possible with public API: listing nearby people or their devices, sending to a person chosen in our own UI, a
//   progress fraction, or Accept / Decline for an incoming transfer (sharingd asks in its own notification). The drawn
//   people row, the ring on a person and Decline / Accept stay in the design board and the sample walk only; the real flow
//   never draws a person it does not know.
// So the real card is: the AirDrop mark, "AirDrop", what is going and the file's icon, and an indeterminate ring around
// the file while macOS's window is up; "AirDrop Complete" with the file's name when didShare comes; one line on a failure.
import type { AirDropData, NotchyView } from './notchy-view'
import type { AirDropEvent } from './notchy-events'

export type AirDropFileKind = AirDropData['file']['kind']

/** The icon a file name gets on the card (the three drawn kinds: a PDF page, a photo, the generic document). */
export function fileKind(name: string): AirDropFileKind {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? ''
  if (ext === 'pdf') return 'pdf'
  if (/^(png|jpe?g|heic|heif|gif|webp|tiff?|bmp|avif)$/.test(ext)) return 'image'
  return 'doc'
}

/**
 * The name to draw: the last path segment, without the `<ms>-` prefix Notchy's own copy of a dropped file carries
 * (index.ts keepDrop: `${Date.now()}-${name}`). Never logged.
 */
export const baseName = (p: string): string => (p.replace(/\/+$/, '').split('/').pop() ?? p).replace(/^\d{13}-(?=.)/, '')

/** "Site Plan.pdf", or "Site Plan.pdf and 2 more". */
export function filesLabel(name: string, count: number): string {
  const more = Math.max(0, count - 1)
  return more ? `${name} and ${more} more` : name
}

/** How long "AirDrop Complete" stays, and a failure line. */
export const AIRDROP_DONE_MS = 4_000
export const AIRDROP_FAILED_MS = 3_500
/** The drop card waits this long for a file before it goes away by itself. */
export const AIRDROP_TARGET_MS = 30_000

const card = (state: 'target' | 'sending' | 'done' | 'failed', d: Partial<AirDropData> & { file: AirDropData['file'] }, mark?: string): NotchyView =>
  ({ screen: 'airdrop', state, data: { ...d, ...(mark ? { mark } : {}) } }) as NotchyView

/** Home's AirDrop tile with nothing selected: "Drop a file here to AirDrop". */
export function airDropTargetView(mark?: string): NotchyView {
  return card('target', { file: { name: '', kind: 'doc' } }, mark)
}

/** macOS's AirDrop window is up with these files. */
export function airDropSendingView(name: string, count: number, mark?: string): NotchyView {
  return card('sending', { file: { name, kind: fileKind(name) }, count: Math.max(1, count) }, mark)
}

/**
 * What the notch does with one AirDrop event:
 * - `hold`: show and keep it (the window is up; the user is choosing),
 * - `popup`: show for `holdMs`, then what was under it,
 * - `close`: take the AirDrop card down if it is the one up (cancelled),
 * - null: nothing.
 */
export type AirDropStep =
  | { kind: 'hold'; view: NotchyView }
  | { kind: 'popup'; view: NotchyView; holdMs: number }
  | { kind: 'close' }

export function airDropStep(e: AirDropEvent, mark?: string): AirDropStep | null {
  const name = baseName(e.name || '')
  switch (e.state) {
    case 'sending': return name ? { kind: 'hold', view: airDropSendingView(name, e.count, mark) } : null
    case 'sent':
      return { kind: 'popup', view: card('done', { file: { name, kind: fileKind(name) }, count: Math.max(1, e.count) }, mark), holdMs: AIRDROP_DONE_MS }
    case 'received':
      return name ? { kind: 'popup', view: card('done', { file: { name, kind: fileKind(name) }, count: 1, received: true }, mark), holdMs: AIRDROP_DONE_MS } : null
    case 'failed':
      return { kind: 'popup', view: card('failed', { file: { name, kind: fileKind(name) }, line: 'AirDrop didn’t send' }, mark), holdMs: AIRDROP_FAILED_MS }
    case 'unavailable':
      return { kind: 'popup', view: card('failed', { file: { name, kind: fileKind(name) }, line: 'Turn on Wi-Fi and Bluetooth' }, mark), holdMs: AIRDROP_FAILED_MS }
    case 'cancelled': return { kind: 'close' }
  }
}

/** The "AirDrop Complete" banner's second line: the file, and who sent it only when that is known (the sample board). */
export function doneLine(d: Pick<AirDropData, 'file' | 'count' | 'from'>): string {
  const files = filesLabel(d.file.name, d.count ?? 1)
  const who = (d.from ?? '').split(' ')[0]
  return who ? `${files} from ${who}` : files
}

/**
 * Home's AirDrop tile: the files selected in Finder when Finder is in front (the notch never takes focus, so Finder is
 * still the front app when the tile is clicked), else the drop card. Only absolute paths count.
 */
export function tileAction(o: { finderFront: boolean; selection: readonly string[] }): { send: string[] } | { target: true } {
  const files = o.finderFront ? o.selection.filter((p) => typeof p === 'string' && p.startsWith('/')) : []
  return files.length ? { send: files.slice(0, 50) } : { target: true }
}

/** Does a drop now go to AirDrop rather than the shelf? Only while the drop card is up and not stale. */
export function dropGoesToAirDrop(shown: NotchyView | null, targetSince: number | null, now: number): boolean {
  return !!shown && shown.screen === 'airdrop' && shown.state === 'target' && targetSince !== null && now - targetSince <= AIRDROP_TARGET_MS
}

// ── The drag to the notch (2026-11-15, owner's live try of efff7ec4): with the drop card up a dragged file brought the
// agents' "Add to an agent" card over it instead, and the drop never reached AirDrop. Now the drop catcher
// (main/drop-window.ts) has two modes: `airdrop` — it IS the AirDrop drop card, the whole card one target, no agents — and
// `pick` — the agents' bubbles plus one AirDrop bubble with Apple's mark, so a file dragged up without the card can still
// go to AirDrop. A drop anywhere else on the pick card goes to the shelf, as before.

/** The catcher's target id for AirDrop (a session id is never this). */
export const AIRDROP_DROP_TARGET = 'airdrop'

export interface CatcherTarget { id: string; app: string; session: string; agent: 'claude' | 'codex' | 'cursor' | 'airdrop' }

/** What the catcher offers for one drag. `airdropCard`: the AirDrop drop card is up (dropGoesToAirDrop). */
export function catcherOffer(o: { airdropCard: boolean; airdropOn: boolean; agents: readonly CatcherTarget[]; max: number }): { mode: 'airdrop' | 'pick'; targets: CatcherTarget[] } {
  if (o.airdropCard) return { mode: 'airdrop', targets: [{ id: AIRDROP_DROP_TARGET, app: 'AirDrop', session: '', agent: 'airdrop' }] }
  const agents = o.agents.filter((t) => t.id !== AIRDROP_DROP_TARGET)
  const room = o.airdropOn ? Math.max(0, o.max - 1) : o.max
  const targets = agents.slice(0, room)
  if (o.airdropOn) targets.push({ id: AIRDROP_DROP_TARGET, app: 'AirDrop', session: '', agent: 'airdrop' })
  return { mode: 'pick', targets }
}

/** Where a drop goes: AirDrop (the card's mode, or its bubble), an agent's session, or the shelf (null). */
export function dropRoute(o: { mode: 'airdrop' | 'pick' | null; target: string | null }): 'airdrop' | { session: string } | null {
  if (o.mode === 'airdrop' || o.target === AIRDROP_DROP_TARGET) return 'airdrop'
  return o.target ? { session: o.target } : null
}

/**
 * A press off the notch while the drop card is up (owner, live 2026-11-15, his log: "click judged off the notch" at
 * 13:26:58.535, the card closed at 59.290, "Notch drop zone shown" at 59.697 and the catcher at 13:27:00.692 — the press
 * that STARTED the screenshot drag closed the card; the mouse-button read said "up" during that drag). Main decides with
 * what it saw itself: the card stays when a drag reached the notch (the drop zone or the catcher) after the press began;
 * a plain click away closes it once DRAG_GRACE_MS have passed without one. PURE.
 */
export const DRAG_GRACE_MS = 3_000
export function airdropPressVerdict(o: { pressAt: number; dragNearAt: number | null; now: number }): 'keep' | 'wait' | 'close' {
  if (o.dragNearAt !== null && o.dragNearAt >= o.pressAt - 200) return 'keep'
  return o.now - o.pressAt < DRAG_GRACE_MS ? 'wait' : 'close'
}
