import { addDays, dayKey } from '../calendar/dates.ts'
import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  TimeBlock,
} from '../calendar/types.ts'
import { happenedOn } from '../checklists/avoid.ts'
import { AVOID, LINE, listsToTick } from '../checklists/checklist.ts'
import { dayShare, fullness, type Share } from '../checklists/stats.ts'
import { lineOn } from '../daily/dayLine.ts'
import { ENERGY, energyOn } from '../energy/energy.ts'
import { FOCUS, focusedOn } from '../focus/log.ts'
import { freeMissOf } from '../streaks/freeMiss.ts'
import { bestSince, keptLists } from '../streaks/streaks.ts'

/**
 * The year to look back on `today`: this one on its last day, the one before
 * in the first week of the next.
 */
export function yearToReview(today: string): number | undefined {
  const [year, month, day] = today.split('-').map(Number)
  if (month === 12 && day === 31) return year
  return month === 1 && day <= 7 ? year - 1 : undefined
}

/** A year of days, by month, with how much of the lists was done on each. */
export interface YearShares {
  /** January first. */
  months: (Share & {
    /** Each day with how full it is, as in the month. */
    days: { day: string; full: number }[]
  })[]
  /** The whole year, without what is still open today. */
  total: Share
  /** On how many days everything was done. */
  whole: number
}

/** How the days of `year` went over `lists`, by `today`. */
export function yearShares(
  lists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  year: number,
  today: string,
): YearShares {
  const total: Share = { done: 0, counted: 0 }
  let whole = 0
  const months = Array.from({ length: 12 }, (_, month) => {
    const days: { day: string; full: number }[] = []
    const sum: Share = { done: 0, counted: 0 }
    const first = new Date(year, month, 1)
    for (let d = first; d.getMonth() === month; d = addDays(d, 1)) {
      const day = dayKey(d)
      const { done, counted, open } = dayShare(
        lists,
        checks,
        blocks,
        day,
        today,
      )
      const full = fullness(done, counted + open)
      days.push({ day, full })
      if (full === 4) whole++
      sum.done += done
      sum.counted += counted
    }
    total.done += sum.done
    total.counted += sum.counted
    return { days, ...sum }
  })
  return { months, total, whole }
}

/** What a year came to, besides how much of the lists was done. */
export interface YearReview {
  /** The longest streaks there were in it, the longest first. */
  streaks: { item: ChecklistItem; run: number }[]
  /** Goals all steps of which were done, with the day of the last one. */
  goals: { id: string; title: string; day: string }[]
  /** The rewards taken, by day, with what earned them. */
  rewards: { id: string; day: string; text: string; title: string }[]
  /** How often each thing to avoid happened. */
  avoided: { id: string; title: string; times: number }[]
  /** The minutes focused, and on how many days. */
  focus?: { minutes: number; days: number }
  /** The energy on the days it was set, on average. */
  energy?: number
  /** On how many days a line was written. */
  lines: number
}

/** How many streaks are named. */
const STREAKS_NAMED = 5

const byDay = (a: { day: string }, b: { day: string }) =>
  a.day < b.day ? -1 : a.day > b.day ? 1 : 0

/** What `year` came to, by `today`. */
export function yearReview(
  checklists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  year: number,
  today: string,
): YearReview {
  const [first, end] = [`${year}-01-01`, `${year}-12-31`]
  const last = end < today ? end : today
  const inYear = (day: string) => first <= day && day <= last
  const recorded = (list: string) =>
    checks.filter((x) => x.checklist === list && inYear(x.day))
  const freeMiss = freeMissOf(checklists)

  const streaks = [...listsToTick(checklists), ...keptLists(blocks, last)]
    .filter((list) => list.kind !== 'goal' && list.streak !== false)
    .flatMap((list) =>
      list.items
        .filter((item) => item.streak !== false && item.since <= last)
        // One taken off before the year has none in it.
        .filter((item) => !item.until || item.until > first)
        .map((item) => ({
          item,
          run: bestSince(list, item, checks, blocks, first, last, freeMiss),
        })),
    )
    // One time is no streak yet.
    .filter((x) => x.run > 1)
    .sort((a, b) => b.run - a.run)
    .slice(0, STREAKS_NAMED)

  const goals = checklists
    .filter((list) => list.kind === 'goal')
    .flatMap(({ id, title, items }) => {
      const steps = items.filter((x) => !x.until)
      const day = steps
        .map((x) => x.doneOn ?? '')
        .sort()
        .at(-1)
      return day && steps.every((x) => x.doneOn) && inYear(day)
        ? [{ id, title, day }]
        : []
    })
    .sort(byDay)

  const rewards = [...checklists.flatMap((x) => x.items), ...blocks]
    .flatMap(({ title, rewards = [] }) =>
      rewards.flatMap(({ id, text, taken }) =>
        taken && inYear(taken) ? [{ id, day: taken, text, title }] : [],
      ),
    )
    .sort(byDay)

  const avoided = (checklists.find((x) => x.id === AVOID)?.items ?? [])
    .filter((x) => x.since <= last && (!x.until || x.until > first))
    // Nothing can be said about a year to come.
    .filter(() => first <= today)
    .map(({ id, title }) => ({
      id,
      title,
      times: happenedOn(checks, id).filter(inYear).length,
    }))

  const focused = recorded(FOCUS)
    .map((x) => focusedOn(checks, x.day))
    .filter((x) => x > 0)
  const levels = recorded(ENERGY).flatMap((x) => energyOn(checks, x.day) ?? [])
  const sum = (all: number[]) => all.reduce((n, x) => n + x, 0)
  return {
    streaks,
    goals,
    rewards,
    avoided,
    ...(focused.length > 0
      ? { focus: { minutes: sum(focused), days: focused.length } }
      : {}),
    ...(levels.length > 0
      ? { energy: Math.round(sum(levels) / levels.length) }
      : {}),
    lines: recorded(LINE).filter((x) => lineOn(checks, x.day)).length,
  }
}
