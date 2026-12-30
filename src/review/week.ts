import {
  addDays,
  dayKey,
  dayOfWeek,
  fromDayKey,
  startOfWeek,
} from '../calendar/dates.ts'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types.ts'
import { avoidedDays, type AvoidedDay } from '../checklists/avoid.ts'
import { AVOID, inOrder } from '../checklists/checklist.ts'
import { dayShare, listStats, type ItemStats } from '../checklists/stats.ts'
import { lineOn } from '../daily/dayLine.ts'
import { topOn } from '../daily/top.ts'
import { energyStats } from '../energy/energy.ts'
import { focusStats } from '../focus/log.ts'
import { freeMissOf } from '../streaks/freeMiss.ts'
import { KEPT_BLOCKS, keepsStreak, listOfBlock } from '../streaks/streaks.ts'

/*
 * A week to look back on: how much of the checklists was done on its days, how
 * each thing on them went, and what was written down about the days.
 */

/** The days of the week that `day` is in, as weeks start on this device. */
export function weekOf(day: string): string[] {
  const first = startOfWeek(fromDayKey(day))
  return Array.from({ length: 7 }, (_, i) => dayKey(addDays(first, i)))
}

/** The same day so many weeks later, or earlier for a number below 0. */
export const weeksAfter = (day: string, weeks: number): string =>
  dayKey(addDays(fromDayKey(day), 7 * weeks))

/**
 * A day of the week to look back on `today`: this one on its last day, the one
 * before on the first day after it, and none in between.
 */
export function weekToReview(today: string): string | undefined {
  const at = dayOfWeek(fromDayKey(today))
  return at === 6 ? today : at === 0 ? weeksAfter(today, -1) : undefined
}

/** How much was done, of what counted. */
export interface Share {
  done: number
  counted: number
}

/** The items of one checklist, or the time blocks that keep a streak. */
export interface WeekGroup {
  id: string
  title: string
  items: ItemStats[]
}

/** What was written down about a day. */
export interface DayNotes {
  day: string
  line: string
  /** Its top 3, without the empty places. */
  top: { id: string; text: string; done: boolean }[]
}

export interface Week {
  /** Each day, with today's share out of everything on it. */
  days: (Share & { day: string })[]
  /** All of them together, without what is still open today. */
  total: Share
  /** The week before, if there was anything then. */
  before?: Share
  groups: WeekGroup[]
  /** Steps of goals that were done, by day. */
  steps: { id: string; day: string; title: string; goal: string }[]
  /** The days something was written about. */
  notes: DayNotes[]
  /** The energy of each day it was set on, on average, and the week before. */
  energy?: { levels: (number | undefined)[]; average: number; before?: number }
  /** The minutes focused on each day, if any, and the week before. */
  focus?: { minutes: number[]; total: number; before?: number }
  /** The rewards taken, by day, with what earned them. */
  rewards: { id: string; day: string; text: string; title: string }[]
  /** Things to avoid, with how each day went, as far as the week has come. */
  avoided: { id: string; title: string; days: AvoidedDay[] }[]
}

const byDay = (a: { day: string }, b: { day: string }) =>
  a.day < b.day ? -1 : a.day > b.day ? 1 : 0

const sum = (shares: Share[]): Share => ({
  done: shares.reduce((n, x) => n + x.done, 0),
  counted: shares.reduce((n, x) => n + x.counted, 0),
})

/** How the week of `day` went, by `today`. */
export function weekReview(
  checklists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  day: string,
  today: string,
): Week {
  const freeMiss = freeMissOf(checklists)
  const days = weekOf(day)
  const lists = inOrder(checklists)
  const daily = lists.filter((x) => x.kind !== 'goal')
  const kept = blocks.filter(keepsStreak).map(listOfBlock)
  const all = [...daily, ...kept]
  const shareOn = (x: string) => dayShare(all, checks, blocks, x, today)
  const shares = days.map(shareOn)
  const before = sum(weekOf(weeksAfter(day, -1)).map(shareOn))

  const energy = energyStats(checks, days[6], 7)
  const focus = focusStats(checks, days[6], 7)
  const rewarded = [...checklists.flatMap((x) => x.items), ...blocks]
  const avoided = checklists.find((x) => x.id === AVOID)?.items ?? []

  const statsOf = (list: Checklist) =>
    listStats(list, checks, blocks, today, 7, days[6], freeMiss)
      // Those that were for none of these days have nothing to show.
      .filter((x) => x.days.some((d) => d.result))
  return {
    days: shares.map(({ done, counted, open }, i) => ({
      day: days[i],
      done,
      counted: counted + open,
    })),
    total: sum(shares),
    ...(before.counted > 0 ? { before } : {}),
    groups: [
      ...daily.map((list) => ({
        id: list.id,
        title: list.title,
        items: statsOf(list).map((x) =>
          list.streak === false ? { ...x, streak: 0 } : x,
        ),
      })),
      {
        id: KEPT_BLOCKS,
        title: 'Time blocks',
        items: kept.flatMap(statsOf),
      },
    ].filter((x) => x.items.length > 0),
    steps: lists
      .filter((x) => x.kind === 'goal')
      .flatMap((goal) =>
        goal.items.flatMap(({ id, title, doneOn }) =>
          doneOn && days.includes(doneOn)
            ? [{ id, day: doneOn, title, goal: goal.title }]
            : [],
        ),
      )
      .sort(byDay),
    notes: days
      .map((x) => ({
        day: x,
        line: lineOn(checks, x),
        top: topOn(checks, x)
          .filter((y) => y.text)
          .map(({ id, text, done }) => ({ id, text, done })),
      }))
      .filter((x) => x.line || x.top.length > 0),
    ...(energy.average === undefined
      ? {}
      : {
          energy: {
            levels: energy.days.map((x) => x.level),
            average: energy.average,
            before: energy.before,
          },
        }),
    ...(focus.total === 0
      ? {}
      : {
          focus: {
            minutes: focus.days.map((x) => x.minutes),
            total: focus.total,
            before: focus.before,
          },
        }),
    rewards: rewarded
      .flatMap(({ title, rewards = [] }) =>
        rewards.flatMap(({ id, text, taken }) =>
          taken && days.includes(taken)
            ? [{ id, day: taken, text, title }]
            : [],
        ),
      )
      .sort(byDay),
    avoided: avoided
      .map(({ id, title, ...rest }) => ({
        id,
        title,
        days: avoidedDays(checks, { id, title, ...rest }, days[0], days[6]).map(
          (x) => (x.day > today ? { day: x.day, happened: false } : x),
        ),
      }))
      .filter((x) => x.days.some((d) => d.days !== undefined)),
  }
}
