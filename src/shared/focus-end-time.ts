// The end clock time on the Focus set card (owner, 2026-11-16, on the card with the ruler: "in between Start Focus and
// the time, could you have it in the middle, which is like end time, that way it'll be easier for me to just be like, oh
// yeah, I'm gonna end at this time. It moves as you adjust the time."). PURE: the card passes the clock and the minutes.

/**
 * The clock time a focus of `minutes` started at `now` ends, in the Mac's own way of writing a time ("4:58 PM" on a
 * 12-hour Mac, "16:58" on a 24-hour one). `locale` / `hour12` default to the system's (the renderer runs with the Mac's
 * locale); tests pin them.
 */
export function focusEndText(now: number, minutes: number, opts: { locale?: string; hour12?: boolean; timeZone?: string } = {}): string {
  return endFormat(opts).format(endOf(now, minutes))
}

/**
 * The same time split for the card: the clock (`time`, "12:26") and the AM/PM mark (`period`, "AM", '' on a 24-hour Mac),
 * which the card writes smaller so "Start Pomodoro" and a 4:00:00 readout still leave it room (measured 2026-11-16: 40px).
 */
export function focusEndParts(now: number, minutes: number, opts: { locale?: string; hour12?: boolean; timeZone?: string } = {}): { time: string; period: string } {
  const parts = endFormat(opts).formatToParts(endOf(now, minutes))
  const period = parts.filter((p) => p.type === 'dayPeriod').map((p) => p.value).join('')
  const time = parts.filter((p) => p.type !== 'dayPeriod').map((p) => p.value).join('').trim()
  return { time, period }
}

const endOf = (now: number, minutes: number): Date => new Date(now + Math.max(0, Math.round(minutes)) * 60_000)

function endFormat(opts: { locale?: string; hour12?: boolean; timeZone?: string }): Intl.DateTimeFormat {
  const base = {
    ...(opts.hour12 === undefined ? {} : { hour12: opts.hour12 }),
    ...(opts.timeZone ? { timeZone: opts.timeZone } : {}),
  }
  // A 24-hour clock writes the hour in two digits ("00:15", as the Mac's menu bar does); a 12-hour one does not ("4:58 PM").
  const h24 = new Intl.DateTimeFormat(opts.locale, { hour: 'numeric', ...base }).resolvedOptions().hour12 === false
  return new Intl.DateTimeFormat(opts.locale, { hour: h24 ? '2-digit' : 'numeric', minute: '2-digit', ...base })
}

/** Milliseconds until the wall clock's next minute, so the end time moves with the clock while the card is open. */
export function msToNextMinute(now: number): number {
  return 60_000 - (now % 60_000)
}
