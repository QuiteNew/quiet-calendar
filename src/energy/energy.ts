import { addDays, dayKey, fromDayKey, weekdayOf } from '../calendar/dates.ts'
import { recordFor, update } from '../checklists/checklist.ts'
import type { DayChecks } from '../calendar/types.ts'

/*
 * How much energy there is for a day, as a battery from 5 to 100 percent. It
 * is kept as a day's record like the ticks of a checklist, under a name no
 * list has, so it syncs, merges and goes into backups the way those do, also
 * through servers and apps from before it.
 */

export const ENERGY = 'energy'
const LEVEL = 'level'

/** A day set at all has at least this much, so 0 can stand for not set. */
export const LEAST_ENERGY = 5
export const ENERGY_STEP = 5

export type Power = 'low' | 'half' | 'full'

/** What a level is good for. */
export const powerOf = (level: number): Power =>
  level < 35 ? 'low' : level < 70 ? 'half' : 'full'

/** The energy set for `day`, if it was. */
export function energyOn(checks: DayChecks[], day: string): number | undefined {
  const level = recordFor(checks, ENERGY, day)?.amounts?.[LEVEL]
  // A damaged or hand-edited record still has to fit the battery.
  return level ? Math.min(100, Math.max(LEAST_ENERGY, level)) : undefined
}

/** The checks with the energy for `day` set to `level`, or taken away. */
export function setEnergy(
  checks: DayChecks[],
  day: string,
  level: number | undefined,
  now = Date.now(),
): DayChecks[] {
  const amounts: Record<string, number> =
    level === undefined
      ? {}
      : { [LEVEL]: Math.min(100, Math.max(LEAST_ENERGY, Math.round(level))) }
  return update(checks, ENERGY, day, { amounts }, now)
}

/** How the energy went over some days, of the ones it was set on. */
export interface EnergyStats {
  /** Every day of the period, oldest first. */
  days: { day: string; level?: number }[]
  /** On how many it was set. */
  set: number
  average?: number
  /** The average over as many days before these. */
  before?: number
  /** The weekday (Monday = 0) it is lowest on, when one stands out. */
  lowest?: { weekday: number; average: number }
}

const averageOf = (levels: number[]) =>
  levels.length > 0
    ? Math.round(levels.reduce((sum, x) => sum + x, 0) / levels.length)
    : undefined

/** The energy over the `span` days up to and including `today`. */
export function energyStats(
  checks: DayChecks[],
  today: string,
  span: number,
): EnergyStats {
  const end = fromDayKey(today)
  const daysUpTo = (last: Date) =>
    Array.from({ length: span }, (_, i) => {
      const day = dayKey(addDays(last, i + 1 - span))
      return { day, level: energyOn(checks, day) }
    })
  const levelsOf = (days: EnergyStats['days']) =>
    days.flatMap((x) => (x.level === undefined ? [] : [x.level]))
  const days = daysUpTo(end)
  const levels = levelsOf(days)
  // One bad Monday says nothing about Mondays.
  const weekdays = [0, 1, 2, 3, 4, 5, 6]
    .map((weekday) => ({
      weekday,
      levels: levelsOf(
        days.filter((x) => weekdayOf(fromDayKey(x.day)) === weekday),
      ),
    }))
    .filter((x) => x.levels.length > 1)
    .map((x) => ({ weekday: x.weekday, average: averageOf(x.levels)! }))
    .sort((a, b) => a.average - b.average)
  const standsOut =
    weekdays.length > 1 && weekdays[0].average < weekdays[1].average
  return {
    days,
    set: levels.length,
    average: averageOf(levels),
    before: averageOf(levelsOf(daysUpTo(addDays(end, -span)))),
    ...(standsOut ? { lowest: weekdays[0] } : {}),
  }
}

/** The first day energy was ever set on, if it was. */
export const firstEnergyDay = (checks: DayChecks[]): string | undefined =>
  checks
    .filter((x) => x.checklist === ENERGY && energyOn(checks, x.day))
    .map((x) => x.day)
    .sort()[0]
