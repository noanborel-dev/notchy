// Notchy, the avatar (look A, approved 2026-11-29: docs/design/avatar-a.png): a glossy black notch-shaped blob with two
// white eyes and two short legs. Shapes copied from the approved picture's SVG. `look` turns the pupils; the pose
// classes (avatar.css) do the moving, and Reduce motion stills them.
import type { CSSProperties } from 'react'

export type AvatarPose = 'idle' | 'drip' | 'land' | 'press' | 'dance' | 'point'

export function Notchy({ size = 120, pose = 'idle', look = 0, style }: { size?: number; pose?: AvatarPose; look?: number; style?: CSSProperties }) {
  const dx = Math.max(-1, Math.min(1, look)) * 6
  return (
    <svg className={`notchy-avatar pose-${pose}`} width={size} height={size * 0.85} viewBox="-100 -72 200 170" style={style} aria-label="Notchy">
      <defs>
        <radialGradient id="nb-body" cx="35%" cy="25%" r="85%"><stop offset="0" stopColor="#26262c" /><stop offset=".5" stopColor="#0a0a0c" /><stop offset="1" stopColor="#000" /></radialGradient>
        <linearGradient id="nb-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".7" /><stop offset=".4" stopColor="#fff" stopOpacity=".05" /><stop offset="1" stopColor="#8fa0ff" stopOpacity=".35" /></linearGradient>
      </defs>
      <g className="nb-legs">
        <rect className="nb-leg nb-leg-l" x="-34" y="52" width="22" height="34" rx="11" fill="#000" stroke="url(#nb-rim)" strokeWidth="1.5" />
        <rect className="nb-leg nb-leg-r" x="12" y="52" width="22" height="34" rx="11" fill="#000" stroke="url(#nb-rim)" strokeWidth="1.5" />
      </g>
      <g className="nb-body">
        <rect x="-92" y="-62" width="184" height="128" rx="50" fill="url(#nb-body)" stroke="url(#nb-rim)" strokeWidth="2.5" />
        <path d="M-62 -40 Q-30 -56 20 -52" stroke="#fff" strokeOpacity=".35" strokeWidth="7" strokeLinecap="round" fill="none" />
        <g className="nb-eyes">
          <ellipse cx="-30" cy="-2" rx="15" ry="21" fill="#fff" />
          <ellipse cx="30" cy="-2" rx="15" ry="21" fill="#fff" />
          <circle cx={-30 + dx} cy="4" r="7" fill="#000" />
          <circle cx={30 + dx} cy="4" r="7" fill="#000" />
        </g>
      </g>
    </svg>
  )
}
