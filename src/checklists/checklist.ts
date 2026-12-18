import type { Checklist, ChecklistItem, DayChecks } from '../calendar/types.ts'

/** The checklist that is always there, ticked every day. */
export const EVERY_DAY = 'every-day'

/** The forever checklist as it starts, before anything is added to it. */
export const emptyEveryDay = (): Checklist => ({
  id: EVERY_DAY,
  title: 'Every day',
  kind: 'forever',
  items: [],
})

/** The items on `list` on `day`: added by then and not taken off before. */
export function itemsOn(list: Checklist, day: string): ChecklistItem[] {
  return list.items.filter(
    (item) => item.since <= day && (!item.until || day < item.until),
  )
}

/** The id of the record for `list` on `day`. */
export const checksId = (list: string, day: string) => `${list}@${day}`

/** Ids of the items done on `list` on `day`. */
export function doneOn(
  checks: DayChecks[],
  list: string,
  day: string,
): string[] {
  return checks.find((c) => c.id === checksId(list, day))?.done ?? []
}

/** The checks with `item` ticked, or unticked if it was, on `list` on `day`. */
export function toggleCheck(
  checks: DayChecks[],
  list: string,
  day: string,
  item: string,
  now = Date.now(),
): DayChecks[] {
  const id = checksId(list, day)
  const done = doneOn(checks, list, day)
  const record: DayChecks = {
    id,
    checklist: list,
    day,
    done: done.includes(item)
      ? done.filter((x) => x !== item)
      : [...done, item],
    updatedAt: now,
  }
  return [...checks.filter((c) => c.id !== id), record]
}

/**
 * The list with `item` taken off from `day` on. Days before keep it, with
 * whether it was done; an item added on `day` or later goes completely.
 */
export function removeItem(
  list: Checklist,
  item: string,
  day: string,
): Checklist {
  return {
    ...list,
    items: list.items
      .filter((x) => x.id !== item || x.since < day)
      .map((x) => (x.id === item ? { ...x, until: day } : x)),
  }
}
