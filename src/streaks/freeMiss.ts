import { everyOf } from '../calendar/recurrence.ts'
import type { Checklist, ChecklistItem, TimeBlock } from '../calendar/types.ts'
import { STREAKS, isListed } from '../checklists/checklist.ts'

/*
 * The free miss: the first day something is missed in a month doesn't end its
 * streak, the second one does. Each time it is switched on is an item of the
 * list that is there for the streaks, from the start of that month until it is
 * switched off, so that the months gone by stay as they were.
 */

/** The times it was switched on for. */
export type FreeMiss = Pick<ChecklistItem, 'since' | 'until'>[]

/** One and the same each time, for what is only worked out on a change. */
const NEVER: FreeMiss = []

export const freeMissOf = (checklists: Checklist[]): FreeMiss =>
  checklists.find((x) => x.id === STREAKS)?.items ?? NEVER

export const isFreeMissOn = (free: FreeMiss, today: string): boolean =>
  free.some((x) => isListed(x, today))

/** The month of a day such as 2026-12-18. */
export const monthOf = (day: string) => day.slice(0, 7)

/** The list for the streaks with the free miss switched on or off `today`. */
export function withFreeMiss(
  list: Checklist,
  on: boolean,
  today: string,
): Checklist {
  if (on === isFreeMissOn(list.items, today)) return list
  const id = `free@${today}`
  // Switched on and off again on one day, it never was on.
  const items = list.items.filter((x) => x.id !== id)
  if (on) {
    const since = `${monthOf(today)}-01`
    items.push({ id, title: 'A free miss each month', since })
  }
  return {
    ...list,
    items: on
      ? items
      : items.map((x) => (isListed(x, today) ? { ...x, until: today } : x)),
  }
}

/**
 * Whether `list` comes round once a week or more. Something only done every
 * month would never lose its streak with a free miss in each.
 */
function comesOften(list: Checklist, blocks: TimeBlock[]): boolean {
  const block = blocks.find((x) => list.kind === 'block' && x.id === list.block)
  if (!block) return true
  const { days = [], interval = 1 } = block
  const every = everyOf(block)
  return every ? every === 'day' && interval <= 7 : interval <= days.length
}

/** Tells for each day whether the month's first miss of `list` is free on it. */
export function freeOn(
  list: Checklist,
  blocks: TimeBlock[],
  free: FreeMiss,
): (day: string) => boolean {
  if (!comesOften(list, blocks)) return () => false
  return (day) => isFreeMissOn(free, day)
}
