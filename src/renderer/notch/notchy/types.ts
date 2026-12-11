// What every Notchy screen component takes (NotchyStage.tsx dispatches on view.screen).
import type { NotchyView } from '../../../shared/notchy-view'

/**
 * What a click on a Notchy screen asks main to do. Main acts (media keys, the calendar link, the timer); the screen
 * never does anything itself, and a click never activates a Notchy window (notch-never-activates-wiring.test.ts).
 */
export type NotchyAction =
  | 'expand' | 'collapse' | 'close'
  | 'play-pause' | 'next' | 'previous'
  | 'join' | 'decline'
  /** `timer-start` from the set card carries the ruler's minutes as index (timer-v2); without one it starts what is set. */
  | 'timer-pause' | 'timer-close' | 'timer-start' | 'timer-repeat' | 'timer-stop'
  /** A length on the set card; index = minutes. */
  | 'timer-preset'
  | 'focus-end' | 'focus-toggle' | 'focus-pause'
  /** Focus v2's set card (timer-v2, 2026-11-13): Start, index = the ruler's minutes; the name says the mode. */
  | 'focus-start' | 'pomodoro-start'
  | 'later' | 'show'
  | 'airdrop-pick' | 'airdrop-accept' | 'airdrop-decline' | 'shelf-open'
  /** The pill's Home, from any card: the way back (spec §16). */
  | 'tab-home'
  /** The lock on the open notch (the agents notch's own button and rule, shared/notch-hold.ts). */
  | 'notch-lock'
  /** Home's "Next meeting" tile before Calendar is allowed: asks macOS (only ever on his click). */
  | 'calendar-allow'
  /** The end card's rows (index = the row): its main answer, its plain second one; the broken line's click. */
  | 'missed-main' | 'missed-other' | 'broken-open'
  /** The broken line's one answer ("Fix with Claude"). */
  | 'broken-fix'
  /** Home (spec §16): a click on a part opens its own card in place — the player, the meeting tile, the shelf tile, a running timer or focus tile. */
  | 'open-music' | 'open-meeting' | 'open-shelf' | 'open-timer' | 'open-focus'
  /** A side bubble (shared/notchy-bubbles.ts, 2026-11-14): open that thing's card, whatever the notch shows. */
  | 'bubble-focus' | 'bubble-timer' | 'bubble-music'
  /** The Spotify card's lyrics button: into the lyrics layout, and back (music-home-lyrics.html v6). */
  | 'lyrics'
  /** A click on the song (art, title, artist): open Spotify or Music (MusicParts.tsx openPlayer). */
  | 'open-player'
  /** The song's bar, dragged and let go: index = the second to play from (MusicParts.tsx Scrub). */
  | 'seek'
  /** Home's quick toggles (HomeScreen.tsx): AirDrop (opens Finder's AirDrop window), Mute, Dark. */
  | 'open-airdrop' | 'toggle-mute' | 'toggle-dark'
  /** The Today list: `todo-add` with text = the words; `todo-toggle` / `todo-remove` with index = the row. */
  | 'todo-add' | 'todo-toggle' | 'todo-remove'
  /** Edit mode: `home-order` with text = the ids in order ("music,date,…"); `home-layout` with text = the layout name (all, pages). */
  | 'home-order' | 'home-layout'
  /** Edit / Done: logged only (text = on or off), so a try says whether the click landed. */
  | 'home-edit'
  /** The idle music tile: Play (the app last heard), list Apple Music's playlists, play one (index = its row). */
  | 'music-play' | 'music-playlists' | 'music-playlist'
  /** The music card's Shuffle (flips the player's), and its Queue view opening (main reads up next). */
  | 'shuffle' | 'music-queue'

export interface ScreenProps<S extends NotchyView['screen']> {
  view: Extract<NotchyView, { screen: S }>
  /** The final frame, no motion (headless renders, e2e `?still`). */
  still: boolean
  /** Reduce Motion or Settings → Notchy "Reduce animation": fades only, a still meter. */
  reduce: boolean
  /** `text`: the words of a Today line, or Home's order / layout (Home v2); nothing else carries one. */
  act: (action: NotchyAction, index?: number, text?: string) => void
}
