// Outside the app (a browser rendering the screens for review, docs/design/onboarding/): a stand-in for window.notch so
// every screen draws. `?step=` picks the screen, `?scene=` freezes the avatar's show, `?asked=1` shows the asked state,
// `?ax=1` a granted Accessibility. Inside the app window.notch is the real preload and none of this runs.
import type { NotchApi } from '../../preload/notch'

export const preview = new URLSearchParams(location.search)

export function api(): NotchApi {
  if (window.notch) return window.notch
  const ax = preview.get('ax') === '1'
  const fake = {
    settingsGet: async () => ({}),
    settingsSet: async () => ({}),
    onb: {
      permissions: async () => ({ ax }),
      askAx: async () => ({ ax }),
      openSettings: async () => undefined,
      spotify: async () => preview.get('spotify') !== '0',
      finish: () => undefined,
    },
  }
  return fake as unknown as NotchApi
}
