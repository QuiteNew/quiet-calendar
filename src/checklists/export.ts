import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types.ts'
import { EVERY_DAY, blockOn, isDone, itemsOn } from './checklist.ts'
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
 * A cell stays empty on a day its item wasn't on the list.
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
            on.includes(item) ? done(isDone(list, checks, item, day)) : null,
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

/**
 * The checklists as sheets for an Excel workbook, Every day first, up to and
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
  return ordered
    .filter((list) => list.items.length > 0)
    .map((list) =>
      list.kind === 'goal'
        ? goalSheet(list)
        : dailySheet(list, checks, blocks, today),
    )
}

/** A file name such as quiet-calendar-checklists-2026-12-18.xlsx. */
export const checklistFileName = (today: string) =>
  `quiet-calendar-checklists-${today}.xlsx`
