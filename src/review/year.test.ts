import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types.ts'
import {
  emptyEveryDay,
  setRestDay,
  toggleCheck,
} from '../checklists/checklist.ts'
import { fullness } from '../checklists/stats.ts'
import { KEPT_BLOCKS, keptLists } from '../streaks/streaks.ts'
import { yearShares } from './year.ts'

const list: Checklist = {
  ...emptyEveryDay(),
  items: [
    { id: 'read', title: 'Read', since: '2026-12-01' },
    { id: 'walk', title: 'Walk', since: '2026-12-30' },
  ],
}
const tick = (checks: DayChecks[], item: string, ...days: string[]) =>
  days.reduce((all, d) => toggleCheck(all, list.id, d, item, 1), checks)

test('a year has all of its days, by month', () => {
  const days = (year: number) =>
    yearShares([], [], [], year, '2026-12-31').months.map((x) => x.days.length)
  const usual = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  assert.deepEqual(days(2026), usual)
  assert.deepEqual(days(2028), [31, 29, ...usual.slice(2)])
  const { months } = yearShares([], [], [], 2026, '2026-12-31')
  assert.equal(months[0].days[0].day, '2026-01-01')
  assert.equal(months[11].days[30].day, '2026-12-31')
  assert.equal(
    new Set(months.flatMap((x) => x.days.map((d) => d.day))).size,
    365,
  )
})

test('each day is as full as it was done, and the rest is added up', () => {
  const checks = tick(
    tick([], 'read', '2026-12-02', '2026-12-30', '2026-12-31', '2027-01-01'),
    'walk',
    '2026-12-31',
  )
  const { months, total, whole } = yearShares(
    [list],
    checks,
    [],
    2026,
    '2026-12-31',
  )
  const full = (d: number) => months[11].days[d - 1].full
  assert.deepEqual([1, 2, 3, 30, 31].map(full), [0, 4, 0, 2, 4])
  // Before anything was on the list there was nothing to do.
  assert.ok(months[10].days.every((x) => x.full === -1))
  assert.deepEqual([months[10].done, months[10].counted], [0, 0])
  // 29 days with one thing on them, then two with two.
  assert.deepEqual(total, { done: 4, counted: 33 })
  assert.deepEqual([months[11].done, months[11].counted], [4, 33])
  assert.equal(whole, 2)
  // Two of three is the last step before all of it, and not all of it.
  const third = { id: 'swim', title: 'Swim', since: '2026-12-31' }
  const more = { ...list, items: [...list.items, third] }
  const nearly = yearShares([more], checks, [], 2026, '2027-01-01')
  assert.equal(nearly.months[11].days[30].full, 3)
  assert.equal(nearly.whole, 1)
})

test('today is as full as it is so far, without counting as missed', () => {
  const checks = tick([], 'read', '2026-12-31')
  const year = (all: DayChecks[]) =>
    yearShares([list], all, [], 2026, '2026-12-31')
  assert.equal(year(checks).months[11].days[30].full, 2)
  assert.deepEqual(year(checks).total, { done: 1, counted: 32 })
  assert.equal(year([]).months[11].days[30].full, 0)
  assert.deepEqual(year([]).total, { done: 0, counted: 31 })
})

test('days to come and days off have nothing in them', () => {
  const rest = setRestDay([], list.id, '2026-12-10', true, 1)
  const { months, total } = yearShares([list], rest, [], 2026, '2026-12-20')
  assert.equal(months[11].days[9].full, -1)
  assert.ok(months[11].days.slice(20).every((x) => x.full === -1))
  assert.deepEqual(total, { done: 0, counted: 18 })
})

test('a time block that keeps a streak counts on its days', () => {
  const gym: TimeBlock = {
    id: 'gym',
    title: 'Gym',
    start: new Date(2026, 11, 1, 19).toISOString(),
    end: new Date(2026, 11, 1, 20).toISOString(),
    days: [1, 3],
    streak: true,
  }
  const checks = toggleCheck([], KEPT_BLOCKS, '2026-12-03', 'gym', 1)
  const { months } = yearShares(
    keptLists([gym], '2026-12-10'),
    checks,
    [gym],
    2026,
    '2026-12-10',
  )
  const full = [1, 2, 3, 8].map((d) => months[11].days[d - 1].full)
  assert.deepEqual(full, [0, -1, 4, 0])
})

test('a day is full only with everything done', () => {
  assert.equal(fullness(0, 0), -1)
  assert.equal(fullness(0, 5), 0)
  assert.equal(fullness(1, 50), 1)
  assert.equal(fullness(1, 2), 2)
  assert.equal(fullness(2, 3), 3)
  assert.equal(fullness(99, 100), 3)
  assert.equal(fullness(100, 100), 4)
})
