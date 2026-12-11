// The dev fake event source for Notchy's screens (spec §5 piece 2: "driven by a fake event source first, then the real
// one"). One scenario per passed render: every screen in every state its mockup has, with the mockup's own invented
// data — so the dev notch, the e2e harness and the preview renderer (scripts/notchy-preview) all draw the same frames
// the reviewer passed (docs/design/notchy/renders/<screen>-<state>.jpg).
//
// Switched on in a dev build with NOTCHY_NOTCHY_FAKE=1 (main/notchy-fake-source.ts), never in a packaged one.
// Every name is invented (CLAUDE.md, "Every example that ships is invented"). PURE; notchy-fake.test.ts.
import { NOTCHY_STATES, type NotchyScreen, type NotchyView } from './notchy-view'

export interface NotchyScenario { id: string; view: NotchyView; /** How long the dev source holds it before the next, ms. */ holdMs: number }

const MUSIC = { title: 'Paper Planes Over Lisbon', artist: 'Maren Vale', elapsed: 155, duration: 246, playing: true, source: 'apple' as const }
// The lyrics card's window (home-v2 lyrics.html, the hero frame at 2:35 on the fifth line): every word invented.
const LYRICS_WINDOW = { lines: ['and let it drift above the river light', 'Seven bridges, one of them is mine', 'the city hums a tune it half remembers', 'Paper planes over Lisbon', 'catch the wind and never come back down', 'I wrote your name along the folded edge', 'and threw it where the tramlines meet the sky'], current: 3 }
// Home v2's sample (home.js state): the batteries, the toggles as drawn, the Today list.
const HOME = {
  battery: { level: 75, charging: true },
  airpods: { left: 62, right: 62, case: 38 },
  toggles: { airdrop: false, mute: false, dark: true },
  todos: [{ id: 't1', text: 'Pick up the charger', done: false }, { id: 't2', text: 'Record the new demo', done: false }, { id: 't3', text: 'Reply to the App Store review', done: false }],
}
const MEETING = { title: 'Design review', start: '9:45', end: '10:15 AM', app: 'Google Meet', mins: 5, url: 'https://meet.google.com/abc-defg-hij' }
/** Home v2's date tile shows the meeting as the board draws it: "7:00 PM · Zoom". */
const HOME_MEETING = { ...MEETING, start: '7:00 PM', end: '7:30 PM', app: 'Zoom', mins: 125 }
const PEOPLE = [
  { initials: 'SR', tint: 'blue' as const, name: 'Sam Rivera', device: 'iPhone' },
  { initials: 'LO', tint: 'lavender' as const, name: 'Lena Okafor', device: 'MacBook Air' },
  { initials: 'TM', tint: 'pink' as const, name: 'Theo Marsh', device: 'iPad' },
]
const FILE = { name: 'Site Plan.pdf', kind: 'pdf' as const }
// The shared end card's rows, as missed/missed.html v3 draws them (ranked site down → money → an agent asking).
const MISSED = {
  length: '30 min',
  needYou: [
    { kind: 'down' as const, app: 'vercel', title: 'Site down', detail: 'shopbrew.co', answers: ['Fix with Claude'], broken: true },
    { kind: 'money' as const, app: 'stripe', title: 'Payout failed', detail: '$240', answers: ['Retry'], broken: true },
    { kind: 'ask' as const, app: 'claude', title: 'Ship the annual toggle?', answers: ['Yes', 'Not yet'] },
  ],
  rest: [
    { app: 'vercel', title: 'Deploy ready', detail: 'notchy-site' }, { app: 'claude', title: 'Tests green', detail: '42 passed' },
    { app: 'gmail', title: 'Inbox sorted', detail: '3 drafts' }, { app: 'codex', title: 'Onboarding copy', detail: 'Codex' },
    { app: 'stripe', title: 'Invoice paid', detail: 'Northwind' }, { app: 'backup', title: 'Backup done', detail: '2.1 GB' },
  ],
}

/** The two lines Home's music tile knows (2026-11-15: its lyrics button shows only when the song has lyrics). */
const HOME_LYRICS: [string, string] = ['Paper planes over Lisbon', 'catch the wind and never come back down']

/** The view for one screen in one state, with that mockup's data. */
export function fakeView(screen: NotchyScreen, state: string): NotchyView | null {
  if (!(NOTCHY_STATES[screen] as readonly string[]).includes(state)) return null
  switch (screen) {
    case 'home':
      // Home v2 (home.html): the widgets in the default order — `everything` every row, `pages` one row per page with
      // dots; `music` the player alone (Settings, "Music only").
      return { screen, state: state as 'everything', home: true, data: state === 'music'
        ? { music: { ...MUSIC, source: 'spotify', lyrics: HOME_LYRICS } }
        : { music: { ...MUSIC, lyrics: HOME_LYRICS }, meeting: { ...HOME_MEETING }, shelf: [FILE, { name: 'IMG_2841.jpg', kind: 'image' }], ...HOME, todos: HOME.todos.map((t) => ({ ...t })) } }
    case 'music':
      // The vinyl player (player.html) in the Music and Spotify looks; `lyrics` the lyrics card (lyrics.html) in the Music look.
      return { screen, state: state as 'expanded', data: { ...MUSIC, source: state === 'spotify' ? 'spotify' : 'apple', lyrics: ['Paper planes over Lisbon', 'catch the wind and never come back down'], lyricsWindow: { ...LYRICS_WINDOW, lines: [...LYRICS_WINDOW.lines] } } }
    case 'airpods':
      return { screen, state: state as 'pro', data: state === 'max'
        ? { name: 'AirPods Max', model: 'max', left: 100, right: 100, case: null, charging: { buds: true } }
        : { name: 'AirPods Pro', model: 'pro', left: 97, right: 97, case: 32, charging: { buds: true } } }
    case 'charging':
      return { screen, state: state as 'plug', data: { level: state === 'low' ? 20 : state === 'full' ? 100 : 75, drop: state === 'plug' || state === 'ring' || state === 'full' } }
    case 'volume':
      return { screen, state: state as 'volume', data: {
        kind: state === 'brightness' || state === 'brightmax' ? 'brightness' : state === 'airpods' ? 'airpods' : 'volume',
        level: state === 'max' || state === 'brightmax' ? 16 : state === 'zero' ? 0 : state === 'brightness' ? 12 : 10,
        muted: state === 'mute',
        playing: true,
      } }
    case 'meetings':
      return { screen, state: state as 'soon', data: { ...MEETING, mins: state === 'now' ? 0 : 5 } }
    case 'airdrop':
      return { screen, state: state as 'drop', data: {
        file: FILE,
        shelf: [FILE, { name: 'IMG_2841.jpg', kind: 'image' }, { name: 'Assets.zip', kind: 'doc' }],
        people: PEOPLE,
        from: state === 'receive' || state === 'done' ? 'Sam Rivera' : 'Ava Lindqvist',
        to: state === 'send' || state === 'send-done' ? 0 : undefined,
        progress: state === 'send' ? 0.62 : state === 'send-done' ? 1 : undefined,
        ear: 'shelf',
        // The real flow's cards (2026-11-15, notchy-airdrop-card.ts): one file going, and the failure's line.
        ...(state === 'sending' ? { count: 1 } : {}),
        ...(state === 'failed' ? { line: 'AirDrop didn’t send' } : {}),
      } }
    case 'timer':
      // "Timer", as Apple labels an unnamed one. The mockup's sample name "Tea" read as a stray word on the notch
      // (owner, 2026-11-12: "I don't know why here it says T E A"). The numbers are timer-v2's frames (2026-11-13):
      // the ruler at 15, the pill at 13:12 of 15:00.
      return { screen, state: state as 'running', data: { label: 'Timer', total: 900, remaining: state === 'set' ? 900 : state === 'done' ? 0 : 792 } }
    case 'focus': {
      // The set cards (timer-v2's focus.html, 25 at rest; `set-pomodoro` with Pomodoro chosen), the running pill at
      // 21:40 of 25:00 (focus-running.html), a Pomodoro break at 3:12 of its 5 minutes; the compact, hover and broken
      // lines keep focus.html v6's 24:12 of 45 with 8 held.
      const set = state === 'set' || state === 'set-pomodoro'
      const run = state === 'expanded' || state === 'break'
      return { screen, state: state as 'focus', data: {
        total: set ? 25 * 60 : state === 'expanded' ? 25 * 60 : state === 'break' ? 5 * 60 : 45 * 60,
        remaining: set ? 25 * 60 : state === 'expanded' ? 21 * 60 + 40 : state === 'break' ? 3 * 60 + 12 : 24 * 60 + 12,
        held: set ? 0 : 8, ends: set ? '' : '11:30',
        mode: state === 'set-pomodoro' || state === 'break' ? 'pomodoro' : set || run ? 'focus' : undefined,
        phase: state === 'break' ? 'break' : run ? 'focus' : undefined,
        broken: state === 'broken' ? { title: 'Site down', detail: 'shopbrew.co', app: 'vercel', answer: 'Fix with Claude' } : undefined,
        ended: state === 'ended' || state === 'more' ? MISSED : undefined,
      } }
    }
    case 'meetingmode':
      return { screen, state: state as 'joining', data: {
        meeting: 'Design review', held: 8, until: '11:30',
        broken: state === 'broken' ? { title: 'Site down', detail: 'shopbrew.co', app: 'vercel', answer: 'Fix with Claude' } : undefined,
        ended: state === 'after' || state === 'more' ? MISSED : undefined,
      } }
  }
}

/** Screens in the order the dev source walks them: what Apple lacks first (spec §1: shelf, AirPods, meeting Join). */
export const FAKE_ORDER: readonly NotchyScreen[] = ['home', 'airdrop', 'airpods', 'meetings', 'meetingmode', 'music', 'charging', 'volume', 'timer', 'focus']

/** Every scenario, `<screen>.<state>`. */
export const NOTCHY_SCENARIOS: readonly NotchyScenario[] = FAKE_ORDER.flatMap((screen) =>
  (NOTCHY_STATES[screen] as readonly string[]).map((state) => ({
    id: `${screen}.${state}`,
    view: fakeView(screen, state) as NotchyView,
    // A pop-up holds ~2 s in the real app (spec §3F); the dev walk gives every frame long enough to look at.
    holdMs: 4_000,
  })),
)

export function scenarioById(id: string): NotchyScenario | null {
  return NOTCHY_SCENARIOS.find((s) => s.id === id) ?? null
}

/** The scenario after `id` (wrapping), or the first. */
export function nextScenario(id: string | null): NotchyScenario {
  const i = id ? NOTCHY_SCENARIOS.findIndex((s) => s.id === id) : -1
  return NOTCHY_SCENARIOS[(i + 1) % NOTCHY_SCENARIOS.length]
}
