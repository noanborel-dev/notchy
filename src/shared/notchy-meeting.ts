// The next meeting for Notchy (2026-11-12): which calendar event the card shows, its call link, and when to look
// again. Spec §2.6 ("Next meeting: countdown + one Join") and §3A ("Calendar").
//
// The calendar is read on the Mac through EventKit (native/notchy-kit), which already holds the user's Google,
// iCloud and Exchange accounts: no Google sign-in, nothing leaves the Mac. The helper sends the next 24 hours raw;
// everything that decides lives here, tested.
//
// THE LINK. Invites carry the call link in different places: Google puts "Join with Google Meet: <link>" in the
// notes (and the URL field is empty), Zoom's add-in puts it in the location, Teams puts it in the notes wrapped in
// <…>, and Outlook rewrites links through safelinks. So: the event's URL first, then its location, then its notes;
// the first link of a known call service wins; a redirect wrapper (Outlook safelinks, google.com/url) is unwrapped
// first. A link that is not a call (a doc, an agenda) is never a Join.
//
// WHEN. A meeting shows from 30 minutes before it starts until 10 minutes after (people join late), and never after
// it ends. When two overlap, one that started in the last 5 minutes wins (you are joining it); otherwise the next
// one to start. The helper is woken once at the next moment that answer can change: no polling.
//
// PURE: notchy-meeting.test.ts.

import type { Meeting, MeetingProvider, RawCalendarEvent } from './notchy-events'

export const LEAD_MS = 30 * 60_000
export const LATE_JOIN_MS = 10 * 60_000
const JUST_STARTED_MS = 5 * 60_000
/** Even with nothing on the calendar, look again within this (a day rolls over; a new event's own change wakes it sooner). */
const MAX_WAKE_MS = 6 * 60 * 60_000

interface Provider { id: MeetingProvider; test: RegExp }

/** Hosts of call services, matched on the link's host and path. Order is only for reading. */
const PROVIDERS: Provider[] = [
  { id: 'meet', test: /^meet\.google\.com\/[a-z]{3,4}-[a-z]{4}-[a-z]{3,4}\b/i },
  { id: 'meet', test: /^meet\.google\.com\/lookup\//i },
  { id: 'zoom', test: /^([a-z0-9-]+\.)?zoom(gov)?\.us\/(j|my|w|s|wc\/join)\//i },
  { id: 'teams', test: /^teams\.microsoft\.com\/(l\/meetup-join|meet)\//i },
  { id: 'teams', test: /^teams\.live\.com\/meet\//i },
  { id: 'webex', test: /^[a-z0-9-]+\.webex\.com\/(meet|join|[a-z0-9-]+\/j\.php|wbxmjs)\b/i },
  { id: 'facetime', test: /^facetime\.apple\.com\/join\b/i },
  { id: 'other', test: /^(whereby\.com|around\.co|meet\.jit\.si|app\.chime\.aws|gather\.town|app\.slack\.com\/huddle)\//i },
]

/** Every http(s) link in a piece of text, in order. Stops at whitespace, quotes, angle brackets and a closing bracket. */
export function linksIn(text: string): string[] {
  const out: string[] = []
  const re = /https?:\/\/[^\s<>"'()[\]{}]+/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) out.push(m[0].replace(/[.,;:!?]+$/, ''))
  return out
}

/** Outlook safelinks and Google's /url redirects hide the real link in a query parameter. */
export function unwrapLink(link: string): string {
  let u: URL
  try { u = new URL(link) } catch { return link }
  const host = u.hostname.toLowerCase()
  if (host.endsWith('safelinks.protection.outlook.com')) {
    const inner = u.searchParams.get('url')
    if (inner) return unwrapLink(inner)
  }
  if ((host === 'www.google.com' || host === 'google.com') && u.pathname === '/url') {
    const inner = u.searchParams.get('q') ?? u.searchParams.get('url')
    if (inner) return unwrapLink(inner)
  }
  return link
}

/** A call link and its service, or null when the link is not a call. Always https in the answer. */
export function callLink(link: string): { link: string; provider: MeetingProvider } | null {
  const real = unwrapLink(link)
  let u: URL
  try { u = new URL(real) } catch { return null }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  const hostPath = (u.hostname + u.pathname).replace(/^www\./i, '')
  const hit = PROVIDERS.find(p => p.test.test(hostPath))
  if (!hit) return null
  u.protocol = 'https:'
  return { link: u.toString(), provider: hit.id }
}

/** The event's call link: its URL, then its location, then its notes. Null when none of them holds a call. */
export function findCallLink(e: Pick<RawCalendarEvent, 'url' | 'location' | 'notes'>): { link: string; provider: MeetingProvider } | null {
  for (const field of [e.url, e.location, e.notes]) {
    for (const l of linksIn(field ?? '')) {
      const hit = callLink(l)
      if (hit) return hit
    }
  }
  return null
}

/** May this event be a meeting card at all: timed, not declined, not cancelled. */
function counts(e: RawCalendarEvent): boolean {
  return !e.allDay && !e.declined && !e.canceled && e.end > e.start
}

/** Is it in its window right now: 30 minutes before its start until 10 minutes after, and before its end. */
function inWindow(e: RawCalendarEvent, now: number): boolean {
  return now >= e.start - LEAD_MS && now < Math.min(e.end, e.start + LATE_JOIN_MS)
}

/** The meeting the card shows now, or null. */
export function nextMeeting(events: readonly RawCalendarEvent[], now: number): Meeting | null {
  const live = events.filter(e => counts(e) && inWindow(e, now)).sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))
  if (live.length === 0) return null
  const justStarted = live.find(e => e.start <= now && now - e.start < JUST_STARTED_MS)
  const upcoming = live.find(e => e.start > now)
  const pick = justStarted ?? upcoming ?? live[0]
  const call = findCallLink(pick)
  return {
    id: pick.id,
    title: pick.title,
    start: pick.start,
    end: pick.end,
    link: call?.link ?? null,
    provider: call?.provider ?? null,
    color: pick.color,
    ...(pick.guests?.length ? { guests: pick.guests } : {}),
  }
}

/**
 * The next moment the answer of nextMeeting can change (ms since 1970): some event's 30-minutes-before, its
 * just-started edge, its late-join edge, or its end. At most 6 hours away. The helper sets one timer for it.
 */
export function nextWake(events: readonly RawCalendarEvent[], now: number): number {
  let best = now + MAX_WAKE_MS
  for (const e of events) {
    if (!counts(e)) continue
    for (const t of [e.start - LEAD_MS, e.start, e.start + JUST_STARTED_MS, e.start + LATE_JOIN_MS, e.end]) {
      if (t > now && t < best) best = t
    }
  }
  return best
}

/** Same meeting, same link, same time: no new event. */
export function sameMeeting(a: Meeting | null, b: Meeting | null): boolean {
  if (!a || !b) return a === b
  return a.id === b.id && a.title === b.title && a.start === b.start && a.end === b.end && a.link === b.link && a.color === b.color
    && (a.guests ?? []).map((g) => g.email).join() === (b.guests ?? []).map((g) => g.email).join()
}
