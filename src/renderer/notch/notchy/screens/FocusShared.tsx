// What the Focus timer, Meeting mode and Home share: the 310-wide compact (185 notch + 62.5 each side), the moon.fill,
// and the Focus colour. Their end card is MissedCard.tsx; the focus timer's cards are TimerParts.tsx (timer-v2). Both
// screens only DRAW; Notchy's one Do Not Disturb is main's (notchy-view.ts notchyMayShow).
//
// The colour is Apple's Focus indigo — systemIndigo in dark, #5E5CE6 — with the moon white on a filled indigo disc, as
// macOS's Do Not Disturb row draws it. The owner's one change to the approved timer-v2 design (2026-11-13: "I don't
// like the focus color. I would do something more like Apple's purple Do Not Disturb, like the moon kind of thing");
// it replaced the magenta sampled from the macOS 27 asset everywhere focus shows (the ruler, the start
// pill, the running border, the moon, Home's Focus tile).
import { useId } from 'react'

export const COMPACT = { w: 310, h: 32, r: 16 } as const

/** Apple's Focus indigo (systemIndigo, dark). */
export const FOCUS = '#5E5CE6'
export const FOCUS_RGB = [94, 92, 230] as const

/** moon.fill: a disc with a second disc bitten out of its upper right (horns up-right, as in the asset). */
export function Moon({ colour }: { colour: string }): JSX.Element {
  const id = 'mn' + useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg viewBox="0 0 20 20">
      <defs><mask id={id}><rect width="20" height="20" fill="#fff" /><circle cx="13.6" cy="6.8" r="7.5" fill="#000" /></mask></defs>
      <circle cx="9" cy="10.6" r="8.6" fill={colour} mask={`url(#${id})`} />
    </svg>
  )
}

/** The Do Not Disturb mark: the white moon on a filled indigo disc (the moon above at 0.6 about the disc's centre). */
export function MoonBadge({ size = 20 }: { size?: number }): JSX.Element {
  const id = 'mb' + useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} style={{ display: 'block' }}>
      <defs><mask id={id}><rect width="20" height="20" fill="#fff" /><circle cx="12.16" cy="8.08" r="4.5" fill="#000" /></mask></defs>
      <circle cx="10" cy="10" r="10" fill={FOCUS} />
      <circle cx="9.4" cy="10.36" r="5.16" fill="#fff" mask={`url(#${id})`} />
    </svg>
  )
}
