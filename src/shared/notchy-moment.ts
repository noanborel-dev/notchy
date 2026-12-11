// May a Notchy moment show now? (2026-11-12). Spec §2 anti-goals: "Covering a dictation. Recording, processing and
// paste always win the notch (agentMayPaint)", and §3C: "never with Do Not Disturb on except meeting/focus themselves".
//
// The busy set below, so a dictation
// is protected from Notchy by the same rule that protects it from the agents. A moment refused here is dropped,
// never queued: a "connected" card two minutes late is wrong, and the state it showed is in the snapshot anyway.
//
// PURE: notchy-moment.test.ts.

/** A dictation owns the notch in these states (recording through the paste's clipboard drawer). */
const DICTATION_BUSY_STATES: ReadonlySet<string> = new Set(['recording', 'stopping', 'processing', 'clipboard'])

/** Things that pop on their own (an event) or answer the user (a key). */
export type NotchyMoment =
  /** AirPods just connected: the card with battery rings. */
  | 'airpods'
  /** A charger went in or out; low battery; full. */
  | 'charging'
  /** A volume or brightness key the user just pressed (the HUD). */
  | 'hud'
  /** A meeting is about to start: the countdown with Join. */
  | 'meeting'
  /** Another track started. */
  | 'music'
  /** Focus timer and meeting mode: their own start, end and summary. */
  | 'focus'

export interface MomentContext {
  /** main's currentState: 'idle', 'recording', 'stopping', 'processing', 'clipboard', 'done', notices… */
  currentState: string
  /** What the notch shows now (index.ts shownState): 'idle', 'done', 'agent:…', a notice. */
  shownState: string
  /** Notchy's one Do Not Disturb (settings.agentDnd), which focus and meeting mode turn on. */
  dnd: boolean
  /** Settings → Notchy → Pop-ups. Off: only the HUD (the user's own key) and focus/meeting mode show. */
  popUps: boolean
  /** The user has a card or list open on the notch (hubPanelOpen): a pop-up would replace what they are reading. */
  panelOpen: boolean
}

export function notchyMayShow(m: NotchyMoment, c: MomentContext): boolean {
  if (DICTATION_BUSY_STATES.has(c.currentState)) return false
  // Focus and meeting mode are what turned Do Not Disturb on; their own moments always show.
  if (m === 'focus') return true
  // The HUD answers a key the user just pressed (Apple's HUD would have shown); it shows over an open card too,
  // and in Do Not Disturb, which holds pings, not answers.
  if (m === 'hud') return true
  if (c.dnd || !c.popUps || c.panelOpen) return false
  // Pop-ups wait for a notch at rest: never over a notice, the summary, the typing nudge or an agent's question.
  return c.currentState === 'idle' && (c.shownState === 'idle' || c.shownState.startsWith('notchy:'))
}

/** Which moment a Notchy screen is when the Mac raises it (the painter's `auto` shows). PURE. */
export function momentOfScreen(screen: string): NotchyMoment {
  switch (screen) {
    case 'airpods': return 'airpods'
    case 'charging': return 'charging'
    case 'volume': return 'hud'
    case 'meetings': return 'meeting'
    case 'music': return 'music'
    case 'focus': case 'meetingmode': return 'focus'
    // Anything else the Mac raises waits for a notch at rest, like a pop-up.
    default: return 'charging'
  }
}
