import { describe, it, expect } from 'vitest'
import { callLink, findCallLink, linksIn, nextMeeting, nextWake, unwrapLink, sameMeeting, LEAD_MS } from './notchy-meeting'
import type { RawCalendarEvent } from './notchy-events'

// The shapes are the real ones each service writes into an invite (as received in Apple Calendar from Google, Zoom's
// add-in, Teams and Outlook); every code, id and title is invented.
const GOOGLE_NOTES = `Weekly sync on the launch.

-::~:~::~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~::~:~::-
Join with Google Meet: https://meet.google.com/qwe-rtyu-iop
Or dial: ‪(US) +1 555-010-0199‬ PIN: ‪123456789‬#
More phone numbers: https://tel.meet/qwe-rtyu-iop?pin=123456789

Learn more about Meet at: https://support.google.com/a/users/answer/9282720

Please do not edit this section.
-::~:~::~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~::~:~::-`

const TEAMS_NOTES = `________________________________________________________________________________
Microsoft Teams meeting
Join on your computer, mobile app or room device
Click here to join the meeting<https://teams.microsoft.com/l/meetup-join/19%3ameeting_ZmFrZS1pZA%40thread.v2/0?context=%7b%22Tid%22%3a%22abc%22%7d>
Meeting ID: 123 456 789 012
Passcode: aB3cD4
Download Teams<https://www.microsoft.com/en-us/microsoft-teams/download-app> | Join on the web<https://www.microsoft.com/microsoft-teams/join-a-meeting>
________________________________________________________________________________`

const SAFELINK = 'https://nam12.safelinks.protection.outlook.com/?url=https%3A%2F%2Fus02web.zoom.us%2Fj%2F85012345678%3Fpwd%3DaBcD&data=05%7C02&reserved=0'

const T0 = Date.UTC(2026, 10, 12, 15, 0) // 15:00 UTC
const MIN = 60_000

function ev(over: Partial<RawCalendarEvent>): RawCalendarEvent {
  return { id: 'e', title: 'Sync', start: T0, end: T0 + 30 * MIN, allDay: false, declined: false, canceled: false, url: '', location: '', notes: '', color: '#2e5697', ...over }
}

describe('finding the call link', () => {
  it('Google Meet in the notes, past the dial-in links', () => {
    expect(findCallLink({ url: '', location: '', notes: GOOGLE_NOTES })).toEqual({ link: 'https://meet.google.com/qwe-rtyu-iop', provider: 'meet' })
  })
  it('Teams inside <…> in the notes, not the download link after it', () => {
    const hit = findCallLink({ url: '', location: '', notes: TEAMS_NOTES })
    expect(hit?.provider).toBe('teams')
    expect(hit?.link.startsWith('https://teams.microsoft.com/l/meetup-join/19%3ameeting_')).toBe(true)
  })
  it('Zoom in the location', () => {
    expect(findCallLink({ url: '', location: 'https://us02web.zoom.us/j/85012345678?pwd=aBcD', notes: '' }))
      .toEqual({ link: 'https://us02web.zoom.us/j/85012345678?pwd=aBcD', provider: 'zoom' })
  })
  it('the URL field wins over the notes', () => {
    expect(findCallLink({ url: 'https://zoom.us/j/111', location: '', notes: GOOGLE_NOTES })?.provider).toBe('zoom')
  })
  it('unwraps Outlook safelinks and Google redirects', () => {
    expect(unwrapLink(SAFELINK)).toBe('https://us02web.zoom.us/j/85012345678?pwd=aBcD')
    expect(callLink(SAFELINK)).toEqual({ link: 'https://us02web.zoom.us/j/85012345678?pwd=aBcD', provider: 'zoom' })
    expect(callLink('https://www.google.com/url?q=https://meet.google.com/abc-defg-hij&sa=D')?.provider).toBe('meet')
  })
  it('a doc or agenda link is never a Join', () => {
    expect(findCallLink({ url: 'https://docs.google.com/document/d/1x', location: 'Room 4', notes: 'Agenda: https://example.com/a' })).toBeNull()
    expect(callLink('https://meet.google.com/')).toBeNull()
    expect(callLink('https://zoom.us/pricing')).toBeNull()
  })
  it('Teams personal, Webex and FaceTime', () => {
    expect(callLink('https://teams.live.com/meet/9876543210?p=xyz')?.provider).toBe('teams')
    expect(callLink('https://acme.webex.com/meet/jdoe')?.provider).toBe('webex')
    expect(callLink('https://facetime.apple.com/join#v=1&p=abc&k=def')?.provider).toBe('facetime')
  })
  it('an http link comes back as https', () => {
    expect(callLink('http://zoom.us/j/123')?.link).toBe('https://zoom.us/j/123')
  })
  it('stops a link at the punctuation around it', () => {
    expect(linksIn('Join (https://zoom.us/j/1). Or https://meet.google.com/abc-defg-hij, thanks')).toEqual(['https://zoom.us/j/1', 'https://meet.google.com/abc-defg-hij'])
  })
})

describe('nextMeeting', () => {
  const meet = ev({ id: 'm', notes: GOOGLE_NOTES })
  it('shows from 30 minutes before', () => {
    expect(nextMeeting([meet], T0 - LEAD_MS - 1)).toBeNull()
    expect(nextMeeting([meet], T0 - LEAD_MS)).toMatchObject({ id: 'm', provider: 'meet', link: 'https://meet.google.com/qwe-rtyu-iop' })
  })
  it('stays 10 minutes after the start for late joiners, never past the end', () => {
    expect(nextMeeting([meet], T0 + 9 * MIN)?.id).toBe('m')
    expect(nextMeeting([meet], T0 + 10 * MIN)).toBeNull()
    expect(nextMeeting([ev({ end: T0 + 5 * MIN })], T0 + 6 * MIN)).toBeNull()
  })
  it('skips all-day, declined and cancelled events', () => {
    for (const e of [ev({ allDay: true }), ev({ declined: true }), ev({ canceled: true })]) expect(nextMeeting([e], T0 - MIN)).toBeNull()
  })
  it('back to back: the one just started wins, then the next one', () => {
    const a = ev({ id: 'a', start: T0, end: T0 + 30 * MIN })
    const b = ev({ id: 'b', start: T0 + 15 * MIN, end: T0 + 45 * MIN })
    expect(nextMeeting([b, a], T0 + 2 * MIN)?.id).toBe('a')
    expect(nextMeeting([b, a], T0 + 6 * MIN)?.id).toBe('b')
  })
  it('a meeting without a link still shows, with no Join', () => {
    expect(nextMeeting([ev({ location: 'Room 4' })], T0 - MIN)).toMatchObject({ link: null, provider: null })
  })
})

describe('nextWake', () => {
  it('wakes at the next edge of a window', () => {
    const e = ev({})
    expect(nextWake([e], T0 - 60 * MIN)).toBe(T0 - LEAD_MS)
    expect(nextWake([e], T0 - LEAD_MS)).toBe(T0)
    expect(nextWake([e], T0 + MIN)).toBe(T0 + 5 * MIN)
    expect(nextWake([e], T0 + 11 * MIN)).toBe(T0 + 30 * MIN)
  })
  it('with nothing ahead, looks again within 6 hours', () => {
    expect(nextWake([], T0)).toBe(T0 + 6 * 60 * MIN)
  })
})

describe('sameMeeting', () => {
  it('is false when the link changed', () => {
    const a = nextMeeting([ev({ url: 'https://zoom.us/j/1' })], T0 - MIN)
    const b = nextMeeting([ev({ url: 'https://zoom.us/j/2' })], T0 - MIN)
    expect(sameMeeting(a, a)).toBe(true)
    expect(sameMeeting(a, b)).toBe(false)
    expect(sameMeeting(null, null)).toBe(true)
  })
})
