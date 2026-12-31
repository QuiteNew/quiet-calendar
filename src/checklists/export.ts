import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  TimeBlock,
} from '../calendar/types.ts'
import { lineOn, linesBefore } from '../daily/dayLine.ts'
import { energyOn, firstEnergyDay } from '../energy/energy.ts'
import { firstFocusDay, focusedOn } from '../focus/log.ts'
import { avoidedDays } from './avoid.ts'
import {
  AVOID,
  blockOn,
  inOrder,
  isDone,
  itemsFrom,
  listsToTick,
  notedOn,
} from './checklist.ts'
import { freeMissOf, type FreeMiss } from '../streaks/freeMiss.ts'
import { keptLists } from '../streaks/streaks.ts'
import { listStats, resultOn } from './stats.ts'
import type { Cell, Sheet } from './xlsx.ts'

const done = (yes: boolean): Cell =>
  yes ? { number: 1, fill: 'green' } : { number: 0, fill: 'red' }

/** What the time blocks that keep a streak are called together. */
const BLOCKS = 'Time blocks'

/** The name of an item over its column: "Water (glasses, goal 8)". */
function columnTitle({ title, track }: ChecklistItem): string {
  if (!track) return title
  return `${title} (${track.unit ? `${track.unit}, ` : ''}goal ${track.goal})`
}

/** Every day from `first` to `last`, both included. */
function daysBetween(first: string, last: string): string[] {
  const days = []
  for (let d = fromDayKey(first); dayKey(d) <= last; d = addDays(d, 1)) {
    days.push(dayKey(d))
  }
  return days
}

/**
 * A ticked-every-day list as a sheet: the days down the left, oldest first,
 * the items across the top, and 1 on green for done or 0 on red for not done.
 * A cell stays empty on a day its item wasn't on the list or a habit wasn't
 * for that weekday, and today for what isn't done yet. A counted habit has how much was done instead of the
 * 1 or 0, on green once it reached its goal.
 */
function dailySheet(
  list: Checklist,
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
): Sheet {
  const starts = list.items.map((x) => x.since)
  const first = list.kind === 'period' ? list.from! : starts.sort()[0]
  const last = list.kind === 'period' && list.to! < today ? list.to! : today
  const days = first
    ? daysBetween(first, last).filter(
        (day) => list.kind !== 'block' || blockOn(list, day, blocks),
      )
    : []
  // Only items that were on the list on one of these days get a column.
  const items = list.items.filter((item) =>
    days.some((day) => itemsFrom(list, day, checks, blocks).includes(item)),
  )
  return {
    name: list.title,
    widths: [
      12,
      ...items.map((x) => Math.min(30, Math.max(8, columnTitle(x).length + 2))),
    ],
    rows: [
      [
        { text: 'Date', bold: true },
        ...items.map((x) => ({ text: columnTitle(x), bold: true })),
      ],
      ...days.map((day) => {
        const on = itemsFrom(list, day, checks, blocks)
        return [
          { day },
          ...items.map((item): Cell => {
            if (!on.includes(item)) return null
            const yes = isDone(list, checks, item, day)
            // Today isn't over, so not yet done isn't missed, and nothing is
            // missed on a day off or with days left in the week for it.
            const pending =
              !yes &&
              resultOn(list, checks, blocks, item, day, today) !== 'missed'
            if (!item.track) return pending ? null : done(yes)
            const number = notedOn(checks, item, day)
            if (pending) return number > 0 ? { number } : null
            return { number, fill: yes ? 'green' : 'red' }
          }),
        ]
      }),
    ],
  }
}

/**
 * The time blocks that keep a streak as one sheet: a row for each day any of
 * them was on, with a cell only for those that were.
 */
function blockSheet(
  lists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
): Sheet {
  const first = lists.map((x) => x.items[0].since).sort()[0]
  return {
    name: BLOCKS,
    widths: [
      12,
      ...lists.map((x) => Math.min(30, Math.max(8, x.title.length + 2))),
    ],
    rows: [
      [
        { text: 'Date', bold: true },
        ...lists.map((x) => ({ text: x.title, bold: true })),
      ],
      ...daysBetween(first, today)
        .map((day) => ({
          day,
          results: lists.map((x) =>
            resultOn(x, checks, blocks, x.items[0], day, today),
          ),
        }))
        .filter((x) => x.results.some(Boolean))
        .map(({ day, results }): Cell[] => [
          { day },
          ...results.map((x) =>
            x === 'done' || x === 'missed' ? done(x === 'done') : null,
          ),
        ]),
    ],
  }
}

/** A goal as a sheet: each step, whether it is done, and on which day. */
function goalSheet(list: Checklist): Sheet {
  return {
    name: list.title,
    widths: [30, 8, 12],
    rows: [
      [
        { text: 'Step', bold: true },
        { text: 'Done', bold: true },
        { text: 'Done on', bold: true },
      ],
      ...list.items
        .filter((x) => !x.until)
        .map((item) => [
          { text: item.title },
          done(!!item.doneOn),
          item.doneOn ? { day: item.doneOn } : null,
        ]),
    ],
  }
}

/**
 * The things to avoid: for each day the days since they last happened, with a
 * 0 on red for one they happened on, and nothing while they weren't counted.
 */
function avoidSheet(list: Checklist, checks: DayChecks[], last: string): Sheet {
  const items = list.items.filter((x) => x.since <= last)
  const first = items.map((x) => x.since).sort()[0]
  const columns = items.map((x) => avoidedDays(checks, x, first, last))
  return {
    name: list.title,
    widths: [
      12,
      ...items.map((x) => Math.min(30, Math.max(8, x.title.length + 2))),
    ],
    rows: [
      [
        { text: 'Date', bold: true },
        ...items.map((x) => ({ text: x.title, bold: true })),
      ],
      ...(columns[0] ?? []).map(({ day }, i): Cell[] => [
        { day },
        ...columns.map((column): Cell => {
          const { days, happened } = column[i]
          if (days === undefined) return null
          return happened ? { number: days, fill: 'red' } : { number: days }
        }),
      ]),
    ],
  }
}

/** The energy set for each day, from the first it was, empty where it wasn't. */
function energySheet(checks: DayChecks[], first: string, last: string): Sheet {
  return {
    name: 'Energy',
    widths: [12, 10],
    rows: [
      [
        { text: 'Date', bold: true },
        { text: 'Energy', bold: true },
      ],
      ...daysBetween(first, last).map((day): Cell[] => {
        const level = energyOn(checks, day)
        return [
          { day },
          level === undefined ? null : { number: level / 100, percent: true },
        ]
      }),
    ],
  }
}

/** The minutes focused each day, from the first there were any. */
const focusSheet = (
  checks: DayChecks[],
  first: string,
  last: string,
): Sheet => ({
  name: 'Focus',
  widths: [12, 10],
  rows: [
    [
      { text: 'Date', bold: true },
      { text: 'Minutes', bold: true },
    ],
    ...daysBetween(first, last).map((day): Cell[] => [
      { day },
      { number: focusedOn(checks, day) },
    ]),
  ],
})

/** The line written about each day that has one, up to `today`. */
function lineSheet(checks: DayChecks[], today: string): Sheet | null {
  const lines = linesBefore(checks, today).reverse()
  const last = lineOn(checks, today)
  if (last) lines.push({ day: today, text: last })
  if (lines.length === 0) return null
  return {
    name: 'One line a day',
    widths: [12, 90],
    rows: [
      [
        { text: 'Date', bold: true },
        { text: 'Line', bold: true },
      ],
      ...lines.map(({ day, text }): Cell[] => [{ day }, { text }]),
    ],
  }
}

/** How many days the summary looks back over. */
export const SUMMARY_DAYS = 30

/**
 * A first sheet with a row for each item of the lists ticked each day: how
 * many of the last 30 days it was done, of the days it could have been, the
 * share, and its current and best streaks. With counted habits among them,
 * also how much was done a day and the goal.
 */
function summarySheet(
  lists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
  freeMiss: FreeMiss,
): Sheet {
  const head = [
    'Checklist',
    'Item',
    `Done, last ${SUMMARY_DAYS} days`,
    'Days counted',
    'Share done',
    'Streak',
    'Best streak',
  ]
  const counts = lists.some((list) => list.items.some((x) => x.track))
  if (counts) head.push('Average a day', 'Goal')
  return {
    name: 'Summary',
    widths: [18, 26, 18, 14, 12, 9, 12, 14, 16],
    rows: [
      head.map((text) => ({ text, bold: true })),
      ...lists.flatMap((list) =>
        listStats(
          list,
          checks,
          blocks,
          today,
          SUMMARY_DAYS,
          today,
          freeMiss,
        ).map((s): Cell[] => [
          { text: list.title },
          { text: s.item.title },
          { number: s.done },
          { number: s.counted },
          s.counted > 0 ? { number: s.done / s.counted, percent: true } : null,
          { number: s.streak },
          { number: s.best },
          ...(s.item.track
            ? [
                s.average === undefined
                  ? null
                  : { number: Math.round(s.average * 10) / 10 },
                {
                  text: `${s.item.track.goal} ${s.item.track.unit ?? ''}`.trim(),
                },
              ]
            : []),
        ]),
      ),
    ],
  }
}

/**
 * The checklists as sheets for an Excel workbook: a summary first when any
 * list is ticked each day, then a sheet per list, habits and Every day first,
 * up to and including `today`. Lists with nothing on them are left out. Time
 * blocks that keep a streak, things to avoid, the day's energy, the minutes
 * focused and the line about each day come last.
 */
export function checklistSheets(
  checklists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
): Sheet[] {
  const lists = inOrder(listsToTick(checklists)).filter(
    (list) => list.items.length > 0,
  )
  const sheets = lists.map((list) =>
    list.kind === 'goal'
      ? goalSheet(list)
      : dailySheet(list, checks, blocks, today),
  )
  const first = firstEnergyDay(checks)
  const focused = firstFocusDay(checks)
  const avoided = checklists.find((x) => x.id === AVOID)
  const lines = lineSheet(checks, today)
  const kept = keptLists(blocks, today)
  const daily = [
    ...lists.filter((list) => list.kind !== 'goal'),
    ...kept.map((list) => ({ ...list, title: BLOCKS })),
  ]
  return [
    ...(daily.length > 0
      ? [summarySheet(daily, checks, blocks, today, freeMissOf(checklists))]
      : []),
    ...sheets,
    ...(kept.length > 0 ? [blockSheet(kept, checks, blocks, today)] : []),
    ...(avoided?.items.some((x) => x.since <= today)
      ? [avoidSheet(avoided, checks, today)]
      : []),
    ...(first && first <= today ? [energySheet(checks, first, today)] : []),
    ...(focused && focused <= today
      ? [focusSheet(checks, focused, today)]
      : []),
    ...(lines ? [lines] : []),
  ]
}

/** A file name such as quiet-calendar-checklists-2026-12-18.xlsx. */
export const checklistFileName = (today: string) =>
  `quiet-calendar-checklists-${today}.xlsx`
