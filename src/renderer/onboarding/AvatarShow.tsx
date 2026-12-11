// The avatar's show: Notchy drips from the notch, lands on the now-playing card, presses play (the real Spotify, only
// when it is already running — main/onboarding.ts checks System Events' list, never launches it), dances, pauses, then
// points at AirDrop, battery and the rest. No Spotify → the play scenes are skipped (shared/onboarding-steps.ts
// avatarScenes, Review Focus 2). Plays through by itself; Next is there from the start so it never holds anyone.
// The song on the card is invented. Reduce motion: onboarding.css stills every move.
import { useEffect, useState } from 'react'
import { avatarScenes, SCENE_MS, type AvatarScene } from '../../shared/onboarding-steps'
import { Notchy, type AvatarPose } from '../avatar/Notchy'
import { api, preview } from './preview-api'

const POSE: Record<AvatarScene, AvatarPose> = {
  drip: 'drip', land: 'land', 'press-play': 'press', dance: 'dance', pause: 'press',
  'point-airdrop': 'point', 'point-battery': 'point', 'point-more': 'point',
}
const LOOK: Partial<Record<AvatarScene, number>> = { 'point-airdrop': -1, 'point-battery': 1, 'press-play': 1, pause: 1 }

export function AvatarShow({ onNext, last }: { onNext: () => void; last: boolean }) {
  const frozen = preview.get('scene') as AvatarScene | null
  const [scene, setScene] = useState<AvatarScene>(frozen ?? 'drip')
  const [playing, setPlaying] = useState(frozen === 'dance')

  useEffect(() => {
    if (frozen) return
    let alive = true
    let sentPlay = false
    const timers: ReturnType<typeof setTimeout>[] = []
    void api().onb.spotify('running').catch(() => false).then((spotify) => {
      if (!alive) return
      let at = 0
      for (const s of avatarScenes({ spotify })) {
        timers.push(setTimeout(() => {
          if (!alive) return
          setScene(s)
          if (s === 'press-play') { setPlaying(true); sentPlay = true; void api().onb.spotify('play').catch(() => undefined) }
          if (s === 'pause') { setPlaying(false); sentPlay = false; void api().onb.spotify('pause').catch(() => undefined) }
        }, at))
        at += SCENE_MS[s]
      }
    })
    // Left early (Next during the dance): pause what the show played. Main pauses only a play it started itself,
    // so a song that was already playing is never stopped.
    return () => { alive = false; timers.forEach(clearTimeout); if (sentPlay) void api().onb.spotify('pause').catch(() => undefined) }
  }, [frozen])

  return (
    <section className="screen show">
      <div className={`stage scene-${scene}`}>
        <div className="mock-notch" />
        <div className="card">
          <div className="art" />
          <div className="song"><b>Paper Moons</b><span>Low Tide Club</span></div>
          <div className={`play${playing ? ' on' : ''}`}>{playing ? <i className="bars" /> : <i className="tri" />}</div>
        </div>
        <div className="tiles">
          <div className="tile airdrop"><i /><span>AirDrop</span></div>
          <div className="tile battery"><i /><span>Battery</span></div>
          <div className="tile more"><i /><span>Timer</span></div>
        </div>
        <div className="actor"><Notchy size={96} pose={POSE[scene]} look={LOOK[scene] ?? 0} /></div>
      </div>
      <h1>Meet Notchy.</h1>
      <button className="primary" onClick={onNext}>{last ? 'Done' : 'Next'}</button>
    </section>
  )
}
