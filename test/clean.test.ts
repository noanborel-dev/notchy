// This repository is public. Nothing in it may carry a secret, a private address, or a way to send data anywhere but
// the one documented place (lrclib.net, for lyrics, while "Online lyrics" is on). Reads every tracked text file.
import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(__dirname, '..')
const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && !/\.(png|jpe?g|webp|gif|ico|icns|mp4|woff2?)$/i.test(f) && f !== 'package-lock.json')
const files = tracked.map((f) => {
  try { return { f, text: readFileSync(join(ROOT, f), 'utf8') } } catch { return { f, text: '' } }
})
const hits = (re: RegExp, skip: (f: string) => boolean = () => false): string[] =>
  files.filter(({ f, text }) => !skip(f) && re.test(text)).map(({ f }) => f)

describe('a clean public repo', () => {
  it('holds no key, token or private key', () => {
    expect(hits(/sk-[A-Za-z0-9]{20,}|gsk_[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{20,}\.eyJ|-----BEGIN [A-Z ]*PRIVATE KEY/, (f) => f === 'src/main/redact.ts' || f === 'src/main/redact.test.ts' || f === 'test/clean.test.ts')).toEqual([])
  })
  it('holds no personal email address or home folder', () => {
    expect(hits(/[A-Za-z0-9._%+-]+@(gmail|icloud|me|outlook|hotmail|yahoo)\.com|(^|[\s'\"`(])\/Users\/(?!x\/)[a-z]+\//im, (f) => f === 'test/clean.test.ts')).toEqual([])
  })
  it('has no backend, account or analytics code', () => {
    expect(hits(/supabase|posthog|mixpanel|amplitude|segment\.io|sentry|electron-updater|signInWith/i, (f) => f === 'test/clean.test.ts')).toEqual([])
  })
  it('no .env is tracked', () => {
    expect(tracked.filter((f) => /(^|\/)\.env($|\.(?!example$))/.test(f))).toEqual([])
  })
  it('the app reaches the network only for lyrics', () => {
    const src = files.filter(({ f }) => f.startsWith('src/') && !/\.test\.tsx?$/.test(f))
    const net = src.filter(({ text }) => /\bfetch\(|https?\.request\(|net\.request\(|new WebSocket\(/.test(text)).map(({ f }) => f)
    expect(net).toEqual(['src/main/notchy/lyrics.ts'])
    expect(readFileSync(join(ROOT, 'src/main/notchy/lyrics.ts'), 'utf8')).toContain('lrclib.net')
  })
})
