// "What you missed", fed for real (owner, 2026-11-13: every feature in): when focus or meeting mode ends, the card is
// built from what Do Not Disturb held — the agents' sessions that need him or finished meanwhile (agent-hub.ts
// hubMissedDigest, the Agents session's), and the Notchy moments the painter held back (AirPods connecting, the charger,
// a meeting starting). Ranked as the owner's rules say: something broken first, then money, then an agent asking, the
// rest folded. PURE; notchy-missed.test.ts.
import type { MissedCard, MissedDone, MissedItem, NotchyView } from './notchy-view'

/** What the agents hub reports for the period (agent-hub.ts hubMissedDigest; absent until the Agents session adds it). */
export interface AgentsDigest {
  needYou: { sessionId: string; title: string; line: string; options: string[] }[]
  done: { sessionId: string; title: string; line: string }[]
}

/** A Notchy moment Do Not Disturb held back: a row in the fold ("AirPods Pro connected"). */
export interface HeldMoment { screen: NotchyView['screen']; title: string; detail?: string; at: number }

/** The row a held Notchy moment becomes: its own words, never the screen's internals. PURE. */
export function heldMomentOf(v: NotchyView, at: number): HeldMoment | null {
  switch (v.screen) {
    case 'airpods': return { screen: v.screen, title: `${v.data.name} connected`, at }
    case 'charging': return { screen: v.screen, title: v.state === 'low' ? 'Low battery' : v.state === 'full' ? 'Charged' : 'Charging', detail: `${v.data.level}%`, at }
    case 'meetings': return { screen: v.screen, title: v.data.title, detail: `${v.data.start} · ${v.data.app}`, at }
    case 'timer': return v.state === 'done' ? { screen: v.screen, title: `${v.data.label} done`, at } : null
    default: return null
  }
}

/** The end card, or null when nothing waited (the card would be empty: the notch just goes home). PURE. */
export function missedCardFrom(o: { minutes: number; agents: AgentsDigest | null; held: readonly HeldMoment[] }): MissedCard | null {
  const needYou: MissedItem[] = (o.agents?.needYou ?? []).map((n) => ({
    kind: 'ask' as const, app: 'claude', title: n.title, detail: n.line || undefined, ref: n.sessionId,
    // The first offered answer is the row's main one, a second plain; none: the row opens the card ("Open").
    answers: n.options.length ? n.options.slice(0, 2) : ['Open'],
  }))
  const rest: MissedDone[] = [
    ...(o.agents?.done ?? []).map((d) => ({ app: 'claude', title: d.title, detail: d.line || undefined })),
    ...[...o.held].sort((a, b) => b.at - a.at).map((h) => ({ app: h.screen === 'meetings' ? 'calendar' : h.screen === 'charging' || h.screen === 'airpods' ? 'mac' : h.screen, title: h.title, detail: h.detail })),
  ]
  if (!needYou.length && !rest.length) return null
  return { length: `${Math.max(1, Math.round(o.minutes))} min`, needYou, rest }
}
