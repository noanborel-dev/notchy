// Music (spec §2 #1): the vinyl player — the owner's approved home-v2 look, 2026-11-13 ("I would always have the disc
// thing") — its compact pill, and the lyrics card (home-v2 lyrics.html; owner: "I like the way you made the lyrics.
// They look great"). The record spins only while the song plays and the arm sits where the song is (Vinyl.tsx); the
// source stays unmistakable (owner, 2026-11-12): Apple's transport and the now-playing bars, or Spotify's mark and
// control shapes. The lyrics button (only when the song has lyrics) springs the island from the 350 × 272 player to the
// 620 × 250 lyrics card and back without a remount, the content crossing (MusicParts.tsx Cross). The parts are
// MusicParts.tsx (Home's music tile draws the same record and transport). Glass islands: on macOS's glass the fill is
// clear and the frost sits over the native blur — Home's wash and fixed dim for the Music look, the album's colour for
// Spotify's; black otherwise.
import { useEffect, useRef } from 'react'
import { Island } from '../Island'
import type { ScreenProps } from '../types'
import { springLinear } from '../../../../shared/notchy-view'
import { Wave } from './Wave'
import { Art, Aurora, Cross, LYRICS_BOX, LyricsBody, PLAYER_BOX, VinylBody, useArtPalette, useSpotifyBackdrop } from './MusicParts'
import { INVENTED_COVER_PALETTE, albumGlass } from '../../../../shared/notchy-album-glass'
import { Frost, GLASS_UNDER, HOME_DIM, HOME_WASH, useGlass } from './MusicGlass'
import './music.css'

/** The card ↔ lyrics spring: the mockup runs its height easeH (response .5, damping .75, sampled over 1 s) in 700 ms
 *  with no delay; Island's springs last 1000 ms, so the curve is sampled over 1/.7 s and lands at .7 of the run. */
const LYRICS_EASE_H = springLinear(0.5, 0.75, 1 / 0.7, 90)
/** The lyrics card carries its own colour layer; the board keeps the base dim (.26) under it (lyrics.html). */
const LYRICS_DIM = 0.26

export function MusicScreen({ view, still, reduce, act }: ScreenProps<'music'>): JSX.Element {
  const d = view.data
  const moving = d.playing && !still && !reduce
  const glass = useGlass()
  const spotify = d.source === 'spotify'
  // The song's colour behind the Spotify look (owner, 2026-11-13); the passed plum until it is known.
  const art = useSpotifyBackdrop(d)
  // Album glass, look B (owner's pick, 2026-11-15): "certain pages where you really can't [read]… I think Spotify is one
  // of the only ones" — over a white spreadsheet the clear glass card could not be read. Now the glass takes the cover's
  // colours (~58 %, darkened until the white title reads ≥ 4.5:1 over a white page) on every background, Music and
  // Spotify alike; artist and times lift to .82 white (music.css .ny-album). No art, or before its palette is read: the
  // invented cover's colours, never the clear glass.
  const palette = useArtPalette(d.art)
  const album = albumGlass(palette.length ? palette : INVENTED_COVER_PALETTE)
  // The card is mounted across `expanded` / `spotify` ↔ `lyrics` (one shape, springing to the other size); after its
  // first spring a change of state is the mockup's 700 ms height spring with the card's own cross, not a new arrival.
  const sprung = useRef(false)
  const up = view.state !== 'compact'
  useEffect(() => { sprung.current = up; return () => { sprung.current = false } }, [up])
  if (view.state === 'compact') {
    return (
      <Island testId="music.compact" box={{ w: 265, h: 32, r: 16 }} still={still} reduce={reduce} onClick={() => act('expand')}>
        <div className="ny-music cmp">
          <Art src={d.art} />
          <Wave className="wave" w={21} h={22} bw={2.4} pitch={3.3} heights={[7, 13, 17, 12, 20, 11]} colour="var(--tint)" grad moving={moving} />
        </div>
      </Island>
    )
  }
  const lyrics = view.state === 'lyrics'
  const resize = sprung.current
  return (
    <Island
      testId={`music.${view.state}`}
      box={lyrics ? LYRICS_BOX : PLAYER_BOX}
      still={still}
      reduce={reduce}
      shadow={glass ? GLASS_UNDER : true}
      notchCover
      glass
      background={spotify ? art.background : undefined}
      easing={resize ? { h: LYRICS_EASE_H } : undefined}
      delay={resize ? 0 : undefined}
      contentIn={!resize}
    >
      {/* The lyrics card's colour layer rides in the frost, under its rim and the notch's black fade (lyrics.html .g-tint). */}
      {glass && (album ? <Frost keepWash wash={album.wash} dim={lyrics ? LYRICS_DIM : undefined} tint={lyrics ? <Aurora d={d} still={still || reduce} /> : undefined} /> : spotify ? <Frost wash={art.wash} dim={lyrics ? LYRICS_DIM : undefined} tint={lyrics ? <Aurora d={d} still={still || reduce} /> : undefined} /> : <Frost wash={HOME_WASH} dim={lyrics ? LYRICS_DIM : HOME_DIM} tint={lyrics ? <Aurora d={d} still={still || reduce} /> : undefined} />)}
      <div className={album && glass ? 'ny-album' : undefined} style={{ display: 'contents' }}>
      <Cross k={lyrics ? 'lyrics' : 'player'} still={still} reduce={reduce}>
        {(k) => (k === 'lyrics' ? <LyricsBody d={d} act={act} still={still} reduce={reduce} glass={glass} /> : <VinylBody d={d} act={act} still={still} reduce={reduce} glass={glass} />)}
      </Cross>
      </div>
    </Island>
  )
}
