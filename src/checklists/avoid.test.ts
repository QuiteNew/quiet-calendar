import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isChecklist } from '../calendar/shape.ts'
import type { ChecklistItem, DayChecks } from '../calendar/types.ts'
import {
  avoidedDays,
  daysBetween,
  daysSince,
  didHappen,
  nextMark,
} from './avoid.ts'
import {
  AVOID,
  emptyAvoid,
  emptyList,
  firstDayFor,
  isActiveOn,
  listsOn,
  removeItem,
  toggleCheck,
} from './checklist.ts'
import { checklistSheets } from './export.ts'
import { missedCount } from './stats.ts'

const coffee: ChecklistItem = {
  id: 'c',
  title: 'Late coffee',
  since: '2026-12-01',
}
const happened = (...days: string[]) =>
  days.reduce(
    (checks, day) => toggleCheck(checks, AVOID, day, 'c', 1),
    [] as DayChecks[],
  )

test('the days since it last happened, and the most there were', () => {
  assert.deepEqual(daysSince([], coffee, '2026-12-27'), {
    days: 26,
    best: 26,
    last: undefined,
  })
  const checks = happened('2026-12-20', '2026-12-04')
  assert.deepEqual(daysSince(checks, coffee, '2026-12-27'), {
    days: 7,
    best: 16,
    last: '2026-12-20',
  })
  // On the day itself, and as it was before.
  assert.equal(daysSince(checks, coffee, '2026-12-20').days, 0)
  assert.equal(daysSince(checks, coffee, '2026-12-20').best, 16)
  assert.equal(daysSince(checks, coffee, '2026-12-19').days, 15)
  assert.equal(daysSince(checks, coffee, '2026-12-01').days, 0)
  assert.ok(didHappen(checks, 'c', '2026-12-20'))
  assert.ok(!didHappen(checks, 'c', '2026-12-21'))
  // Something else on the list happening is another matter.
  const tea = toggleCheck(checks, AVOID, '2026-12-26', 'tea', 2)
  assert.equal(daysSince(tea, coffee, '2026-12-27').days, 7)
})

test('counted from a later day, what happened before is left out', () => {
  const checks = happened('2026-12-04', '2026-12-20')
  const again = { ...coffee, since: '2026-12-22' }
  assert.deepEqual(daysSince(checks, again, '2026-12-27'), {
    days: 5,
    best: 5,
    last: undefined,
  })
})

test('days are counted by the date, whatever the clocks do', () => {
  assert.equal(daysBetween('2026-03-01', '2026-04-01'), 31)
  assert.equal(daysBetween('2026-10-01', '2026-11-30'), 60)
  assert.equal(daysBetween('2023-12-31', '2024-12-31'), 366)
  assert.equal(daysBetween('2026-12-27', '2026-12-27'), 0)
})

test('the next mark', () => {
  assert.deepEqual(
    [0, 1, 6, 7, 29, 90, 364, 365, 729, 730].map(nextMark),
    [1, 3, 7, 14, 30, 180, 365, 730, 730, 1095],
  )
})

test('a thing to avoid is never due or missed', () => {
  const list = { ...emptyAvoid(), items: [coffee] }
  assert.ok(isChecklist(list))
  assert.deepEqual(emptyList(AVOID), emptyAvoid())
  for (const day of ['1970-01-01', '1970-01-02', '2026-12-27']) {
    assert.ok(!isActiveOn(list, day))
    assert.ok(!listsOn([list], day).includes(list))
  }
  assert.equal(missedCount([list], [], [], '2026-12-27'), 0)
  // It starts on the day given, not with the list.
  assert.equal(firstDayFor(list, '2026-12-05'), '2026-12-05')
  assert.deepEqual(removeItem(list, 'c', '2026-12-01').items, [])
  assert.equal(removeItem(list, 'c', '2026-12-10').items[0].until, '2026-12-10')
})

test('each day of a thing to avoid, as it was then', () => {
  const checks = happened('2026-12-04', '2026-12-06')
  const item = { ...coffee, since: '2026-12-02', until: '2026-12-08' }
  const read = (first: string, last: string) =>
    avoidedDays(checks, item, first, last).map((x) =>
      x.happened ? 'x' : x.days,
    )
  assert.deepEqual(read('2026-12-01', '2026-12-09'), [
    undefined,
    0,
    1,
    'x',
    1,
    'x',
    1,
    undefined,
    undefined,
  ])
  // Starting in the middle, it knows what came before.
  assert.deepEqual(read('2026-12-03', '2026-12-05'), [1, 'x', 1])
  // The same as the count shown for the day.
  for (const { day, days } of avoidedDays(
    checks,
    coffee,
    '2026-12-01',
    '2027-04-01',
  )) {
    assert.equal(daysSince(checks, coffee, day).days, days, day)
  }
})

test('things to avoid are a sheet with the days since', () => {
  const tea = { id: 't', title: 'Tea', since: '2026-12-03' }
  const list = { ...emptyAvoid(), items: [coffee, tea] }
  const checks = happened('2026-12-03')
  const [sheet, ...others] = checklistSheets([list], checks, [], '2026-12-04')
  assert.equal(others.length, 0)
  assert.equal(sheet.name, 'Days since')
  assert.deepEqual(sheet.rows.slice(1), [
    [{ day: '2026-12-01' }, { number: 0 }, null],
    [{ day: '2026-12-02' }, { number: 1 }, null],
    [{ day: '2026-12-03' }, { number: 0, fill: 'red' }, { number: 0 }],
    [{ day: '2026-12-04' }, { number: 1 }, { number: 1 }],
  ])
  assert.deepEqual(checklistSheets([emptyAvoid()], [], [], '2026-12-04'), [])
  // One that starts later, on a device a day ahead, has no column yet.
  const later = {
    ...emptyAvoid(),
    items: [coffee, { ...tea, since: '2027-01-01' }],
  }
  assert.equal(
    checklistSheets([later], [], [], '2026-12-04')[0].rows[0].length,
    2,
  )
})
