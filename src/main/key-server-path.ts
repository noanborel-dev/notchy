// Where the global key helper lives (2026-10-20). Pure, so it is tested without Electron.
//
// node-global-key-listener spawns bin/MacKeyServer from its own folder unless given `mac.serverPath`, and that
// binary is Intel-only: on an Apple-chip Mac without Rosetta the spawn fails with error -86 and the hotkey never
// starts (beta tester Arjun, 2026-10-16 → found 2026-10-20). Notchy builds its own universal copy from the same Swift
// source (native/key-server, scripts/build-native.sh) and uses it in BOTH dev and packaged builds:
//   packaged → Contents/Resources/native/MacKeyServer (electron-builder.yml extraResources, signed via `binaries`)
//   dev      → native/key-server/build/MacKeyServer, found from out/main like notch-window.ts finds its add-on
import { join } from 'node:path'

export function keyServerPath(f: { packaged: boolean; resourcesPath: string; mainDir: string }): string {
  return f.packaged
    ? join(f.resourcesPath, 'native', 'MacKeyServer')
    : join(f.mainDir, '..', '..', 'native', 'key-server', 'build', 'MacKeyServer')
}
