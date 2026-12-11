// The first-launch walk. One focus per screen: a title and one thing. Order and skips: shared/onboarding-steps.ts.
// Nothing moves on by itself except the avatar's show, which plays through; Next is there from the start.
import { useEffect, useState } from 'react'
import { stepsFor, nextStep, ONBOARDING_STEPS, type OnboardingStep } from '../../shared/onboarding-steps'
import { api, preview } from './preview-api'
import { AvatarShow } from './AvatarShow'
import { PermissionScreen } from './PermissionScreen'

export function OnboardingApp() {
  const forced = preview.get('step') as OnboardingStep | null
  const [steps, setSteps] = useState<OnboardingStep[]>([...ONBOARDING_STEPS])
  const [step, setStep] = useState<OnboardingStep>(forced && ONBOARDING_STEPS.includes(forced) ? forced : 'show')

  useEffect(() => {
    void api().onb.permissions().then((p) => p && setSteps(stepsFor({ axGranted: p.ax }))).catch(() => undefined)
  }, [])

  const next = (): void => {
    const n = nextStep(steps, step)
    if (n) setStep(n)
    else api().onb.finish()
  }

  return (
    <main className="onb" key={step}>
      {step === 'show' && <AvatarShow onNext={next} last={!nextStep(steps, 'show')} />}
      {step === 'accessibility' && <PermissionScreen onNext={next} />}
    </main>
  )
}
