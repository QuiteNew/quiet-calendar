import { LINE } from '../checklists/checklist.ts'
import { TOP } from '../daily/top.ts'
import { ENERGY } from '../energy/energy.ts'
import type { DayChecks } from './types.ts'

const NOT_LISTS = new Set([ENERGY, TOP, LINE])

const saysSomething = (x: DayChecks) =>
  x.done.length > 0 ||
  !!x.rest ||
  Object.keys(x.amounts ?? {}).length > 0 ||
  Object.keys(x.texts ?? {}).length > 0

/**
 * On how many days something was ticked on a list, and on how many the energy,
 * the top 3 or the line of the day was filled in.
 */
export function daysIn(checks: DayChecks[]) {
  const ticked = new Set<string>()
  const written = new Set<string>()
  for (const x of checks.filter(saysSomething)) {
    ;(NOT_LISTS.has(x.checklist) ? written : ticked).add(x.day)
  }
  return { ticked: ticked.size, written: written.size }
}
