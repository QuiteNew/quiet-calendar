import { addDays, startOfDay } from '../calendar/dates.ts'
import { isAllDay, itemsOn, type DayItem } from '../calendar/day.ts'
import { isRepeating } from '../calendar/recurrence.ts'
import type { Effort, Reminder, TimeBlock } from '../calendar/types.ts'
import type { Power } from './energy.ts'

/** How many days ahead something can be moved to. */
const DAYS_AHEAD = 6

/** What each adds to a day. One that doesn't say counts as some. */
const LOADS: Record<Effort, number> = { little: 1, some: 2, lot: 3 }
const loadOf = ({ entry }: DayItem) =>
  LOADS[entry.effort as Effort] ?? LOADS.some

/** Something for today put on a later day, at the same time. */
export interface Move {
  item: DayItem
  at: Date
  /** For a time block. */
  end?: Date
}

/** Whether something can be done with that much energy. */
const fits = (effort: Effort | undefined, power: Power) =>
  power === 'full' ||
  (power === 'half' ? effort !== 'lot' : effort === 'little')

/**
 * What of today's `items` is too much for the energy there is, of those that
 * could be another day: still to come, and not repeating. With little energy
 * that includes the ones that don't say what they take.
 */
export const tooMuch = (items: DayItem[], power: Power, now: Date) =>
  items.filter(
    ({ entry, at }) =>
      at > now && !isRepeating(entry) && !fits(entry.effort, power),
  )

function moved(item: DayItem, days: number): Move {
  const at = addDays(item.at, days)
  if (item.kind === 'reminder') return { item, at }
  // As long as it was, also with the clocks changing in between.
  return { item, at, end: new Date(+at + (+item.end - +item.at)) }
}

const overlaps = (a: Move, b: { at: Date; end?: Date }) =>
  !!a.end && !!b.end && a.at < b.end && b.at < a.end

/**
 * A later day for each of `items`, spread out so that none gets much more
 * than the others: the one with the least on it so far, the soonest of those.
 * A time block goes where its time is free, if there is such a day.
 */
export function laterDays(
  items: DayItem[],
  now: Date,
  reminders: Reminder[],
  blocks: TimeBlock[],
): Move[] {
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => {
    const on = itemsOn(addDays(startOfDay(now), i + 1), reminders, blocks)
    return {
      load: on.reduce((sum, x) => sum + loadOf(x), 0),
      // A birthday or a holiday doesn't take the hours of its day.
      taken: on.filter((x) => !isAllDay(x)) as { at: Date; end?: Date }[],
    }
  })
  return items.map((item) => {
    const options = days.map((day, i) => {
      const move = moved(item, i + 1)
      return { day, move, busy: day.taken.some((x) => overlaps(move, x)) }
    })
    const [best] = options.sort(
      (a, b) => Number(a.busy) - Number(b.busy) || a.day.load - b.day.load,
    )
    best.day.load += loadOf(item)
    best.day.taken.push(best.move)
    return best.move
  })
}
