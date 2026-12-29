import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import { isRepeating } from '../calendar/recurrence.ts'
import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  TimeBlock,
} from '../calendar/types.ts'
import { listsToTick } from '../checklists/checklist.ts'
import { listDay, resultIn, resultOn } from '../checklists/stats.ts'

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

/** The checklist a time block would be, with itself as the only item. */
export const listOfBlock = (block: TimeBlock): Checklist => ({
  id: KEPT_BLOCKS,
  title: block.title,
  kind: 'block',
  block: block.id,
  items: [
    {
      id: block.id,
      title: block.title,
      since: dayKey(new Date(block.start)),
      rewards: block.rewards,
    },
  ],
})

/**
 * How many times in a row each of `items` was done by the end of `day`. One
 * still open `today` doesn't end the streak, and days it wasn't for,
 * days off and pauses are passed over.
 */
function runsOn(
  list: Checklist,
  items: ChecklistItem[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  day: string,
  today: string,
): Map<string, number> {
  const runs = new Map(items.map((x) => [x.id, 0]))
  // Each day is looked up once for all items that are still going.
  let going = items
  for (let d = fromDayKey(day); going.length > 0; d = addDays(d, -1)) {
    const key = dayKey(d)
    const listOnDay = listDay(list, checks, blocks, key, today)
    going = going.filter((item) => {
      if (key < item.since) return false
      const result = resultIn(listOnDay, item, today)
      if (result === 'done') runs.set(item.id, runs.get(item.id)! + 1)
      return result !== 'missed'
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
): number => runsOn(list, [item], checks, blocks, day, today).get(item.id)!

/** The longest streak `item` had on any day from `from` to `today`. */
export function bestSince(
  list: Checklist,
  item: ChecklistItem,
  checks: DayChecks[],
  blocks: TimeBlock[],
  from: string,
  today: string,
): number {
  const before = dayKey(addDays(fromDayKey(from), -1))
  let run = runOn(list, item, checks, blocks, before, today)
  let best = 0
  for (let d = fromDayKey(from); dayKey(d) <= today; d = addDays(d, 1)) {
    const result = resultOn(list, checks, blocks, item, dayKey(d), today)
    if (result === 'done') run++
    else if (result === 'missed') run = 0
    best = Math.max(best, run)
  }
  return best
}

/** The same for a time block. */
export function blockRun(
  block: TimeBlock,
  checks: DayChecks[],
  day: string,
): number {
  const list = listOfBlock(block)
  return runOn(list, list.items[0], checks, [block], day)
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
 * of checklists and of time blocks, but not where they were switched off. One
 * time is no streak yet.
 */
export function streaksAtRisk(
  checklists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  day: string,
): AtRisk[] {
  const lists = [
    ...listsToTick(checklists),
    ...blocks.filter(keepsStreak).map(listOfBlock),
  ]
  return lists
    .filter((list) => list.streak !== false)
    .flatMap((list) => {
      const listOnDay = listDay(list, checks, blocks, day, day)
      const open = list.items.filter(
        (item) =>
          item.streak !== false && resultIn(listOnDay, item, day) === 'open',
      )
      const runs = runsOn(list, open, checks, blocks, day, day)
      return open.map((item) => {
        const run = runs.get(item.id)!
        const reward = item.rewards?.find(
          (x) =>
            !x.taken &&
            x.at === run + 1 &&
            // Not one that was earned before and only waits to be taken.
            bestSince(list, item, checks, blocks, x.since, day) < x.at,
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
