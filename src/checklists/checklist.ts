import { addDays, dayKey, fromDayKey, weekdayOf } from '../calendar/dates.ts'
import { lastDayOf } from '../calendar/allDay.ts'
import { blockTimes, standIns, startsOn } from '../calendar/recurrence.ts'
import { stampAfter } from '../calendar/stamp.ts'
import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  Pause,
  TimeBlock,
} from '../calendar/types.ts'
import { timesAfter } from './mergeChecks.ts'

/** The checklist that is always there, ticked every day. */
export const EVERY_DAY = 'every-day'

/** The forever checklist as it starts, before anything is added to it. */
export const emptyEveryDay = (): Checklist => ({
  id: EVERY_DAY,
  title: 'Every day',
  kind: 'forever',
  items: [],
})

/** The habits, a list of its own that is also always there. */
export const HABITS = 'habits'

/** The habits as they start, before anything is added. */
export const emptyHabits = (): Checklist => ({
  id: HABITS,
  title: 'Habits',
  kind: 'forever',
  items: [],
})

/** A list that runs on no day at all, so nothing on it is ever due or missed. */
const onNoDay = (id: string, title: string): Checklist => ({
  id,
  title,
  kind: 'period',
  from: '1970-01-02',
  to: '1970-01-01',
  items: [],
})

/** Things to avoid, a list of its own on which a tick is nothing good. */
export const AVOID = 'avoid'

/** Things to avoid as they start, never due, also in an app from before them. */
export const emptyAvoid = () => onNoDay(AVOID, 'Days since')

/** Holds what is set for all streaks, for every device to know. */
export const STREAKS = 'streaks'

/**
 * The settings for streaks before any is switched on, kept as a list that, like
 * the things to avoid, runs on no day. When to warn is its reminder time, and
 * its items are the times a free miss was on.
 */
export const emptyStreaks = () => onNoDay(STREAKS, 'Streaks')

/** What the line about each day is kept under; see daily/dayLine.ts. */
export const LINE = 'line'

/** Holds when to be reminded of the line, as its reminder time. */
export const emptyLine = () => onNoDay(LINE, 'One line a day')

const NOT_TO_TICK = [AVOID, STREAKS, LINE]

/** The lists that are for ticking off, without those kept for other things. */
export const listsToTick = (lists: Checklist[]): Checklist[] =>
  lists.filter((x) => !NOT_TO_TICK.includes(x.id))

const ALWAYS_THERE = [
  emptyEveryDay,
  emptyHabits,
  emptyAvoid,
  emptyStreaks,
  emptyLine,
]

/** The list with this id as it starts, if it is one that is always there. */
export const emptyList = (id: string): Checklist | null =>
  ALWAYS_THERE.map((x) => x()).find((x) => x.id === id) ?? null

/** When the time block of `list` starts on `day`, if it does. */
export function blockOn(
  list: Checklist,
  day: string,
  blocks: TimeBlock[],
): { start: Date; end: Date; allDay?: boolean } | undefined {
  const block = blocks.find((b) => b.id === list.block)
  if (!block) return undefined
  const from = fromDayKey(day)
  return [block, ...standIns(block, blocks)]
    .flatMap((b) =>
      blockTimes(b, from, addDays(from, 1)).map((t) => ({
        ...t,
        allDay: b.allDay,
      })),
    )
    .find((t) => dayKey(t.start) === day)
}

/**
 * Whether `list` counts on `day`: always, from its first to last day, or on
 * the days its time block starts. A list whose block was deleted is on every
 * day, so it can still be looked at or deleted.
 */
export function isActiveOn(
  list: Checklist,
  day: string,
  blocks: TimeBlock[] = [],
): boolean {
  if (list.kind === 'forever') return true
  if (list.kind === 'block') {
    const block = blocks.find((b) => b.id === list.block)
    if (!block) return true
    const date = fromDayKey(day)
    return (
      startsOn(block, date) ||
      standIns(block, blocks).some((x) => startsOn(x, date))
    )
  }
  return !!list.from && !!list.to && list.from <= day && day <= list.to
}

/**
 * The first and last day of what `list` is for on `day`, or undefined on a day
 * it isn't on. That is the day itself, but for a time block of whole days, such
 * as a trip, all of them: its list shows on each and is ticked once for all,
 * which is kept under the first.
 */
export function spanOn(
  list: Checklist,
  day: string,
  blocks: TimeBlock[] = [],
): { first: string; last: string } | undefined {
  const block = list.kind === 'block' && blocks.find((b) => b.id === list.block)
  const from = fromDayKey(day)
  // Of two at once, it is for the one that started last.
  const [span] = (block ? [block, ...standIns(block, blocks)] : [])
    .filter((b) => b.allDay)
    .flatMap((b) => blockTimes(b, from, addDays(from, 1)))
    .sort((a, b) => +b.start - +a.start)
    .map((t) => ({ first: dayKey(t.start), last: dayKey(lastDayOf(t.end)) }))
  if (span?.first !== day && isActiveOn(list, day, blocks)) {
    return { first: day, last: day }
  }
  return span
}

/**
 * Whether `list` can be ticked before its day comes. That of a time block can,
 * as a bag is packed the evening before.
 */
export const canTickAhead = (list: Checklist, blocks: TimeBlock[]): boolean =>
  list.kind === 'block' && blocks.some((b) => b.id === list.block)

/**
 * The lists of the time blocks that start on `day`, with something on them.
 */
export const blockListsOn = (
  lists: Checklist[],
  day: string,
  checks: DayChecks[],
  blocks: TimeBlock[],
): Checklist[] =>
  lists.filter(
    (x) =>
      canTickAhead(x, blocks) &&
      spanOn(x, day, blocks)?.first === day &&
      itemsOn(x, day, checks).length > 0,
  )

/**
 * The checklists to show on `day`: the habits, if there are any, then Every
 * day, even before anything is added to it, then other lists kept forever, then
 * those for time blocks that day, then the periods and goals running, the one
 * ending soonest first.
 */
export function listsOn(
  lists: Checklist[],
  day: string,
  blocks: TimeBlock[] = [],
): Checklist[] {
  const everyDay = lists.find((x) => x.id === EVERY_DAY) ?? emptyEveryDay()
  const rank = (x: Checklist) =>
    x.kind === 'forever' ? '' : x.kind === 'block' ? '0' : (x.to ?? '')
  const others = lists
    .filter((x) => x.id !== EVERY_DAY && spanOn(x, day, blocks))
    .sort((a, b) => rank(a).localeCompare(rank(b)))
  return inOrder([everyDay, ...others])
}

/**
 * The first day a new item is on `list`: the day it is added, or for a
 * period the whole period, so it counts on every one of its days.
 */
export const firstDayFor = (list: Checklist, day: string) =>
  (list.kind === 'period' || list.kind === 'goal') &&
  list.from &&
  list.id !== AVOID
    ? list.from
    : day

/**
 * Whether `item` on `list` counts as done on `day`: ticked that day, or for
 * a goal, done on that day or before.
 */
export function isDone(
  list: Checklist,
  checks: DayChecks[],
  item: ChecklistItem,
  day: string,
): boolean {
  if (list.kind === 'goal') return !!item.doneOn && item.doneOn <= day
  return doneOn(checks, list.id, day).includes(item.id)
}

/** The goal with `item` marked done on `day`, or not done if it was. */
export function toggleGoalItem(
  list: Checklist,
  item: string,
  day: string,
): Checklist {
  return {
    ...list,
    items: list.items.map((x) =>
      x.id !== item ? x : { ...x, doneOn: x.doneOn ? undefined : day },
    ),
  }
}

/** Whether `item` had been added by `day` and not taken off before it. */
export const isListed = (
  item: Pick<ChecklistItem, 'since' | 'until'>,
  day: string,
) => item.since <= day && (!item.until || day < item.until)

/** The pause `item` is on hold for on `day`, if it is. */
export const pauseOn = (item: ChecklistItem, day: string): Pause | undefined =>
  item.pauses?.find((x) => x.from <= day && (!x.until || day < x.until))

/** The pause of `item` that isn't over yet on `today`, begun or to come. */
export const pauseAhead = (
  item: ChecklistItem,
  today: string,
): Pause | undefined => item.pauses?.find((x) => !x.until || today < x.until)

/**
 * The habit with `pause` in place of the one it is on, or none from `today`
 * on. The days it was on hold before stay that way.
 */
export function withPause(
  habit: ChecklistItem,
  pause: Pause | undefined,
  today: string,
): ChecklistItem {
  const now = pauseAhead(habit, today)
  const pauses = (habit.pauses ?? []).filter((x) => x !== now)
  if (pause) pauses.push(pause)
  else if (now && now.from < today) pauses.push({ ...now, until: today })
  const changed: ChecklistItem = { ...habit, pauses }
  if (pauses.length === 0) delete changed.pauses
  return changed
}

/** `item` with days gone by on which it was on hold after all. */
export const withPauseOver = (
  item: ChecklistItem,
  pause: Required<Pause>,
): ChecklistItem => ({ ...item, pauses: [...(item.pauses ?? []), pause] })

/** What a habit is for: certain weekdays, or a number of times a week. */
type Rule = Pick<ChecklistItem, 'days' | 'perWeek'>

/** What `item` was for on `day`, and since when. */
export function ruleOn(
  item: ChecklistItem,
  day: string,
): Rule & { from: string } {
  const earlier = item.earlier ?? []
  const before = earlier.filter((x) => x.until <= day).at(-1)?.until ?? ''
  const { days, perWeek } = earlier.find((x) => day < x.until) ?? item
  return { days, perWeek, from: before > item.since ? before : item.since }
}

/**
 * Whether `item` can be for `day`: one of its weekdays, as they were then, or
 * any for a number of times a week, and not while it is on hold.
 */
export function isDue(item: ChecklistItem, day: string): boolean {
  if (pauseOn(item, day)) return false
  const { days } = ruleOn(item, day)
  return !days?.length || days.includes(weekdayOf(fromDayKey(day)))
}

/**
 * The items on `list` that count on `day`. A habit that isn't for that
 * weekday, or is on hold, only does if it was done all the same.
 */
export function itemsOn(
  list: Checklist,
  day: string,
  checks: DayChecks[],
): ChecklistItem[] {
  return list.items.filter(
    (item) =>
      isListed(item, day) &&
      (isDue(item, day) || doneOn(checks, list.id, day).includes(item.id)),
  )
}

/**
 * The items `list` has on a day it starts to be on. Those added in the middle
 * of a trip count for it too.
 */
export const itemsFrom = (
  list: Checklist,
  day: string,
  checks: DayChecks[],
  blocks: TimeBlock[],
): ChecklistItem[] =>
  itemsOn(
    list,
    list.kind === 'block' ? (spanOn(list, day, blocks)?.last ?? day) : day,
    checks,
  )

/** The habits on the list that are for other weekdays than `day`, or on hold. */
export function habitsResting(
  list: Checklist,
  day: string,
  checks: DayChecks[],
): ChecklistItem[] {
  const on = itemsOn(list, day, checks)
  return list.items.filter((x) => isListed(x, day) && !on.includes(x))
}

const sameDays = (a: number[] = [], b: number[] = []) =>
  // None picked is every day, the same as all seven.
  [0, 1, 2, 3, 4, 5, 6].every(
    (d) => (!a.length || a.includes(d)) === (!b.length || b.includes(d)),
  )

const sameRule = (a: Rule, b: Rule) =>
  a.perWeek === b.perWeek && (!!a.perWeek || sameDays(a.days, b.days))

/** The habit for the weekdays or times a week in `rule` from `from` on. */
export function withRule(
  habit: ChecklistItem,
  { days, perWeek }: Rule,
  from: string,
): ChecklistItem {
  const rule = { days, perWeek }
  if (sameRule(habit, rule)) return habit
  const earlier: NonNullable<ChecklistItem['earlier']> = []
  for (const x of [
    ...(habit.earlier ?? []),
    {
      days: habit.days,
      ...(habit.perWeek ? { perWeek: habit.perWeek } : {}),
      until: from,
    },
  ]) {
    if ((earlier.at(-1)?.until ?? habit.since) >= from) break
    earlier.push({ ...x, until: x.until < from ? x.until : from })
  }
  // Back to what it was until then: nothing to tell apart any more.
  while (earlier.length > 0 && sameRule(earlier.at(-1)!, rule)) {
    earlier.pop()
  }
  const changed: ChecklistItem = { ...habit, ...rule, earlier }
  if (!perWeek) delete changed.perWeek
  if (earlier.length === 0) delete changed.earlier
  return changed
}

/** The id of the record for `list` on `day`. */
export const checksId = (list: string, day: string) => `${list}@${day}`

/**
 * The records in `checks` by id. Statistics, the month view and the export
 * look up one record per list, item and day, and with a search through every
 * record each time, a few years of ticks took many seconds. Changes always
 * make a new array, so each array's index can be kept.
 */
const indexes = new WeakMap<DayChecks[], Map<string, DayChecks>>()

/** The record for `list` on `day`, if there is one. */
export function recordFor(checks: DayChecks[], list: string, day: string) {
  let index = indexes.get(checks)
  if (!index) {
    index = new Map()
    // The first record wins should an id ever appear twice, as with find().
    for (const c of checks) if (!index.has(c.id)) index.set(c.id, c)
    indexes.set(checks, index)
  }
  return index.get(checksId(list, day))
}

/** Ids of the items done on `list` on `day`. */
export function doneOn(
  checks: DayChecks[],
  list: string,
  day: string,
): string[] {
  return recordFor(checks, list, day)?.done ?? []
}

/**
 * How much of a counted habit was done on `day`, up to its goal. One marked
 * done is all of it, also if it was ticked afterwards or its goal was lower
 * that day.
 */
export function amountOn(
  checks: DayChecks[],
  habit: ChecklistItem,
  day: string,
): number {
  const goal = habit.track?.goal ?? 1
  const record = recordFor(checks, HABITS, day)
  if (record?.done.includes(habit.id)) return goal
  return Math.min(goal, record?.amounts?.[habit.id] ?? 0)
}

/**
 * How much of a counted habit was noted down for `day`, whatever its goal is
 * now: 8 glasses done when 8 was the goal are still 8 when it is 10.
 */
export function notedOn(
  checks: DayChecks[],
  habit: ChecklistItem,
  day: string,
): number {
  const record = recordFor(checks, HABITS, day)
  return record?.amounts?.[habit.id] ?? amountOn(checks, habit, day)
}

/** The lists as they are shown and exported: habits, then Every day first. */
export function inOrder(lists: Checklist[]): Checklist[] {
  const place = (x: Checklist) =>
    x.id === HABITS ? 0 : x.id === EVERY_DAY ? 1 : 2
  return [...lists].sort((a, b) => place(a) - place(b))
}

/** The checks with `amount` of a counted habit done on `day`. */
export function setAmount(
  checks: DayChecks[],
  habit: ChecklistItem,
  day: string,
  amount: number,
  now = Date.now(),
): DayChecks[] {
  const goal = habit.track?.goal ?? 1
  const capped = Math.min(goal, Math.max(0, amount))
  const record = recordFor(checks, HABITS, day)
  const amounts = { ...record?.amounts }
  if (capped > 0) amounts[habit.id] = capped
  else delete amounts[habit.id]
  const others = (record?.done ?? []).filter((x) => x !== habit.id)
  return update(
    checks,
    HABITS,
    day,
    { amounts, done: capped >= goal ? [...others, habit.id] : others },
    now,
  )
}

/** The checks with exactly the items `done` ticked on `list` on `day`. */
export function setDone(
  checks: DayChecks[],
  list: string,
  day: string,
  done: string[],
  now = Date.now(),
): DayChecks[] {
  return update(checks, list, day, { done }, now)
}

/** Whether `day` is a day off for `list`. */
export function isRestDay(
  checks: DayChecks[],
  list: string,
  day: string,
): boolean {
  return !!recordFor(checks, list, day)?.rest
}

/** The most to count one by one from a reminder. */
const FEW = 20

/** Whether a habit goes up one at a time, as glasses do and 200 pages don't. */
export const countsUp = (habit: ChecklistItem): boolean =>
  !!habit.track && habit.track.goal <= FEW

/** The checks with `day` made a day off for `list`, or counted again. */
export function setRestDay(
  checks: DayChecks[],
  list: string,
  day: string,
  rest: boolean,
  now = Date.now(),
): DayChecks[] {
  return update(checks, list, day, { rest: rest || undefined }, now)
}

/** The checks with the record for `list` on `day` changed by `change`. */
export function update(
  checks: DayChecks[],
  list: string,
  day: string,
  change: Partial<DayChecks>,
  now: number,
): DayChecks[] {
  const id = checksId(list, day)
  const old = checks.find((c) => c.id === id)
  const record: DayChecks = {
    done: [],
    ...old,
    ...change,
    id,
    checklist: list,
    day,
    // Just after the day's record so far, should a clock ahead have stamped it.
    updatedAt: stampAfter([old?.updatedAt], now),
  }
  if (!record.rest) delete record.rest
  if (Object.keys(record.amounts ?? {}).length === 0) delete record.amounts
  if (Object.keys(record.texts ?? {}).length === 0) delete record.texts
  record.times = timesAfter(old, record)
  return [...checks.filter((c) => c.id !== id), record]
}

/** What is written down for `item` of `list` on `day`, or nothing. */
export function textOn(
  checks: DayChecks[],
  list: string,
  day: string,
  item: string,
): string {
  const texts = recordFor(checks, list, day)?.texts
  return texts && Object.hasOwn(texts, item) ? texts[item] : ''
}

/** The checks with `text` for `item`. Without any, it isn't done either. */
export function setText(
  checks: DayChecks[],
  list: string,
  day: string,
  item: string,
  text: string,
  now = Date.now(),
): DayChecks[] {
  const old = recordFor(checks, list, day)
  const texts = { ...old?.texts }
  delete texts[item]
  // Spaces in front would be a text that looks like none.
  const kept = text.trimStart()
  if (kept) texts[item] = kept
  const done = (old?.done ?? []).filter((x) => kept || x !== item)
  return update(checks, list, day, { texts, done }, now)
}

/** The checks with `item` ticked, or unticked if it was, on `list` on `day`. */
export function toggleCheck(
  checks: DayChecks[],
  list: string,
  day: string,
  item: string,
  now = Date.now(),
): DayChecks[] {
  const done = doneOn(checks, list, day)
  // Ticked or unticked as a whole, so how far it had got no longer holds.
  const amounts = { ...recordFor(checks, list, day)?.amounts }
  delete amounts[item]
  return update(
    checks,
    list,
    day,
    {
      done: done.includes(item)
        ? done.filter((x) => x !== item)
        : [...done, item],
      amounts,
    },
    now,
  )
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

/** How far each list of time block `block` has got for the one on `day`. */
export function blockProgress(
  lists: Checklist[],
  checks: DayChecks[],
  block: string,
  day: string,
  blocks: TimeBlock[],
): { list: Checklist; done: number; total: number }[] {
  return lists
    .filter((list) => list.kind === 'block' && list.block === block)
    .map((list) => {
      const items = itemsFrom(list, day, checks, blocks)
      const done = items.filter((x) => isDone(list, checks, x, day)).length
      return { list, done, total: items.length }
    })
    .filter((x) => x.total > 0)
}
