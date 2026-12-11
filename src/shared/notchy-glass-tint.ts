// How dark Notchy's frost is over the native glass, per Settings → Notch → Glass (owner, 2026-11-13, his three shots:
// "It's glass on some backgrounds and not glass on others… make it across all screens… show me the lighter version…
// let me toggle it in the settings"). The passed frost's fixed dark wash and dim read as glass only over a textured
// desk; over a plain white page they are a grey slab. A lighter view keeps less of them so the desk reads through
// everywhere. One switch for both notches: the agents body's own layers follow the same view (the Agents session's
// notch-glass-view.ts). The view ids are that file's; one this file does not know keeps the passed frost. PURE.

/**
 * How much of the frost a view keeps: `wash` and `dim` multiply the passed frost's dark wash (.34–.50) and its dim;
 * `shadow` lifts white type off a frost with no wash at all. Ids and targets from the Agents session (2026-11-13):
 * light = Apple's Clear glass in the system appearance with a faint wash (≤ .20) and no dim; light-clear ("Clearest") no
 * wash, no dim, a soft shadow on the type; clear ("Liquid glass") today's frost; dark-blur / dark unchanged.
 */
export interface NotchyGlassTint { wash: number; dim: number; shadow: boolean }

const PASSED: NotchyGlassTint = { wash: 1, dim: 1, shadow: false }

/** The frost for a glass view id; one this file does not know keeps the passed frost. */
export function notchyGlassTint(view: string | null | undefined): NotchyGlassTint {
  switch (view) {
    // .5 × .40 = .20: Home's wash lands where the agents body's Light wash now is (owner, 2026-11-13, on his shot of Light
    // working: "with the tint darker, like maybe slightly more frosted, a tiny bit, not much"; was .24 → .12).
    case 'light': return { wash: 0.15, dim: 0, shadow: false }   // 2026-11-14 (owner: "the background needs to look like the second screenshot" — see-through everywhere): .4 → .15
    case 'light-clear': return { wash: 0, dim: 0, shadow: true }
    // "Liquid glass" (owner, 2026-11-13, flipping it against Light over his cave wallpaper: "the cave is a bit too dark and
    // the light is a bit too clear… I would do in between it"): the frost a little over half way between the two.
    case 'clear': return { wash: 0.6, dim: 0.5, shadow: false }
    default: return PASSED
  }
}

/**
 * A lighter view: less of the dark wash, so white type can sit on a pale desk (owner, 2026-11-13, on Light / Clearest:
 * "it's hard to read some of the things… like the blue calendar"). The stage marks itself `data-ny-tint="light"` and
 * screens/light-tint.css gives Home's tiles a dark backing, white for the grey and blue type, and a soft shadow. The light
 * views are the ones with no dim (Light, Clearest); Liquid glass keeps half its dim and is not one, though its wash is
 * under 1 since 2026-11-13.
 */
export const tintIsLight = (t: NotchyGlassTint): boolean => t.dim === 0
