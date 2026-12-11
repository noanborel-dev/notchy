// Now playing for Notchy (2026-11-12): the MediaRemote route through mediaremote-adapter, and the switch to the
// fallback when it fails. The reading and merging are shared/notchy-nowplaying.ts (tested on the adapter's real
// lines); this file only runs perl.
//
// At start: the adapter's own `test` (exit 0 = perl may still use MediaRemote on this macOS). Passed: `stream
// --debounce=200 --no-artwork --micros`, supervised; on each new track, one `get --micros` for its artwork. Failed,
// missing, or the stream keeps dying: the fallback (native/notchy-kit's Music/Spotify notifications) is used alone.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { logInfo } from '../log'
import { supervise, type Supervised } from './supervised'
import type { MediaRemotePaths } from './paths'
import type { Track } from '../../shared/notchy-events'
import { MEDIA_REMOTE_COMMAND, type MediaAction } from '../../shared/now-playing'
import { artworkFrom, mergeStreamLine, trackChanged, trackFromPayload, trackKey, type AdapterPayload } from '../../shared/notchy-nowplaying'

const PERL = '/usr/bin/perl'
/**
 * The stream runs under a watcher so it never outlives Notchy (Publishing's review of 05755a58, item 6: a crash of main
 * left perl streaming forever). The watcher holds Notchy's end of stdin on fd 3 — taken BEFORE backgrounding, because a
 * non-interactive sh gives a background job /dev/null as stdin — and kills the stream (`$$`, which `exec` made perl) when
 * that pipe closes, however main went. perl itself reads /dev/null, and its own exit still reaches the supervisor.
 * Checked 2026-11-13: SIGKILL of the parent ends the child within a second; a child's own exit code is seen.
 */
export const STREAM_WATCHER = 'exec 3<&0; ( cat <&3 >/dev/null; kill -TERM $$ 2>/dev/null ) & exec "$@" </dev/null 3<&-'
const TEST_TIMEOUT_MS = 8_000
const GET_TIMEOUT_MS = 5_000

export interface NowPlayingRoute {
  stop(): void
  revive(): void
  /** Send a player button through MediaRemote. False when this route is out (the caller uses AppleScript). */
  send(a: MediaAction): boolean
  /** Seek through the adapter (its `seek` takes microseconds). False when this route is out. */
  seek(seconds: number): boolean
}

export function startNowPlaying(o: {
  paths: MediaRemotePaths
  /** A changed track (null: nothing plays) from the MediaRemote route. */
  onTrack: (t: Track | null) => void
  /** Artwork for a track, keyed; sent before the track that names it. */
  onArtwork: (key: string, data: string, mime: string) => void
  /** true: the MediaRemote route is out, use the fallback. */
  onFallback: (on: boolean) => void
}): NowPlayingRoute {
  const { script, framework, testClient } = o.paths
  let stream: Supervised | null = null
  let stopped = false
  let payload: AdapterPayload = {}
  let last: Track | null = null
  let artKey: string | null = null
  let artFor = ''

  if (!existsSync(script) || !existsSync(framework)) {
    logInfo('Notchy: now-playing adapter not built — using the Music/Spotify fallback', { script: existsSync(script), framework: existsSync(framework) })
    o.onFallback(true)
    return { stop() {}, revive() {}, send: () => false, seek: () => false }
  }

  const fetchArtwork = (key: string): void => {
    execFile(PERL, [script, framework, 'get', '--micros'], { timeout: GET_TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
      if (stopped || err || artFor !== key) return
      const art = artworkFrom(stdout)
      if (!art) return
      artKey = 'art:' + createHash('sha1').update(key).digest('hex').slice(0, 16)
      o.onArtwork(artKey, art.data, art.mime)
      if (last && trackKey(last) === key) {
        last = { ...last, artwork: artKey }
        o.onTrack(last)
      }
    })
  }

  const onLine = (line: string): void => {
    payload = mergeStreamLine(payload, line)
    const key = trackKey(trackFromPayload(payload))
    if (key !== artFor) { artFor = key; artKey = null; if (key) fetchArtwork(key) }
    const t = trackFromPayload(payload, artKey)
    if (!trackChanged(last, t)) return
    last = t
    o.onTrack(t)
  }

  execFile(PERL, [script, framework, testClient, 'test'], { timeout: TEST_TIMEOUT_MS }, (err) => {
    if (stopped) return
    if (err) {
      logInfo('Notchy: MediaRemote test failed — using the Music/Spotify fallback', { code: (err as { code?: unknown }).code ?? null })
      o.onFallback(true)
      return
    }
    logInfo('Notchy: MediaRemote route on')
    o.onFallback(false)
    stream = supervise({
      name: 'now-playing',
      command: '/bin/sh',
      args: ['-c', STREAM_WATCHER, 'notchy-now-playing', PERL, script, framework, 'stream', '--debounce=200', '--no-artwork', '--micros'],
      onLine,
      onStart: () => { payload = {} },
      onGiveUp: () => o.onFallback(true),
    })
  })

  return {
    send(a) {
      if (stopped || !stream || !stream.running()) return false
      execFile(PERL, [script, framework, 'send', String(MEDIA_REMOTE_COMMAND[a])], { timeout: GET_TIMEOUT_MS }, (err) => {
        if (err) logInfo('Notchy: MediaRemote send failed', { action: a, code: (err as { code?: unknown }).code ?? null })
      })
      return true
    },
    seek(seconds) {
      if (stopped || !stream || !stream.running() || !Number.isFinite(seconds) || seconds < 0) return false
      execFile(PERL, [script, framework, 'seek', String(Math.round(seconds * 1e6))], { timeout: GET_TIMEOUT_MS }, (err) => {
        if (err) logInfo('Notchy: MediaRemote seek failed', { code: (err as { code?: unknown }).code ?? null })
      })
      return true
    },
    stop() { stopped = true; stream?.stop() },
    revive() { if (stream && !stream.running()) { o.onFallback(false); stream.revive() } },
  }
}
