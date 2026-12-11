import { describe, it, expect } from 'vitest'
import { redact, redactString } from './redact'

describe('redact — by field name', () => {
  // The leak this module exists to prevent: one logError('...', { settings })
  // would have written the provider key to userData/notchy.log, which users
  // mail to us when something breaks.
  it('blanks the provider key inside a whole settings object', () => {
    const settings = {
      provider: { provider: 'groq', groqKey: 'gsk_liveKeyMaterial0123456789abcd', transcriptionModel: 'whisper-large-v3-turbo' },
      licenseKey: 'NOTCHY-BETA-1234-5678',
      hotkey: 'Fn',
    }
    const out = JSON.stringify(redact(settings))
    expect(out).not.toContain('gsk_liveKeyMaterial0123456789abcd')
    expect(out).not.toContain('NOTCHY-BETA-1234-5678')
    // Everything non-secret must survive, or the logs stop being useful.
    expect(out).toContain('whisper-large-v3-turbo')
    expect(out).toContain('Fn')
  })

  it('matches names regardless of case and separators', () => {
    const out = redact({ api_key: 'a', 'API-KEY': 'b', apiKey: 'c', Authorization: 'd' }) as Record<string, string>
    expect(Object.values(out)).toEqual(['[REDACTED]', '[REDACTED]', '[REDACTED]', '[REDACTED]'])
  })

  it('catches session fields', () => {
    const out = redact({ access_token: 'x', refresh_token: 'y', user: { email: 'a@b.com' } })
    const s = JSON.stringify(out)
    expect(s).not.toContain('"x"')
    expect(s).not.toContain('"y"')
    // The email is not a secret and is the useful part of a session log.
    expect(s).toContain('a@b.com')
  })

  it('leaves a bare `key` alone — React keys and cache keys are not secrets', () => {
    const out = redact({ key: 'row-7', modelKey: 'gpt-oss-20b' }) as Record<string, string>
    expect(out.key).toBe('row-7')
    expect(out.modelKey).toBe('gpt-oss-20b')
  })
})

describe('redact — by value shape', () => {
  // The case field-name matching cannot catch: an SDK error whose message
  // quotes the failing request, arriving as a plain string with no key name.
  it('blanks a Groq key embedded in free text', () => {
    const msg = 'request failed: Authorization: Bearer gsk_liveKeyMaterial0123456789abcd'
    expect(redactString(msg)).toBe('request failed: Authorization: Bearer [REDACTED]')
  })

  it('blanks a JWT anywhere in a string', () => {
    const jwt = 'eyJhbGciOi.eyJzdWIiOiIx.SflKxwRJSMeKK'
    expect(redactString(`session=${jwt} expired`)).toBe('session=[REDACTED] expired')
  })

  it('reaches values nested in arrays and objects', () => {
    const out = JSON.stringify(redact({ attempts: [{ url: 'https://api.groq.com?k=gsk_liveKeyMaterial0123456789abcd' }] }))
    expect(out).not.toContain('gsk_liveKeyMaterial')
    expect(out).toContain('api.groq.com')
  })
})

describe('redact — hostile payloads', () => {
  // This runs on the error path, so the payload is by definition not
  // trusted to be a well-behaved plain object.
  it('survives a cycle', () => {
    const a: Record<string, unknown> = { name: 'a' }
    a.self = a
    expect(() => redact(a)).not.toThrow()
    expect(JSON.stringify(redact(a))).toContain('[CIRCULAR]')
  })

  it('caps depth rather than recursing forever', () => {
    let deep: Record<string, unknown> = { end: 'bottom' }
    for (let i = 0; i < 30; i++) deep = { next: deep }
    expect(JSON.stringify(redact(deep))).toContain('[TRUNCATED]')
  })

  it('passes through primitives untouched', () => {
    expect(redact(42)).toBe(42)
    expect(redact(null)).toBe(null)
    expect(redact(undefined)).toBe(undefined)
    expect(redact(true)).toBe(true)
  })
})


// ── A NUMBER IS NEVER A CREDENTIAL ──────────────────────────────────
//
// `isSecretName` is a substring test and 'token' is on the list, so
// `promptTokens` and `totalTokens` were blanked. Measured 2026-09-13:
// 28 consecutive lines of the instrumentation added to diagnose the
// prompt cache, reporting nothing but its own redaction —
//
//   Cleanup usage {"cached":0,"promptTokens":"[REDACTED]",...}
//
// `cached` survived only because the word does not contain 'token'.
describe('counts survive a secret-shaped name', () => {
  it('keeps numeric token counts', () => {
    expect(redact({ promptTokens: 2998, totalTokens: 3100, cached: 0 })).toEqual({
      promptTokens: 2998, totalTokens: 3100, cached: 0,
    })
  })

  it('keeps a boolean whatever it is called', () => {
    expect(redact({ hasToken: true, secretEnabled: false })).toEqual({
      hasToken: true, secretEnabled: false,
    })
  })

  // The half that must not move. A credential is a string or an object.
  it('still blanks a string under a secret name', () => {
    expect(redact({ accessToken: 'abc123', apiKey: 'xyz' })).toEqual({
      accessToken: '[REDACTED]', apiKey: '[REDACTED]',
    })
  })

  it('still blanks a nested object under a secret name', () => {
    expect(redact({ credential: { a: 'b' } })).toEqual({ credential: '[REDACTED]' })
  })

  // And the value-shape net is untouched: a key-shaped STRING is blanked
  // wherever it appears, whatever the field is called.
  it('still blanks a key-shaped value under an innocent name', () => {
    const out = redact({ note: 'use gsk_abcdefghijklmnopqrstuvwxyz123456' }) as { note: string }
    expect(out.note).toContain('[REDACTED]')
    expect(out.note).not.toContain('gsk_abcdefghij')
  })
})
