import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, dayKey } from '../calendar/dates.ts'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types.ts'
import {
  emptyAvoid,
  emptyEveryDay,
  setRestDay,
  toggleCheck,
} from '../checklists/checklist.ts'
import { fullness } from '../checklists/stats.ts'
import { setLine } from '../daily/dayLine.ts'
import { setEnergy } from '../energy/energy.ts'
import { noteFocused } from '../focus/log.ts'
import { KEPT_BLOCKS, keptLists } from '../streaks/streaks.ts'
import { yearReview, yearShares, yearToReview } from './year.ts'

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

test('a year is looked back on as it ends and for a week after', () => {
  const on = (day: string) => yearToReview(day)
  assert.equal(on('2026-12-30'), undefined)
  assert.equal(on('2026-12-31'), 2026)
  assert.equal(on('2027-01-01'), 2026)
  assert.equal(on('2027-01-07'), 2026)
  assert.equal(on('2027-01-08'), undefined)
  assert.equal(on('2027-11-07'), undefined)
  assert.equal(on('2027-10-31'), undefined)
})

/** The `count` days from `from` on. */
const daysFrom = (from: Date, count: number) =>
  Array.from({ length: count }, (_, i) => dayKey(addDays(from, i)))

test('the longest streaks of a year are named, the longest first', () => {
  const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => ({
    id,
    title: id,
    since: '2025-06-01',
  }))
  const all: Checklist = { ...emptyEveryDay(), items }
  let checks: DayChecks[] = []
  // a had its best run before the year, and one of 3 in it.
  checks = tick(checks, 'a', ...daysFrom(new Date(2025, 6, 1), 40))
  checks = tick(checks, 'a', ...daysFrom(new Date(2026, 2, 1), 3))
  // b's began in the year before and ended in this one.
  checks = tick(checks, 'b', ...daysFrom(new Date(2025, 11, 25), 10))
  checks = tick(checks, 'c', ...daysFrom(new Date(2026, 4, 1), 5))
  checks = tick(checks, 'd', ...daysFrom(new Date(2026, 4, 1), 4))
  checks = tick(checks, 'e', ...daysFrom(new Date(2026, 4, 1), 2))
  // Once is no streak.
  checks = tick(checks, 'f', '2026-07-01')
  // Going on into the next year, it counts up to the last day of this one.
  checks = tick(checks, 'g', ...daysFrom(new Date(2026, 11, 25), 20))
  const named = (list: Checklist, year: number, today = '2027-02-01') =>
    yearReview([list], checks, [], year, today).streaks.map(
      (x) => x.item.id + x.run,
    )
  assert.deepEqual(named(all, 2026), ['b10', 'g7', 'c5', 'd4', 'a3'])
  assert.deepEqual(named(all, 2025), ['a40', 'b7'])
  assert.deepEqual(named(all, 2027), ['g20'])
  assert.deepEqual(named(all, 2026, '2026-04-01'), ['b10', 'a3'])
  assert.deepEqual(named({ ...all, streak: false }, 2026), [])
  assert.deepEqual(named({ ...all, items: [items[5]] }, 2026), [])
  // Taken off before the year, or its streak not shown.
  const [a, b, c] = items
  const some = { ...all, items: [{ ...a, streak: false }, b, c] }
  assert.deepEqual(named(some, 2026), ['b10', 'c5'])
  const gone = { ...all, items: [{ ...b, until: '2026-01-01' }, c] }
  assert.deepEqual(named(gone, 2026), ['c5'])
})

test('a goal is reached with its last step', () => {
  const step = (id: string, doneOn?: string, until?: string) => ({
    id,
    title: id,
    since: '2026-01-01',
    doneOn,
    until,
  })
  const goal = (id: string, ...items: Checklist['items']): Checklist => ({
    id,
    title: id,
    kind: 'goal',
    from: '2026-01-01',
    to: '2026-12-31',
    items,
  })
  const goals = [
    goal('thesis', step('1', '2026-11-20'), step('2', '2026-03-01')),
    goal('move', step('3', '2026-02-01'), step('4', undefined, '2026-05-01')),
    goal('open', step('5', '2026-02-01'), step('6')),
    goal('later', step('7', '2026-12-01'), step('8', '2027-01-02')),
    goal('empty'),
  ]
  const reached = (year: number) =>
    yearReview(goals, [], [], year, '2027-02-01').goals.map((x) => [
      x.id,
      x.day,
    ])
  assert.deepEqual(reached(2026), [
    ['move', '2026-02-01'],
    ['thesis', '2026-11-20'],
  ])
  assert.deepEqual(reached(2027), [['later', '2027-01-02']])
})

test('only what is from that year is added up', () => {
  let checks: DayChecks[] = []
  for (const [day, minutes, level] of [
    ['2025-12-31', 500, 10],
    ['2026-01-01', 25, 50],
    ['2026-12-31', 50, 81],
    ['2027-01-01', 500, 10],
  ] as const) {
    checks = noteFocused(checks, day, 'a', minutes, 1)
    checks = setEnergy(checks, day, level, 1)
    checks = setLine(checks, day, 'A quiet day', 1)
  }
  // Set and taken away again, or written and cleared.
  checks = setEnergy(
    setEnergy(checks, '2026-05-01', 5, 1),
    '2026-05-01',
    undefined,
    1,
  )
  checks = setLine(setLine(checks, '2026-05-01', 'x', 1), '2026-05-01', '', 1)
  const avoid = {
    ...emptyAvoid(),
    items: [
      { id: 'smoke', title: 'Smoking', since: '2025-01-01' },
      { id: 'old', title: 'Old', since: '2025-01-01', until: '2025-05-01' },
    ],
  }
  for (const day of ['2025-12-31', '2026-01-01', '2026-06-01', '2027-01-01']) {
    checks = toggleCheck(checks, avoid.id, day, 'smoke', 1)
  }
  const taken = (id: string, day?: string) => ({
    id,
    at: 5,
    text: id,
    since: '2025-01-01',
    taken: day,
  })
  const items = [
    {
      ...list.items[0],
      rewards: [
        taken('shoes', '2026-12-31'),
        taken('book', '2026-01-01'),
        taken('before', '2025-12-31'),
        taken('after', '2027-01-01'),
        taken('waiting'),
      ],
    },
  ]
  const review = (year: number, today = '2027-02-01') =>
    yearReview([avoid, { ...list, items }], checks, [], year, today)
  const { streaks, goals, rewards, ...rest } = review(2026)
  assert.deepEqual([streaks, goals], [[], []])
  assert.deepEqual(
    rewards.map((x) => [x.id, x.title]),
    [
      ['book', 'Read'],
      ['shoes', 'Read'],
    ],
  )
  assert.deepEqual(rest, {
    avoided: [{ id: 'smoke', title: 'Smoking', times: 2 }],
    focus: { minutes: 75, days: 2 },
    energy: 66,
    lines: 2,
  })
  // Nothing is said about a year to come.
  assert.deepEqual(review(2027, '2026-12-31'), {
    streaks: [],
    goals: [],
    rewards: [],
    avoided: [],
    lines: 0,
  })
})

test('a time block that keeps a streak has one in the year', () => {
  const gym: TimeBlock = {
    id: 'gym',
    title: 'Gym',
    start: new Date(2026, 11, 1, 19).toISOString(),
    end: new Date(2026, 11, 1, 20).toISOString(),
    days: [1, 3],
    streak: true,
    colour: 'blue',
  }
  const checks = ['2026-12-01', '2026-12-03', '2026-12-08'].reduce(
    (all, day) => toggleCheck(all, KEPT_BLOCKS, day, 'gym', 1),
    [] as DayChecks[],
  )
  const [first] = yearReview([], checks, [gym], 2026, '2026-12-31').streaks
  assert.deepEqual([first.item.title, first.run], ['Gym', 3])
  assert.equal(first.item.colour, 'blue')
})
