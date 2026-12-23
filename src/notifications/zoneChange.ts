import { toLocalInputValue } from '../calendar/dates.ts'
import {
  momentHere,
  wallIn,
  zoneFormat,
  type Clock,
} from '../calendar/timeZones.ts'

/**
 * From when on to look for due alerts, after looking last at `last` in the
 * time zone `lastZone`. Going east skips hours on the clock: arriving at 19:00
 * after leaving at 11:00, a reminder kept at 12:30 is over without ever having
 * been due, so the look starts from where the clock was left.
 */
export function lookFrom(
  last: number,
  lastZone: string | null,
  clock: Clock,
): number {
  if (!clock.keep || !lastZone || lastZone === clock.zone) return last
  const format = zoneFormat(lastZone)
  return format ? Math.min(last, momentHere(wallIn(format, last))) : last
}

/**
 * An alert's key by the time on the clock rather than the moment. Going west
 * the same hours come again, and by this a reminder already shown at 10:30 is
 * known at the next 10:30.
 */
export const clockKey = (key: string): string =>
  key.replace(
    /@(\d{9,})/,
    (_, ms: string) => `@${toLocalInputValue(new Date(Number(ms)))}`,
  )

/** How long an alert shown is remembered; no two zones are further apart. */
const REMEMBER_MS = 2 * 86_400_000

/** Alerts shown lately: when, by clock key. */
export type Shown = Record<string, number>

/** `shown` from saved text, without damaged and old ones. */
export function readShown(saved: string | null, now: number): Shown {
  try {
    const all = Object.entries(Object(JSON.parse(saved ?? '{}')))
    return Object.fromEntries(
      all.filter(
        (x): x is [string, number] =>
          // Ahead of now, too, as a clock may have been set back since.
          typeof x[1] === 'number' && Math.abs(now - x[1]) < REMEMBER_MS,
      ),
    )
  } catch {
    return {}
  }
}
