// Where Notchy's native pieces live (2026-11-12). Pure, so it is tested without Electron (paths.test.ts), like
// key-server-path.ts:
//   packaged → Contents/Resources/native/NotchyKit and native/mediaremote/… (electron-builder.yml extraResources)
//   dev      → native/notchy-kit/build/…, found from out/main
import { join } from 'node:path'

export interface Where { packaged: boolean; resourcesPath: string; mainDir: string }

function base(w: Where): string {
  return w.packaged ? join(w.resourcesPath, 'native') : join(w.mainDir, '..', '..', 'native', 'notchy-kit', 'build')
}

export function notchyKitPath(w: Where): string {
  return join(base(w), 'NotchyKit')
}

export interface MediaRemotePaths { script: string; framework: string; testClient: string }

export function mediaRemotePaths(w: Where): MediaRemotePaths {
  const dir = join(base(w), 'mediaremote')
  return {
    script: join(dir, 'mediaremote-adapter.pl'),
    framework: join(dir, 'MediaRemoteAdapter.framework'),
    testClient: join(dir, 'MediaRemoteAdapterTestClient'),
  }
}
