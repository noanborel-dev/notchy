// The drawn pictures of the AirDrop screen, ported from docs/design/notchy/mockups/airdrop.html (v4, passed): the
// AirDrop glyph, the tray, the share arrow, and the macOS file thumbnails (a rendered PDF page, an invented photo of
// dunes at dusk, the generic document icon with its extension) — invented stand-ins, never Apple's own art
// (docs/design/notchy/README.md). Gradient ids are made unique per use so two icons never share one.
import { useId, type ReactNode } from 'react'
import type { AirDropData } from '../../../../shared/notchy-view'

type FileKind = AirDropData['file']['kind']

/**
 * Apple's AirDrop symbol (2026-11-15, owner: "the logo on our Home is not at all the real logo. Please be exact").
 * The real one: the notch add-on renders the system symbol "airdrop" to a PNG mask at launch (main/notchy/airdrop-mark.ts),
 * which rides the view (AirDropData.mark, HomeData.airdropMark) and is remembered here, then painted in `colour` through
 * a CSS mask. Until it has arrived (or with no add-on): the same symbol traced — measured off a 400-px render of it on
 * macOS 26 (2026-11-15): three round-capped arcs centred on the dot, radii 5.98 / 10.55 / 15.10 and stroke 1.81 in a
 * 32-wide box, open at the BOTTOM (the gap ±33.7° / ±29.9° / ±28.4° either side of straight down, so the three ends line
 * up), the dot r 2.09. The old drawing opened its arcs upward like Wi-Fi.
 */
let rememberedMark: string | undefined
export function rememberAirDropMark(url: string | undefined): void {
  if (url && url.startsWith('data:image/png;base64,')) rememberedMark = url
}
const TRACE = { cx: 16, cy: 15.86, dot: 2.09, stroke: 1.81, arcs: [[5.98, 33.7], [10.55, 29.9], [15.1, 28.4]] as const }
const tracedArc = (r: number, gap: number): string => {
  const a0 = ((90 + gap) * Math.PI) / 180, a1 = ((90 - gap) * Math.PI) / 180
  const p = (a: number): string => `${(TRACE.cx + r * Math.cos(a)).toFixed(3)} ${(TRACE.cy + r * Math.sin(a)).toFixed(3)}`
  return `M${p(a0)} A${r} ${r} 0 1 1 ${p(a1)}`
}
export function AirDropGlyph({ size, colour, mark }: { size: number; colour: string; mark?: string }): JSX.Element {
  rememberAirDropMark(mark)
  const m = rememberedMark
  if (m) {
    return <span className="ad-mark" data-airdrop-mark="symbol" aria-hidden style={{ display: 'block', width: size, height: size, background: colour, WebkitMaskImage: `url(${m})`, WebkitMaskSize: 'contain', WebkitMaskRepeat: 'no-repeat', WebkitMaskPosition: 'center' }} />
  }
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" data-airdrop-mark="traced" aria-hidden>
      <g fill="none" stroke={colour} strokeWidth={TRACE.stroke} strokeLinecap="round">{TRACE.arcs.map(([r, g]) => <path key={r} d={tracedArc(r, g)} />)}</g>
      <circle cx={TRACE.cx} cy={TRACE.cy} r={TRACE.dot} fill={colour} />
    </svg>
  )
}

/** tray.and.arrow.down.fill */
export const Tray = ({ colour }: { colour: string }): JSX.Element => (
  <svg viewBox="0 0 24 24" fill={colour}>
    <path d="M12 1.6c.6 0 1.1.5 1.1 1.1v8.4l2.6-2.7a1.05 1.05 0 0 1 1.5 1.5l-4.4 4.5a1.1 1.1 0 0 1-1.6 0L6.8 9.9a1.05 1.05 0 1 1 1.5-1.5l2.6 2.7V2.7c0-.6.5-1.1 1.1-1.1z" />
    <path d="M2.2 13.4h4.9l1.3 2.7c.3.6.9 1 1.6 1h4c.7 0 1.3-.4 1.6-1l1.3-2.7h4.9c.7 0 1.2.5 1.2 1.2v5.2c0 1.6-1.3 2.8-2.8 2.8H3.8C2.3 22.6 1 21.4 1 19.8v-5.2c0-.7.5-1.2 1.2-1.2z" />
  </svg>
)

/** square.and.arrow.up */
export const Share = (): JSX.Element => (
  <svg viewBox="0 0 20 22" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10 1.4v12.4M5.9 5.5 10 1.4l4.1 4.1" />
    <path d="M6.4 8.6H4.2A1.7 1.7 0 0 0 2.5 10.3v8.3c0 .9.8 1.7 1.7 1.7h11.6c.9 0 1.7-.8 1.7-1.7v-8.3a1.7 1.7 0 0 0-1.7-1.7h-2.2" />
  </svg>
)

/** The generic document icon: a page with a folded corner, the extension written small under the lines. */
export function PageIcon({ label, w, h, children }: { label: string; w: number; h: number; children?: ReactNode }): JSX.Element {
  const id = useId()
  return (
    <svg width={w} height={h} viewBox="0 0 46 60">
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F8F8F8" /><stop offset="1" stopColor="#ECECEC" /></linearGradient>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#E4E4E4" /></linearGradient>
        <filter id={`${id}s`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.1" /></filter>
      </defs>
      <path d="M4.5 2.5h26.5l12.5 12.5v42a1.8 1.8 0 0 1-1.8 1.8H4.5a1.8 1.8 0 0 1-1.8-1.8V4.3a1.8 1.8 0 0 1 1.8-1.8z" fill={`url(#${id}a)`} />
      <path d="M31 2.5v10.3a2.2 2.2 0 0 0 2.2 2.2h10.3z" fill="#000" fillOpacity=".16" filter={`url(#${id}s)`} transform="translate(-.6 .9)" />
      <path d="M31 2.5v10.3a2.2 2.2 0 0 0 2.2 2.2h10.3z" fill={`url(#${id}f)`} />
      {children}
      <text x="23" y="54" textAnchor="middle" fontFamily="-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif" fontSize="8.2" fontWeight="500" fill="#9B9B9B">{label}</text>
    </svg>
  )
}

/** The generic PDF icon (what AirDrop's card shows for a file not yet on disk): a picture mark and text lines. */
export const PdfGeneric = ({ w, h }: { w: number; h: number }): JSX.Element => (
  <PageIcon label="PDF" w={w} h={h}>
    <g fill="#C5C5C5"><rect x="11" y="22" width="8.5" height="8.5" rx="1.6" /><rect x="22" y="23.4" width="13" height="2.2" rx="1.1" /><rect x="22" y="28" width="13" height="2.2" rx="1.1" /><rect x="11" y="34.5" width="24" height="2.2" rx="1.1" /><rect x="11" y="39.5" width="24" height="2.2" rx="1.1" /></g>
  </PageIcon>
)

/** The rendered first page (what Finder shows once a PDF is on disk); a box that is not its shape crops it top-centred (the 44×44 banner tile). */
export function PdfPage({ w, h }: { w: number; h: number }): JSX.Element {
  const id = useId()
  return (
    <svg width={w} height={h} viewBox="0 0 48 62" preserveAspectRatio="xMidYMin slice">
      <defs><linearGradient id={`${id}i`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7E99BF" /><stop offset=".6" stopColor="#B9C9DF" /><stop offset="1" stopColor="#D9C9B2" /></linearGradient></defs>
      <rect x=".5" y=".5" width="47" height="61" rx="1" fill="#fff" stroke="#000" strokeOpacity=".14" />
      <rect x="6" y="7" width="24" height="3.2" rx=".8" fill="#2A2A2A" /><rect x="6" y="12.2" width="32" height="1.6" rx=".8" fill="#9A9A9A" />
      <rect x="6" y="17.5" width="36" height="17" rx=".8" fill={`url(#${id}i)`} />
      <path d="M6 30 L14 25 L20 28.5 L27 23 L34 28 L42 24.5 V34.5 H6 Z" fill="#5B7290" fillOpacity=".55" />
      <g fill="#C9C9C9"><rect x="6" y="38.5" width="36" height="1.5" rx=".75" /><rect x="6" y="41.6" width="33" height="1.5" rx=".75" /><rect x="6" y="44.7" width="36" height="1.5" rx=".75" /><rect x="6" y="47.8" width="28" height="1.5" rx=".75" /><rect x="6" y="52" width="36" height="1.5" rx=".75" /><rect x="6" y="55.1" width="20" height="1.5" rx=".75" /></g>
    </svg>
  )
}

/** An invented landscape: dunes at dusk. `slice` fills a box that is not 4:3 (the banner tile). */
export function Photo({ w, h, slice }: { w: number; h: number; slice?: boolean }): JSX.Element {
  const id = useId()
  return (
    <svg width={w} height={h} viewBox="0 0 64 48" preserveAspectRatio={slice ? 'xMidYMid slice' : undefined}>
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6E9AD6" /><stop offset=".55" stopColor="#E6B6A4" /><stop offset="1" stopColor="#F3CFA6" /></linearGradient>
        <linearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4C6E9C" /><stop offset="1" stopColor="#2E4C73" /></linearGradient>
        <linearGradient id={`${id}d`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#D9B98C" /><stop offset="1" stopColor="#A88659" /></linearGradient>
        <clipPath id={`${id}c`}><rect width="64" height="48" rx="1" /></clipPath>
      </defs>
      <g clipPath={`url(#${id}c)`}>
        <rect width="64" height="48" fill={`url(#${id}s)`} />
        <circle cx="44" cy="23" r="4.5" fill="#FFF0D0" />
        <rect x="0" y="26" width="64" height="22" fill={`url(#${id}w)`} />
        <path d="M0 48 V36 C10 30 18 32 26 36 C34 40 40 36 48 38 C54 39 60 42 64 44 V48 Z" fill={`url(#${id}d)`} />
        <path d="M0 48 V42 C8 38 14 40 22 43 C30 46 36 44 44 46 L64 48 Z" fill="#8F6E45" fillOpacity=".8" />
        <rect x="34" y="27" width="20" height="1" fill="#FFE2B8" fillOpacity=".6" />
      </g>
      <rect x=".5" y=".5" width="63" height="47" rx="1" fill="none" stroke="#fff" strokeOpacity=".18" />
    </svg>
  )
}

/** A generic macOS document-app tile for the app that opens the file: a page with a folded corner on white. */
export const AppBadge = (): JSX.Element => (
  <svg width="18" height="18" viewBox="0 0 18 18"><rect width="18" height="18" fill="#fff" /><path d="M4 3h6.2l3.8 3.8V15H4z" fill="#8E8E93" /><path d="M10.2 3v3.8H14z" fill="#C7C7CC" /><rect x="6" y="9.2" width="6" height="1" fill="#fff" /><rect x="6" y="11.6" width="4.5" height="1" fill="#fff" /></svg>
)

/** The zipper a ZIP's generic icon carries (the mockup's zipIcon). */
const Zipper = (): JSX.Element => (
  <>
    <rect x="19.6" y="2.5" width="6.8" height="41" fill="#D2D2D2" />
    <g fill="#AFAFAF">{[6, 8.6, 11.2, 13.8, 16.4, 19, 21.6, 24.2, 26.8, 29.4, 32, 34.6, 37.2].map((y, i) => <rect key={y} x={i % 2 ? 23.3 : 19.6} y={y} width="3.1" height="2.1" />)}</g>
    <rect x="20.6" y="40" width="4.8" height="4.2" rx="1" fill="#9C9C9C" /><rect x="21.9" y="43" width="2.2" height="3.6" rx=".9" fill="#9C9C9C" />
  </>
)
/** The generic icon for any other file: its extension, and a zipper on a ZIP. */
const Generic = ({ name, w, h }: { name: string; w: number; h: number }): JSX.Element => {
  const label = extensionLabel(name)
  return <PageIcon label={label} w={w} h={h}>{label === 'ZIP' ? <Zipper /> : null}</PageIcon>
}

/** "Assets.zip" → "ZIP": the extension the generic icon writes on itself. */
export const extensionLabel = (name: string): string => {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toUpperCase().slice(0, 4) : 'DOC'
}

/**
 * A file on the shelf, as Finder shows it: a PDF is its rendered page (48×62), a picture its photo (64×48), anything
 * else the generic icon with its extension (46×60, the mockup's Assets.zip).
 */
export function ShelfThumb({ kind, name }: { kind: FileKind; name: string }): JSX.Element {
  if (kind === 'pdf') return <PdfPage w={48} h={62} />
  if (kind === 'image') return <Photo w={64} h={48} />
  return <Generic name={name} w={46} h={60} />
}

/**
 * glass3's PDF (loop/glass/v3.html `pdfIcon`, verbatim; the round the owner picked 2026-11-12): a white page
 * (#fff → #ececf0) with a folded corner, four grey lines and a red "PDF" tag — the grey generic page went dull on the frost.
 */
export function PdfGlass({ w, h }: { w: number; h: number }): JSX.Element {
  const id = useId()
  return (
    <svg width={w} height={h} viewBox="0 0 57 76">
      <defs><linearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#ececf0" /></linearGradient></defs>
      <path d="M4 1.5h33l16 16V72.5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V3.5a2 2 0 0 1 2-2z" fill={`url(#${id}p)`} stroke="rgba(0,0,0,.18)" strokeWidth="1" />
      <path d="M37 1.5v14a2 2 0 0 0 2 2h14" fill="#dcdce2" stroke="rgba(0,0,0,.14)" strokeWidth="1" />
      <g fill="#c8c8cf"><rect x="10" y="30" width="30" height="2.2" rx="1.1" /><rect x="10" y="37" width="36" height="2.2" rx="1.1" /><rect x="10" y="44" width="33" height="2.2" rx="1.1" /><rect x="10" y="51" width="24" height="2.2" rx="1.1" /></g>
      <rect x="10" y="60" width="22" height="9" rx="2" fill="#e5484d" /><text x="21" y="67" fontFamily="-apple-system,BlinkMacSystemFont,sans-serif" fontSize="6.5" fontWeight="700" fill="#fff" textAnchor="middle">PDF</text>
    </svg>
  )
}

/** The card's 57×76 thumbnail: the generic icon (the file is not on disk yet); on glass, glass3's white page; a picture is its photo at that width. */
export function CardThumb({ kind, name, glass }: { kind: FileKind; name: string; glass?: boolean }): JSX.Element {
  if (kind === 'pdf') return glass ? <PdfGlass w={57} h={76} /> : <PdfGeneric w={57} h={76} />
  if (kind === 'image') return <div style={{ paddingTop: 16 }}><Photo w={57} h={43} /></div>
  return <Generic name={name} w={57} h={76} />
}

/** The banner's 44×44 tile, cropped like Finder's: the page's top, the photo's middle, the generic icon whole. */
export function DoneThumb({ kind, name }: { kind: FileKind; name: string }): JSX.Element {
  if (kind === 'pdf') return <PdfPage w={44} h={44} />
  if (kind === 'image') return <Photo w={44} h={44} slice />
  return <Generic name={name} w={34} h={44} />
}
