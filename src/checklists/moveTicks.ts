import { fromDayKey } from '../calendar/dates.ts'
import { isRepeating, startsOn } from '../calendar/recurrence.ts'
import type { CalendarData, DayChecks, TimeBlock } from '../calendar/types.ts'
import { recordFor, update } from './checklist.ts'

const isEmpty = (x: DayChecks) =>
  x.done.length === 0 &&
  !x.rest &&
  Object.keys({ ...x.amounts, ...x.texts }).length === 0

/**
 * The calendar after the time block `id` moved from one day to another, or one
 * day of it did: what was ticked for it goes along. Its lists can be ticked
 * before their day comes, so a trip put off until Saturday would have to be
 * packed again otherwise. `blocks` are those of the calendar, as they are here.
 */
export function ticksMoved(
  d: CalendarData,
  blocks: TimeBlock[],
  id: string,
  from: string,
  to: string,
  now = Date.now(),
): CalendarData {
  if (from === to) return d
  // On a day a repeating one is on by itself, the ticks there are for that.
  const block = blocks.find((b) => b.id === id)
  const isOn = (day: string) => startsOn(block!, fromDayKey(day))
  if (block && isRepeating(block) && (isOn(from) || isOn(to))) return d
  let { checks, unsynced } = d
  for (const list of d.checklists) {
    if (list.block !== id) continue
    const ticked = recordFor(checks, list.id, from)
    const there = recordFor(checks, list.id, to)
    if (!ticked || isEmpty(ticked) || (there && !isEmpty(there))) continue
    const { done, amounts, texts, rest } = ticked
    const nothing = { done: [], amounts: {}, texts: {}, rest: undefined }
    checks = update(checks, list.id, to, { done, amounts, texts, rest }, now)
    checks = update(checks, list.id, from, nothing, now)
    const changed = [from, to].map((day) => recordFor(checks, list.id, day)!.id)
    unsynced = [...new Set([...unsynced, ...changed])]
  }
  return { ...d, checks, unsynced }
}
