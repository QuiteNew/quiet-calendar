import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types.ts'
import { EVERY_DAY, blockOn, isDone, isRestDay, itemsOn } from './checklist.ts'
import { listStats } from './stats.ts'
import type { Cell, Sheet } from './xlsx.ts'

const done = (yes: boolean): Cell =>
  yes ? { number: 1, fill: 'green' } : { number: 0, fill: 'red' }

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
 * A cell stays empty on a day its item wasn't on the list, and today for
 * what isn't done yet.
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
    days.some((day) => itemsOn(list, day).includes(item)),
  )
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
      ...days.map((day) => {
        const on = itemsOn(list, day)
        return [
          { day },
          ...items.map((item) =>
            !on.includes(item)
              ? null
              : isDone(list, checks, item, day)
                ? done(true)
                : // Today isn't over, so not yet done isn't missed, and
                  // nothing is missed on a day off.
                  day === today || isRestDay(checks, list.id, day)
                  ? null
                  : done(false),
          ),
        ]
      }),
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

/** How many days the summary looks back over. */
export const SUMMARY_DAYS = 30

/**
 * A first sheet with a row for each item of the lists ticked each day: how
 * many of the last 30 days it was done, of the days it could have been, the
 * share, and its current and best streaks.
 */
function summarySheet(
  lists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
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
  return {
    name: 'Summary',
    widths: [18, 26, 18, 14, 12, 9, 12],
    rows: [
      head.map((text) => ({ text, bold: true })),
      ...lists
        .filter((list) => list.kind !== 'goal')
        .flatMap((list) =>
          listStats(list, checks, blocks, today, SUMMARY_DAYS).map(
            (s): Cell[] => [
              { text: list.title },
              { text: s.item.title },
              { number: s.done },
              { number: s.counted },
              s.counted > 0
                ? { number: s.done / s.counted, percent: true }
                : null,
              { number: s.streak },
              { number: s.best },
            ],
          ),
        ),
    ],
  }
}

/**
 * The checklists as sheets for an Excel workbook: a summary first when any
 * list is ticked each day, then a sheet per list, Every day first, up to and
 * including `today`. Lists with nothing on them are left out.
 */
export function checklistSheets(
  checklists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
): Sheet[] {
  const ordered = [
    ...checklists.filter((x) => x.id === EVERY_DAY),
    ...checklists.filter((x) => x.id !== EVERY_DAY),
  ]
  const lists = ordered.filter((list) => list.items.length > 0)
  const sheets = lists.map((list) =>
    list.kind === 'goal'
      ? goalSheet(list)
      : dailySheet(list, checks, blocks, today),
  )
  return lists.some((list) => list.kind !== 'goal')
    ? [summarySheet(lists, checks, blocks, today), ...sheets]
    : sheets
}

/** A file name such as quiet-calendar-checklists-2026-12-18.xlsx. */
export const checklistFileName = (today: string) =>
  `quiet-calendar-checklists-${today}.xlsx`
