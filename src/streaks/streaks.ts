import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import { isRepeating, standIns } from '../calendar/recurrence.ts'
import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  TimeBlock,
} from '../calendar/types.ts'
import { listsToTick } from '../checklists/checklist.ts'
import {
  listDay,
  nextRun,
  resultIn,
  resultOn,
  type Run,
} from '../checklists/stats.ts'
import { countsAsMiss } from '../checklists/perWeek.ts'
import { freeMissOf, freeOn, monthOf, type FreeMiss } from './freeMiss.ts'

/*
 * Streaks: how many times in a row something was done, on the days it was
 * for. Habits and the items of checklists have one through their ticks. A
 * repeating time block has one when that is switched on, and is then ticked
 * like the only item of a checklist that runs on the block's days.
 */

/** The list the ticks of time blocks are kept under, which is never shown. */
export const KEPT_BLOCKS = 'kept-blocks'

/** Whether `block` is ticked off each time, to keep a streak. */
export const keepsStreak = (block: TimeBlock): boolean =>
  !!block.streak && isRepeating(block)

/** `block` with those of `blocks` in place of it on days changed since. */
export const withStandIns = (block: TimeBlock, blocks: TimeBlock[]) => [
  block,
  ...standIns(block, blocks),
]

/** The checklist a time block would be, with itself as the only item. */
export function listOfBlock(
  block: TimeBlock,
  blocks: TimeBlock[] = [block],
): Checklist {
  // The first or last time may have been moved to a day outside its own.
  const moved = standIns(block, blocks).map((x) => dayKey(new Date(x.start)))
  const [since] = [dayKey(new Date(block.start)), ...moved].sort()
  const last = block.until && [block.until, ...moved].sort().at(-1)
  return {
    id: KEPT_BLOCKS,
    title: block.title,
    kind: 'block',
    block: block.id,
    items: [
      {
        id: block.id,
        title: block.title,
        since,
        ...(last && { until: dayKey(addDays(fromDayKey(last), 1)) }),
        rewards: block.rewards,
        colour: block.colour,
      },
    ],
  }
}

/** One for every time block that keeps a streak and began by `day`, by name. */
export const keptLists = (blocks: TimeBlock[], day: string): Checklist[] =>
  blocks
    .filter(keepsStreak)
    .map((x) => listOfBlock(x, blocks))
    .filter((x) => x.items[0].since <= day)
    .sort((a, b) => a.title.localeCompare(b.title))

/**
 * How many times in a row each of `items` was done by the end of `day`. One
 * still open `today` doesn't end the streak, and days it wasn't for,
 * days off and pauses are passed over, and so is a free miss.
 */
function runsOn(
  list: Checklist,
  items: ChecklistItem[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  day: string,
  today: string,
  freeMiss: FreeMiss,
): Map<string, number> {
  const isFree = freeOn(list, blocks, freeMiss)
  const runs = new Map(items.map((x) => [x.id, 0]))
  // The last miss passed over, with the run from there on. If another one comes
  // up earlier in its month, that one was the free one and this the end.
  const passed = new Map<string, { month: string; run: number }>()
  // Each day is looked up once for all items that are still going.
  let going = items
  for (let d = fromDayKey(day); going.length > 0; d = addDays(d, -1)) {
    const key = dayKey(d)
    const listOnDay = listDay(list, checks, blocks, key, today)
    going = going.filter((item) => {
      if (key < item.since) return false
      const result = resultIn(listOnDay, item, today)
      const run = runs.get(item.id)!
      if (result === 'done') runs.set(item.id, run + 1)
      if (result !== 'missed') return true
      const later = passed.get(item.id)
      if (later?.month === monthOf(key)) {
        runs.set(item.id, later.run)
        return false
      }
      passed.set(item.id, { month: monthOf(key), run })
      return isFree(key)
    })
  }
  return runs
}

/** The same for a single item. */
export const runOn = (
  list: Checklist,
  item: ChecklistItem,
  checks: DayChecks[],
  blocks: TimeBlock[],
  day: string,
  today = day,
  freeMiss: FreeMiss = [],
): number =>
  runsOn(list, [item], checks, blocks, day, today, freeMiss).get(item.id)!

/** The longest streak `item` had on any day from `from` to `today`. */
export function bestSince(
  list: Checklist,
  item: ChecklistItem,
  checks: DayChecks[],
  blocks: TimeBlock[],
  from: string,
  today: string,
  freeMiss: FreeMiss = [],
): number {
  const isFree = freeOn(list, blocks, freeMiss)
  // From the start of the month, to know whether its free miss was used.
  const first = fromDayKey(`${monthOf(from)}-01`)
  const before = dayKey(addDays(first, -1))
  let run: Run = {
    run: runOn(list, item, checks, blocks, before, today, freeMiss),
  }
  let best = 0
  for (let d = first; dayKey(d) <= today; d = addDays(d, 1)) {
    const day = dayKey(d)
    const result = resultOn(list, checks, blocks, item, day, today)
    run = nextRun(run, result, day, isFree)
    if (day >= from) best = Math.max(best, run.run)
  }
  return best
}

/** The same for a time block, one of `blocks`. */
export function blockRun(
  block: TimeBlock,
  checks: DayChecks[],
  day: string,
  freeMiss: FreeMiss = [],
  blocks: TimeBlock[] = [block],
): number {
  const own = withStandIns(block, blocks)
  const list = listOfBlock(block, own)
  return runOn(list, list.items[0], checks, own, day, day, freeMiss)
}

/** Of `items`, those a miss on `day` would end the streak of. */
function withoutFreeMiss(
  list: Checklist,
  items: ChecklistItem[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  day: string,
  freeMiss: FreeMiss,
): ChecklistItem[] {
  if (!freeOn(list, blocks, freeMiss)(day)) return items
  const missed = new Set<ChecklistItem>()
  const first = fromDayKey(`${monthOf(day)}-01`)
  for (let d = first; dayKey(d) < day; d = addDays(d, 1)) {
    const listOnDay = listDay(list, checks, blocks, dayKey(d), day)
    for (const x of items) {
      if (resultIn(listOnDay, x, day) === 'missed') missed.add(x)
    }
  }
  return items.filter((x) => missed.has(x))
}

/** A streak that ends with the day unless something is done yet. */
export interface AtRisk {
  title: string
  run: number
  /** The reward that doing it today would earn. */
  reward?: string
}

/**
 * The streaks still open on `day`, the longest first: of habits, of the items
 * of checklists and of time blocks, but not where they were switched off, or
 * where the month's free miss is still there. One time is no streak yet.
 */
export function streaksAtRisk(
  checklists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  day: string,
): AtRisk[] {
  const freeMiss = freeMissOf(checklists)
  const lists = [...listsToTick(checklists), ...keptLists(blocks, day)]
  return lists
    .filter((list) => list.streak !== false)
    .flatMap((list) => {
      const listOnDay = listDay(list, checks, blocks, day, day)
      const open = withoutFreeMiss(
        list,
        list.items.filter(
          (item) =>
            item.streak !== false &&
            resultIn(listOnDay, item, day) === 'open' &&
            countsAsMiss(checks, item, day),
        ),
        checks,
        blocks,
        day,
        freeMiss,
      )
      const runs = runsOn(list, open, checks, blocks, day, day, freeMiss)
      return open.map((item) => {
        const run = runs.get(item.id)!
        const reward = item.rewards?.find(
          (x) =>
            !x.taken &&
            x.at === run + 1 &&
            // Not one that was earned before and only waits to be taken.
            bestSince(list, item, checks, blocks, x.since, day, freeMiss) <
              x.at,
        )
        return { title: item.title, run, reward: reward?.text }
      })
    })
    .filter((x) => x.run > 1)
    .sort((a, b) => b.run - a.run)
}

/** How many streaks a warning names. */
const NAMED = 4

/** What the warning about `streaks` says. */
export function streakWarning(streaks: AtRisk[]): {
  title: string
  body: string
} {
  if (streaks.length === 1) {
    const [{ title, run, reward }] = streaks
    return {
      title: 'Don’t lose your streak',
      body:
        `${title}: ${run} in a row, and still to do today` +
        (reward ? `. One more earns you: ${reward}` : ''),
    }
  }
  const more = streaks.length - NAMED
  const named = streaks
    .slice(0, NAMED)
    .map((x) => `${x.title} (${x.run} in a row)`)
  return {
    title: `Don’t lose your ${streaks.length} streaks`,
    body: named.join(', ') + (more > 0 ? ` and ${more} more` : ''),
  }
}
