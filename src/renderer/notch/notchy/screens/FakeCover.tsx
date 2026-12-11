// The invented album cover from the passed music mockup ("Paper Planes Over Lisbon" — Maren Vale, both invented):
// drawn when no real artwork came from the Mac (the dev fake source, headless renders, the e2e harness). Ported
// verbatim from docs/design/notchy/mockups/music.html cover(); ids are made unique per use so two covers never share
// a gradient.
import { useId } from 'react'

const SVG = `<svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
<defs>
  <linearGradient id="\${id}sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#222a52"/><stop offset=".30" stop-color="#6e4068"/>
    <stop offset=".56" stop-color="#d4674d"/><stop offset=".72" stop-color="#f0a96a"/><stop offset=".80" stop-color="#f7d49a"/>
  </linearGradient>
  <radialGradient id="\${id}sun" cx="248" cy="300" r="150" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff3cf" stop-opacity="1"/><stop offset=".18" stop-color="#ffd58e" stop-opacity=".9"/>
    <stop offset=".55" stop-color="#ffab6c" stop-opacity=".25"/><stop offset="1" stop-color="#ff9e6a" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="\${id}riv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a3b58"/><stop offset=".5" stop-color="#2d2548"/><stop offset="1" stop-color="#151633"/></linearGradient>
  <linearGradient id="\${id}city" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b1f1e"/><stop offset="1" stop-color="#1a1012"/></linearGradient>
  <linearGradient id="\${id}hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a3f52"/><stop offset="1" stop-color="#4c2a3d"/></linearGradient>
  <linearGradient id="\${id}pl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e8e3ea"/></linearGradient>
  <linearGradient id="\${id}pl2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#cfc6d6"/><stop offset="1" stop-color="#a99aae"/></linearGradient>
  <filter id="\${id}grain" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency=".95" numOctaves="2" seed="7" result="n"/>
    <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .14 0"/>
  </filter>
  <filter id="\${id}soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter>
  <filter id="\${id}sh" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>
</defs>
<rect width="400" height="400" fill="url(#\${id}sky)"/>
<rect width="400" height="400" fill="url(#\${id}sun)"/>
<circle cx="248" cy="300" r="22" fill="#fff6dd"/>
<!-- far hills across the river -->
<path d="M0 286 C60 270 110 282 160 272 C210 262 250 280 300 270 C340 263 370 272 400 266 L400 320 L0 320 Z" fill="url(#\${id}hill)" opacity=".85"/>
<!-- city: rooftops, a church tower, a dome -->
<path d="M0 320 L0 296 L18 296 L18 286 L30 286 L30 300 L52 300 L52 282 L70 282 L70 296 L88 296 L88 276 L96 270 L104 276 L104 296 L124 296 L124 288 L140 288 L140 302 L160 302 L160 284 L176 284 L176 294 L200 294 L200 280 L206 262 L212 280 L212 294 L232 294 L232 286 L256 286 L256 300 L280 300 L280 290 C286 272 302 272 308 290 L308 300 L330 300 L330 284 L350 284 L350 296 L372 296 L372 288 L400 288 L400 322 Z" fill="url(#\${id}city)"/>
<!-- windows -->
<g fill="#ffd9a0" opacity=".75"><rect x="34" y="304" width="2.4" height="3"/><rect x="58" y="288" width="2.4" height="3"/><rect x="92" y="282" width="2.4" height="3"/><rect x="146" y="292" width="2.4" height="3"/><rect x="238" y="290" width="2.4" height="3"/><rect x="336" y="288" width="2.4" height="3"/><rect x="380" y="292" width="2.4" height="3"/><rect x="180" y="288" width="2.4" height="3"/></g>
<!-- river -->
<rect x="0" y="320" width="400" height="80" fill="url(#\${id}riv)"/>
<g stroke="#ffc48a" stroke-opacity=".55" stroke-linecap="round">
  <path d="M236 328h26" stroke-width="2"/><path d="M228 338h38" stroke-width="1.6" stroke-opacity=".4"/><path d="M240 350h22" stroke-width="1.4" stroke-opacity=".3"/><path d="M222 364h50" stroke-width="1.2" stroke-opacity=".2"/>
  <path d="M60 334h30" stroke-width="1" stroke-opacity=".18"/><path d="M320 346h40" stroke-width="1" stroke-opacity=".16"/>
</g>
<!-- the bridge -->
<g stroke="#1a1014" fill="none"><path d="M0 312 L400 304" stroke-width="2.2"/><path d="M122 330 V296 M126 330 V296" stroke-width="2"/><path d="M296 330 V292 M300 330 V292" stroke-width="2"/><path d="M0 300 C60 318 100 318 124 296 C180 320 240 320 298 292 C340 312 370 312 400 296" stroke-width="1.1" stroke-opacity=".8"/></g>
<!-- flight path -->
<path d="M46 232 C90 190 130 176 176 150 C214 128 236 118 266 118" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.2" stroke-dasharray="3 6" stroke-linecap="round"/>
<!-- paper plane -->
<g transform="translate(282 104) rotate(-16)">
  <path d="M-46 24 L50 -8 L-6 30 Z" fill="#2a1e2a" opacity=".28" filter="url(#\${id}sh)" transform="translate(4 10)"/>
  <path d="M-48 20 L52 -12 L-4 26 Z" fill="url(#\${id}pl)"/>
  <path d="M-48 20 L-4 26 L-10 40 Z" fill="url(#\${id}pl2)"/>
  <path d="M52 -12 L-4 26 L-10 40 L-6 22 Z" fill="#d9d0dc" opacity=".9"/>
  <path d="M-48 20 L52 -12" stroke="#b9adbf" stroke-width=".8"/>
</g>
<!-- type -->
<g font-family="Georgia, 'Times New Roman', serif" fill="#fff">
  <text x="34" y="52" font-size="16" letter-spacing="5.5" opacity=".92">MAREN VALE</text>
  <text x="34" y="350" font-size="25" letter-spacing="1.6" opacity=".96">PAPER PLANES</text>
  <text x="34" y="372" font-size="12.5" letter-spacing="4.4" opacity=".82">OVER LISBON</text>
</g>
<rect width="400" height="400" filter="url(#\${id}grain)" opacity=".9"/>
</svg>`

export function FakeCover(): JSX.Element {
  const id = 'c' + useId().replace(/[^a-zA-Z0-9]/g, '')
  return <span style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: SVG.split('${id}').join(id) }} />
}
