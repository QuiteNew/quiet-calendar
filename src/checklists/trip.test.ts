import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import { blockTimes } from '../calendar/recurrence.ts'
import type { Checklist, TimeBlock } from '../calendar/types.ts'
import { alertsBetween } from '../notifications/schedule.ts'
import {
  blockProgress,
  isActiveOn,
  isDone,
  itemsOn,
  listsOn,
  setRestDay,
  spanOn,
  toggleCheck,
} from './checklist.ts'
import { checklistSheets } from './export.ts'
import { listStats, missedCount, resultOn } from './stats.ts'

const wholeDays = (id: string, from: string, to: string): TimeBlock => ({
  id,
  title: id,
  start: fromDayKey(from).toISOString(),
  end: addDays(fromDayKey(to), 1).toISOString(),
  allDay: true,
})
/** Friday to Monday, over the end of the month. */
const trip = wholeDays('trip', '2027-01-29', '2027-02-01')
const since = '2027-01-10'
const pack: Checklist = {
  id: 'pack',
  title: 'Pack',
  kind: 'block',
  block: 'trip',
  items: [
    { id: 'socks', title: 'Socks', since },
    { id: 'map', title: 'Map', since },
  ],
}
const days = ['2027-01-29', '2027-01-30', '2027-01-31', '2027-02-01']

test('the list of a trip shows on each of its days and counts on the first', () => {
  const ids = (day: string) => listsOn([pack], day, [trip]).map((x) => x.id)
  for (const day of days) {
    assert.deepEqual(spanOn(pack, day, [trip]), {
      first: days[0],
      last: days[3],
    })
    assert.deepEqual(ids(day), ['every-day', 'pack'])
    assert.equal(isActiveOn(pack, day, [trip]), day === days[0])
  }
  for (const day of ['2027-01-28', '2027-02-02']) {
    assert.equal(spanOn(pack, day, [trip]), undefined)
    assert.deepEqual(ids(day), ['every-day'])
  }
  // With the trip deleted it is there to be dealt with, a day at a time.
  assert.deepEqual(spanOn(pack, days[1], []), { first: days[1], last: days[1] })
})

test('a block with times is only for the day it starts on', () => {
  const night: TimeBlock = {
    id: 'trip',
    title: 'Night train',
    start: new Date(2027, 0, 29, 22).toISOString(),
    end: new Date(2027, 0, 30, 6).toISOString(),
  }
  assert.deepEqual(spanOn(pack, days[0], [night]), {
    first: days[0],
    last: days[0],
  })
  assert.equal(spanOn(pack, days[1], [night]), undefined)
})

test('one day of a repeating trip that was changed goes by its own days', () => {
  const weekly = { ...trip, days: [4 as const], skipped: ['2027-02-05'] }
  const instead = {
    ...wholeDays('new', '2027-02-06', '2027-02-07'),
    standsFor: 'trip',
  }
  const on = (day: string) => spanOn(pack, day, [weekly, instead])?.first
  assert.equal(on('2027-02-01'), '2027-01-29')
  assert.equal(on('2027-02-05'), undefined)
  assert.equal(on('2027-02-07'), '2027-02-06')
  assert.equal(on('2027-02-08'), undefined)
  assert.equal(on('2027-02-14'), '2027-02-12')
})

test('one that starts comes before days off that still go on', () => {
  const course: TimeBlock = {
    id: 'trip',
    title: 'Course',
    start: new Date(2027, 0, 29, 9).toISOString(),
    end: new Date(2027, 0, 29, 10).toISOString(),
    days: [4],
    skipped: ['2027-02-05'],
  }
  const camp = {
    ...wholeDays('camp', '2027-02-05', '2027-02-13'),
    standsFor: 'trip',
  }
  const on = (day: string) => spanOn(pack, day, [course, camp])
  assert.equal(on('2027-02-11')?.first, '2027-02-05')
  assert.deepEqual(on('2027-02-12'), {
    first: '2027-02-12',
    last: '2027-02-12',
  })
})

test('every day of any whole days belongs to one that is on then', () => {
  let seed = 7
  const next = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return Math.floor((seed / 2147483648) * n)
  }
  for (let round = 0; round < 60; round++) {
    const from = addDays(fromDayKey('2027-02-20'), next(40))
    const to = addDays(from, next(7))
    const block = {
      ...wholeDays('trip', dayKey(from), dayKey(to)),
      ...(next(3) > 0 && { every: 'day' as const, interval: 1 + next(9) }),
    }
    for (let i = -3; i < 30; i++) {
      const day = addDays(from, i)
      const key = dayKey(day)
      const starts = blockTimes(block, day, addDays(day, 1))
        .map((t) => dayKey(t.start))
        .sort()
      const span = spanOn(pack, key, [block])
      assert.equal(span?.first, starts.at(-1))
      assert.equal(isActiveOn(pack, key, [block]), span?.first === key)
      if (span) assert.ok(span.first <= key && key <= span.last)
    }
  }
})

test('what is ticked on one day of a trip is ticked on all of them', () => {
  const checks = toggleCheck([], 'pack', days[0], 'socks', 1)
  for (const day of days) {
    const { first } = spanOn(pack, day, [trip])!
    const done = itemsOn(pack, day, checks).filter((x) =>
      isDone(pack, checks, x, first),
    )
    assert.deepEqual(
      done.map((x) => x.id),
      ['socks'],
    )
  }
  const got = (list: Checklist) =>
    blockProgress([list], checks, 'trip', days[0], [trip]).map((x) => [
      x.done,
      x.total,
    ])
  assert.deepEqual(got(pack), [[1, 2]])
  // Added on the third day, it is on from then, and counts for the trip.
  const tent = { id: 'tent', title: 'Tent', since: days[2] }
  const more = { ...pack, items: [...pack.items, tent] }
  assert.equal(itemsOn(more, days[1], checks).length, 2)
  assert.equal(itemsOn(more, days[2], checks).length, 3)
  assert.deepEqual(got(more), [[1, 3]])
})

test('nothing of a trip is missed before it is over', () => {
  const checks = toggleCheck([], 'pack', days[0], 'socks', 1)
  const [socks, map] = pack.items
  const went = (item: typeof map, day: string, today: string) =>
    resultOn(pack, checks, [trip], item, day, today)
  for (const today of days) {
    assert.equal(went(socks, days[0], today), 'done')
    assert.equal(went(map, days[0], today), 'open')
    assert.equal(missedCount([pack], checks, [trip], today), 0)
  }
  // It counts once, not once a day.
  assert.equal(went(map, days[1], days[3]), null)
  const after = '2027-02-02'
  assert.equal(went(map, days[0], after), 'missed')
  assert.equal(missedCount([pack], checks, [trip], after), 1)
  const [, late] = listStats(pack, checks, [trip], after)
  assert.deepEqual([late.done, late.counted], [0, 1])
  // Nor is it red in the workbook while the trip goes on.
  const row = (today: string) =>
    checklistSheets([pack], checks, [trip], today)
      .find((x) => x.name === 'Pack')!
      .rows.slice(1)
  assert.equal(row(days[2]).length, 1)
  assert.equal(row(days[2])[0][2], null)
  assert.notEqual(row(after)[0][2], null)
  // Added on the way and ticked, it has a column as well.
  const tent = { id: 'tent', title: 'Tent', since: days[2] }
  const [head, first] = checklistSheets(
    [{ ...pack, items: [...pack.items, tent] }],
    toggleCheck(checks, 'pack', days[0], 'tent', 2),
    [trip],
    days[3],
  ).find((x) => x.name === 'Pack')!.rows
  assert.equal(head.length, 4)
  assert.notEqual(first[3], null)
})

test('a trip’s list is reminded of each day until it is done', () => {
  const list = { ...pack, remindAt: '09:00' }
  const from = fromDayKey('2027-01-27').getTime()
  const to = fromDayKey('2027-02-05').getTime()
  const said = (checks: Parameters<typeof isDone>[1]) =>
    alertsBetween([], [trip], from, to, { checklists: [list], checks }).map(
      (a) => [dayKey(new Date(a.at)), a.body, a.key],
    )
  let checks = toggleCheck([], 'pack', days[0], 'socks', 1)
  assert.deepEqual(
    said(checks),
    days.map((day) => [
      day,
      '1 of 2 still to tick today',
      `checklist:pack@${day}`,
    ]),
  )
  assert.equal(said(setRestDay(checks, 'pack', days[0], true)).length, 0)
  checks = toggleCheck(checks, 'pack', days[0], 'map', 2)
  assert.deepEqual(said(checks), [])
})
