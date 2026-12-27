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
