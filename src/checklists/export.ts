import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  TimeBlock,
} from '../calendar/types.ts'
import { energyOn, firstEnergyDay } from '../energy/energy.ts'
import {
  blockOn,
  inOrder,
  isDone,
  isRestDay,
  itemsOn,
  listsToTick,
  notedOn,
} from './checklist.ts'
import { listStats } from './stats.ts'
import type { Cell, Sheet } from './xlsx.ts'

const done = (yes: boolean): Cell =>
  yes ? { number: 1, fill: 'green' } : { number: 0, fill: 'red' }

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
    days.some((day) => itemsOn(list, day, checks).includes(item)),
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
        const on = itemsOn(list, day, checks)
        return [
          { day },
          ...items.map((item): Cell => {
            if (!on.includes(item)) return null
            const yes = isDone(list, checks, item, day)
            // Today isn't over, so not yet done isn't missed, and nothing is
            // missed on a day off.
            const pending =
              !yes && (day === today || isRestDay(checks, list.id, day))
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
            ],
          ),
        ),
    ],
  }
}

/**
 * The checklists as sheets for an Excel workbook: a summary first when any
 * list is ticked each day, then a sheet per list, habits and Every day first,
 * up to and including `today`. Lists with nothing on them are left out. The
 * day's energy comes last, if it was ever set.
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
  return [
    ...(lists.some((list) => list.kind !== 'goal')
      ? [summarySheet(lists, checks, blocks, today)]
      : []),
    ...sheets,
    ...(first && first <= today ? [energySheet(checks, first, today)] : []),
  ]
}

/** A file name such as quiet-calendar-checklists-2026-12-18.xlsx. */
export const checklistFileName = (today: string) =>
  `quiet-calendar-checklists-${today}.xlsx`
