// Apple's AirDrop symbol for every AirDrop surface on the notch (2026-11-15, owner: "the logo on our Home is not at all
// the real logo. Please be exact"): rendered once by the notch add-on (notch_window.mm SymbolMask) as a black PNG mask,
// cached for the run; the renderer paints it in Apple blue or white with a CSS mask. No add-on: undefined, and the
// renderer draws the SVG traced from the same symbol (AirDropIcons.tsx AirDropGlyph).
//
// Also Finder's selection for Home's AirDrop tile (shared/notchy-airdrop-card.ts tileAction): read only when Finder is
// the front app at the click. The first read asks macOS's "control Finder" question once (Automation); nothing leaves
// the Mac — the paths go straight to macOS's own AirDrop window.
import { execFile } from 'node:child_process'
import { symbolMask } from '../notch-window'

let cached: string | null | undefined
export function airDropMark(): string | undefined {
  if (cached === undefined) {
    const b64 = symbolMask('airdrop', 96)
    cached = b64 ? `data:image/png;base64,${b64}` : null
  }
  return cached ?? undefined
}

// System Events is checked before Finder is addressed (CLAUDE.md: `tell application` launches an app that is not running).
const SELECTION_SCRIPT = `tell application "System Events"
  if not (exists process "Finder") then return ""
end tell
tell application "Finder"
  set out to ""
  repeat with i in (selection as alias list)
    set out to out & POSIX path of i & linefeed
  end repeat
  return out
end tell`

/** Finder's selected files (absolute paths), or [] on any failure. */
export function finderSelection(): Promise<string[]> {
  return new Promise((resolve) => {
    execFile('osascript', ['-e', SELECTION_SCRIPT], { timeout: 4_000 }, (err, out) => {
      if (err) { resolve([]); return }
      resolve(String(out ?? '').split('\n').map((l) => l.trim()).filter((l) => l.startsWith('/')).slice(0, 50))
    })
  })
}
