// ── ONE NOTCHY, THE DEV BUILD INCLUDED ─────────────────────────────────────
//
// Owner, 2026-09-30, dictating into Claude's Code tab: "it seems to be
// using whatever I had last copied and it always pastes it in the prompt,
// which is really annoying." notchy.log showed TWO Notchy processes: the dev
// build (`npm run dev`, up since 00:41) and an installed copy launched at
// 01:13:54. Every press after that was handled twice — two "Hands-free"
// lines 1ms apart, two notches, two pastes — and both ran the clipboard
// probe on the same system clipboard. The second probe read the first
// one's restore of the owner's clipboard as a "selection", so the
// dictation became a rewrite of the code he had copied earlier and that
// code was pasted (selection-probe.ts has the interleaving and its
// replay). The same pair of processes did it on 2026-09-24 in VS Code:
// "Mm-hmm, I think it looks great…" was a rewrite of the previous paste.
// Measured over notchy.log since 2026-09-20: 20 presses were handled by
// two processes, and on all 4 of them where a probe accepted a read, the
// "selection" was old clipboard text.
//
// Why two could run: the lock was packaged-only, because `npm run dev`
// shares this userData folder with the installed app and a plain lock
// would make the dev build quit on sight whenever the installed copy was
// running (it launches at login). The installed copy launched SECOND
// therefore found no lock to lose to.
//
// Now the dev build takes the lock too, and asks for it with DEV_TAKEOVER.
// An INSTALLED copy that holds the lock and hears that hands over: it
// releases the lock and quits, and the dev build carries on — the owner
// ran `npm run dev` to use that build. Measured with Electron 29.4.6, two
// processes on one userData folder, 4 runs of 4: the first process
// released inside its 'second-instance' handler and the dev process's
// requestSingleInstanceLock() returned TRUE on its first call, so the
// hand-over needs no retry. An installed copy launched while the dev
// build runs loses the lock and quits, as a second installed copy always
// has. A dev build never yields to another dev build — that could be the
// build the owner is dictating from in another worktree — so the second
// one waits DEV_LOCK_WAIT (a restart's old process exiting) and then
// quits and says why. Neither does an installed copy from BEFORE this
// change (every build before 2026-09-30, the 0.1.32 cut 238b568 included, knows nothing of DEV_TAKEOVER): against one
// of those the dev build quits with the same message, once, until that
// copy is quit or updated. Running both anyway is the bug.

/** additionalData a dev build sends with its lock request. */
export const DEV_TAKEOVER = { notchyDevTakeover: 1 } as const

/**
 * Should the copy holding the lock quit for the one that just started?
 * Only an installed copy, and only for a dev build.
 */
export function yieldsToDevBuild(additionalData: unknown, holderIsPackaged: boolean): boolean {
  return holderIsPackaged && isDevTakeover(additionalData)
}

/** The second copy is a dev build asking for the lock. */
export function isDevTakeover(additionalData: unknown): boolean {
  if (!additionalData || typeof additionalData !== 'object') return false
  return (additionalData as Record<string, unknown>).notchyDevTakeover === 1
}

/**
 * How long a dev build that lost the lock keeps asking before it quits.
 * electron-vite restarts the app on a main-process change with
 * `ps.kill(); ps = startElectron(root)` (node_modules/electron-vite,
 * dev server chunk) — no wait for the exit — so the new process routinely
 * asks while the old one still holds the lock. Asking again until it is
 * free covers that; four seconds is well past a normal exit, and a copy
 * that is still there after it is not exiting.
 */
// 2026-11-12: the dev build's FIRST request is inside this wait, under app.whenReady — asked before `ready` while an
// installed copy held the lock, the dev process never became ready at all (macOS 26.6.2, Electron 29.4.6; measured with
// scripts/dev-lock-probe.cjs, the cause of `npm run dev` hanging at "start electron app…"). index.ts lockSettled.
export const DEV_LOCK_WAIT = { timeoutMs: 4000, stepMs: 250 } as const

/** What the losing dev build prints before quitting. */
export const DEV_LOCK_LOST_MESSAGE =
  'Another Notchy is already running (another dev build, or an installed copy older than this one) — ' +
  'quit it from its menu-bar icon first. Two copies would both answer every press and paste every dictation twice.'
