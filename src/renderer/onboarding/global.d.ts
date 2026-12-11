import type { NotchApi } from '../../preload/notch'

declare global {
  interface Window { notch?: NotchApi }
}
export {}
