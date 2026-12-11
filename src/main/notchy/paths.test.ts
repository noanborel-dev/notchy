import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mediaRemotePaths, notchyKitPath } from './paths'

const ROOT = join(__dirname, '..', '..', '..')

describe('Notchy\'s native paths', () => {
  it('packaged: what electron-builder ships', () => {
    const w = { packaged: true, resourcesPath: '/A/Notchy.app/Contents/Resources', mainDir: '/x' }
    expect(notchyKitPath(w)).toBe('/A/Notchy.app/Contents/Resources/native/NotchyKit')
    expect(mediaRemotePaths(w).framework).toBe('/A/Notchy.app/Contents/Resources/native/mediaremote/MediaRemoteAdapter.framework')
  })
  it('dev: what scripts/build-native.sh builds', () => {
    const w = { packaged: false, resourcesPath: '/r', mainDir: join(ROOT, 'out', 'main') }
    expect(notchyKitPath(w)).toBe(join(ROOT, 'native', 'notchy-kit', 'build', 'NotchyKit'))
    expect(mediaRemotePaths(w).script).toBe(join(ROOT, 'native', 'notchy-kit', 'build', 'mediaremote', 'mediaremote-adapter.pl'))
  })
  it('is built, shipped and signed', () => {
    const yml = readFileSync(join(ROOT, 'electron-builder.yml'), 'utf8')
    expect(yml).toMatch(/- from: native\/notchy-kit\/build\/NotchyKit\s+to: native\/NotchyKit/)
    expect(yml).toMatch(/- from: native\/notchy-kit\/build\/mediaremote\s+to: native\/mediaremote/)
    for (const b of ['native/NotchyKit', 'native/mediaremote/MediaRemoteAdapter.framework', 'native/mediaremote/MediaRemoteAdapterTestClient']) {
      expect(yml).toContain(`- Contents/Resources/${b}`)
    }
    const sh = readFileSync(join(ROOT, 'scripts', 'build-native.sh'), 'utf8')
    expect(sh).toMatch(/lipo -archs "\$NKOUT" \| grep -qw arm64/)
    expect(sh).toContain('__info_plist')
  })
  it('the calendar line and entitlement ship, and the helper never asks Bluetooth', () => {
    const yml = readFileSync(join(ROOT, 'electron-builder.yml'), 'utf8')
    expect(yml).toContain('NSCalendarsFullAccessUsageDescription')
    expect(readFileSync(join(ROOT, 'build', 'entitlements.mac.plist'), 'utf8')).toContain('com.apple.security.personal-information.calendars')
    const swift = readFileSync(join(ROOT, 'native', 'notchy-kit', 'NotchyKit.swift'), 'utf8').replace(/\/\/.*$/gm, '')
    expect(swift).not.toMatch(/import (IOBluetooth|CoreBluetooth)/)
  })
})
