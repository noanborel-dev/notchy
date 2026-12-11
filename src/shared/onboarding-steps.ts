// The first-launch walk: the avatar's show (what Notchy does), then Accessibility on its own screen, only when it is
// not already given. Both can be skipped; closing the window counts as done.
//
// PURE. onboarding-steps.test.ts.

export type OnboardingStep = 'show' | 'accessibility'

export const ONBOARDING_STEPS: readonly OnboardingStep[] = ['show', 'accessibility']

export function stepsFor(p: { axGranted: boolean }): OnboardingStep[] {
  return ONBOARDING_STEPS.filter((s) => (s === 'accessibility' ? !p.axGranted : true))
}

export function nextStep(steps: readonly OnboardingStep[], at: OnboardingStep): OnboardingStep | null {
  const i = steps.indexOf(at)
  return i >= 0 && i + 1 < steps.length ? steps[i + 1] : null
}

/** The avatar's show, in order. No Spotify running → the play, dance and pause scenes are skipped (Review Focus 2):
 *  Spotify is never launched to make the show work. */
export type AvatarScene = 'drip' | 'land' | 'press-play' | 'dance' | 'pause' | 'point-airdrop' | 'point-battery' | 'point-more'

export function avatarScenes(o: { spotify: boolean }): AvatarScene[] {
  const play: AvatarScene[] = o.spotify ? ['press-play', 'dance', 'pause'] : []
  return ['drip', 'land', ...play, 'point-airdrop', 'point-battery', 'point-more']
}

/** How long each scene holds, in ms: playful but quick. Reduce motion holds each still frame briefly instead. */
export const SCENE_MS: Record<AvatarScene, number> = {
  drip: 900, land: 600, 'press-play': 700, dance: 2200, pause: 600, 'point-airdrop': 1100, 'point-battery': 1100, 'point-more': 1300,
}

/** The avatar's play and pause: Spotify only, and only when System Events' process list already names it (the caller
 *  runs PROCS_SCRIPT first; shared/now-playing.ts runningMusicApps). Never launches Spotify, never falls back to Music:
 *  null → the show skips the play scene. */
export function spotifyScript(op: 'play' | 'pause', running: readonly string[]): string | null {
  return running.includes('Spotify') ? `tell application "Spotify" to ${op}` : null
}

/** Press play only on a running Spotify that is not already playing; the show pauses only what it started. */
export function playPlan(running: readonly string[], state: string): { play: boolean } {
  return { play: running.includes('Spotify') && state.trim() !== 'playing' }
}

/** Spotify's player state, asked only after PROCS_SCRIPT named it running (naming it would otherwise launch it). */
export const SPOTIFY_STATE_SCRIPT = 'tell application "Spotify" to return player state as string'

/** Accessibility's own pane in System Settings. A fixed link, never one a page supplies. */
export const ACCESSIBILITY_PANE = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'
