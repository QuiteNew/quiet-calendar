import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayKey, setFirstWeekday } from './dates.ts'
import {
  blockTimes,
  firingsBetween,
  isOver,
  occurrenceOn,
} from './recurrence.ts'
import { isBlock, isReminder } from './shape.ts'
import type { Reminder } from './types.ts'

const reminder = (
  every: 'month' | 'year',
  at: Date,
  more: Partial<Reminder> = {},
): Reminder => ({
  id: 'r',
  title: 'Rent',
  at: at.toISOString(),
  every,
  ...more,
})

/** The days it goes off on, in the years `from` up to `to`. */
const daysIn = (r: Reminder, from: number, to = from) =>
  firingsBetween(r, +new Date(from, 0, 1) - 1, +new Date(to + 1, 0, 1) - 1).map(
    ({ at }) => dayKey(new Date(at)),
  )

test('every month is on its date, or the last day of a shorter month', () => {
  const rent = reminder('month', new Date(2027, 0, 31, 9))
  assert.deepEqual(daysIn(rent, 2027), [
    '2027-01-31',
    '2027-02-28',
    '2027-03-31',
    '2027-04-30',
    '2027-05-31',
    '2027-06-30',
    '2027-07-31',
    '2027-08-31',
    '2027-09-30',
    '2027-10-31',
    '2027-11-30',
    '2027-12-31',
  ])
  assert.equal(daysIn(rent, 2028)[1], '2028-02-29')
  assert.deepEqual(daysIn(rent, 2026), [])
  // Skipped days are left out, and the time stays as it was.
  const skipping = { ...rent, skipped: ['2027-02-28'] }
  assert.equal(daysIn(skipping, 2027)[1], '2027-03-31')
  assert.equal(occurrenceOn(rent, new Date(2027, 3, 30))?.getHours(), 9)
  assert.equal(occurrenceOn(rent, new Date(2027, 3, 29)), null)
})

test('every year is on its date, a leap day on the 28th in other years', () => {
  const birthday = reminder('year', new Date(2026, 11, 24, 8))
  assert.deepEqual(daysIn(birthday, 2025, 2028), [
    '2026-12-24',
    '2027-12-24',
    '2028-12-24',
  ])
  const leap = reminder('year', new Date(2024, 1, 29, 8))
  assert.deepEqual(daysIn(leap, 2024, 2028), [
    '2024-02-29',
    '2025-02-28',
    '2026-02-28',
    '2027-02-28',
    '2028-02-29',
  ])
})

test('looking day by day and through a range find the same', () => {
  for (const every of ['month', 'year'] as const) {
    for (const date of [1, 15, 28, 29, 30, 31]) {
      const r = reminder(every, new Date(2026, 0, date, 23, 30), {
        followUp: { everyMinutes: 60, times: 1 },
        skipped: ['2026-05-15'],
      })
      const byDay: number[] = []
      for (let d = 0; d < 800; d++) {
        const at = occurrenceOn(r, new Date(2025, 10, 1 + d))
        // Sent again after midnight, on the day after.
        if (at) byDay.push(+at, +at + 3_600_000)
      }
      const from = +new Date(2025, 10, 1)
      const until = +new Date(2025, 10, 801)
      const all = firingsBetween(r, from, until).map((x) => x.at)
      assert.deepEqual(all, byDay)
      // In pieces that end at any moment, nothing is lost or said twice.
      const pieces: number[] = []
      const step = 37 * 3_600_000
      for (let at = from; at < until; at += step) {
        const end = Math.min(at + step, until)
        pieces.push(...firingsBetween(r, at, end).map((x) => x.at))
      }
      assert.deepEqual(pieces, all)
    }
  }
})

test('a monthly block past midnight shows on both days', () => {
  const block = {
    id: 'b',
    title: 'Backup',
    start: new Date(2027, 0, 31, 23).toISOString(),
    end: new Date(2027, 1, 1, 1).toISOString(),
    every: 'month' as const,
  }
  const on = (month: number, day: number) =>
    blockTimes(
      block,
      new Date(2027, month, day),
      new Date(2027, month, day + 1),
    ).map((x) => [dayKey(x.start), x.end.getHours()])
  assert.deepEqual(on(1, 28), [['2027-02-28', 1]])
  assert.deepEqual(on(2, 1), [['2027-02-28', 1]])
  assert.deepEqual(on(2, 2), [])
  assert.ok(isBlock(block))
  // Like a weekly one it can take a day at most.
  const long = new Date(2027, 1, 3).toISOString()
  assert.ok(!isBlock({ ...block, end: long }))
  assert.ok(isBlock({ ...block, end: long, every: undefined }))
})

test('a way to repeat only a newer version knows shows once', () => {
  const r = reminder('month', new Date(2027, 0, 5, 9))
  const newer = { ...r, every: 'decade' } as unknown as Reminder
  assert.ok(isReminder(newer))
  assert.ok(!isReminder({ ...r, every: 5 }))
  assert.deepEqual(daysIn(newer, 2027, 2028), ['2027-01-05'])
  // A time that can't be read doesn't keep it looking forever.
  assert.deepEqual(daysIn({ ...r, at: 'soon' }, 2027), [])
})

test('a last day is the last one it can be on', () => {
  const rent = reminder('month', new Date(2027, 0, 31, 9))
  const until = (day: string) => daysIn({ ...rent, until: day }, 2027)
  assert.deepEqual(until('2027-03-31'), [
    '2027-01-31',
    '2027-02-28',
    '2027-03-31',
  ])
  assert.equal(until('2027-03-30').length, 2)
  const pills = { ...rent, every: undefined, days: [0, 1, 2, 3, 4, 5, 6] }
  assert.equal(
    daysIn({ ...pills, until: '2027-02-02' } as Reminder, 2027).length,
    3,
  )
  // Sent again after midnight, it still belongs to its last day.
  const late = reminder('month', new Date(2027, 0, 5, 23, 30), {
    until: '2027-01-05',
    followUp: { everyMinutes: 60, times: 1 },
  })
  assert.deepEqual(daysIn(late, 2027), ['2027-01-05', '2027-01-06'])
  // It says nothing about one that doesn't repeat.
  const once = { ...rent, every: undefined, until: '2027-01-01' }
  assert.deepEqual(daysIn(once, 2027), ['2027-01-31'])
  const over = { ...rent, until: '2027-03-31' }
  assert.equal(isOver(over, new Date(2027, 2, 31, 23)), false)
  assert.equal(isOver(over, new Date(2027, 3, 1)), true)
  assert.equal(isOver(once, new Date(2027, 3, 1)), false)
  assert.ok(isReminder(over))
  assert.ok(!isReminder({ ...over, until: '2027-02-30' }))
})

test('every few weeks, months or years count from the first', () => {
  const days = (r: Reminder, to = 2027) => daysIn(r, 2027, to).slice(0, 5)
  // Monday and Thursday, first on a Thursday: the Monday of its week is over.
  const pay = {
    ...reminder('month', new Date(2027, 0, 7, 9)),
    every: undefined,
    days: [0, 3],
    interval: 2,
  } as Reminder
  const expected = [
    '2027-01-07',
    '2027-01-18',
    '2027-01-21',
    '2027-02-01',
    '2027-02-04',
  ]
  assert.deepEqual(days(pay), expected)
  // Weeks that start on Sunday here don't change which ones it is on.
  setFirstWeekday(6)
  assert.deepEqual(days(pay), expected)
  setFirstWeekday(0)
  // A Sunday is the end of its week, not the start of the next.
  const sunday = { ...pay, at: new Date(2027, 0, 10, 9).toISOString() }
  assert.deepEqual(days(sunday).slice(0, 2), ['2027-01-18', '2027-01-21'])

  const quarter = reminder('month', new Date(2026, 10, 30, 9), { interval: 3 })
  assert.deepEqual(days(quarter), [
    '2027-02-28',
    '2027-05-30',
    '2027-08-30',
    '2027-11-30',
  ])
  const filter = reminder('month', new Date(2026, 10, 3, 9), { interval: 5 })
  assert.deepEqual(days(filter, 2028).slice(0, 3), [
    '2027-04-03',
    '2027-09-03',
    '2028-02-03',
  ])
  const passport = reminder('year', new Date(2022, 5, 1, 9), { interval: 5 })
  assert.deepEqual(days(passport, 2040), [
    '2027-06-01',
    '2032-06-01',
    '2037-06-01',
  ])
  assert.ok(isReminder(quarter))
  for (const interval of [0, 1.5, -2, 100, '2']) {
    assert.ok(!isReminder({ ...quarter, interval }))
  }
})

test('every other week stays on the same weeks for years', () => {
  // Over the ends of years and clock changes, 14 days apart each time.
  const r = {
    ...reminder('month', new Date(2026, 11, 28, 2, 30)),
    every: undefined,
    days: [0],
    interval: 2,
  } as Reminder
  const all = daysIn(r, 2026, 2040)
  assert.ok(all.length > 300)
  const at = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000
  all.forEach((day, i) => {
    if (i > 0) assert.equal(at(day) - at(all[i - 1]), 14, day)
  })
})

test('every few days counts days, not hours', () => {
  const water = (at: Date, interval: number) => ({
    ...reminder('month', at, { interval }),
    every: 'day' as const,
  })
  assert.deepEqual(
    daysIn(water(new Date(2026, 11, 30, 9), 3), 2027).slice(0, 3),
    ['2027-01-02', '2027-01-05', '2027-01-08'],
  )
  // Each time at the same hour, also over the days the clocks change.
  const all = firingsBetween(
    water(new Date(2027, 0, 1, 23, 30), 2),
    +new Date(2027, 0, 1),
    +new Date(2029, 0, 1),
  ).map(({ at }) => new Date(at))
  assert.equal(all.length, 366)
  all.forEach((at, i) => {
    assert.equal(dayKey(at), dayKey(new Date(2027, 0, 1 + i * 2)))
    assert.equal(at.getHours(), 23)
  })
  const daily = { ...water(new Date(2027, 11, 30, 9), 1), interval: undefined }
  assert.equal(daysIn(daily, 2027).length, 2)
})

test('the first Monday or the last Friday of a month', () => {
  const club = reminder('month', new Date(2027, 0, 4, 9), { by: 'weekday' })
  assert.deepEqual(daysIn(club, 2027), [
    '2027-01-04',
    '2027-02-01',
    '2027-03-01',
    '2027-04-05',
    '2027-05-03',
    '2027-06-07',
    '2027-07-05',
    '2027-08-02',
    '2027-09-06',
    '2027-10-04',
    '2027-11-01',
    '2027-12-06',
  ])
  const payday = reminder('month', new Date(2027, 0, 29, 9), { by: 'last' })
  const fridays = daysIn(payday, 2027)
  assert.deepEqual(fridays.slice(0, 5), [
    '2027-01-29',
    '2027-02-26',
    '2027-03-26',
    '2027-04-30',
    '2027-05-28',
  ])
  // A fifth one is the last, as not every month has five.
  assert.deepEqual(daysIn({ ...payday, by: 'weekday' }, 2027), fridays)
  const holiday = reminder('year', new Date(2026, 10, 26, 9), { by: 'weekday' })
  assert.deepEqual(daysIn(holiday, 2026, 2028), [
    '2026-11-26',
    '2027-11-25',
    '2028-11-23',
  ])
  assert.ok(isReminder(club))
  // A way only a newer version knows goes by the date.
  const newer = { ...club, by: 'moon' } as unknown as Reminder
  assert.ok(isReminder(newer))
  assert.equal(daysIn(newer, 2027)[1], '2027-02-04')
})

test('a weekday of the month is that one in every month', () => {
  for (let date = 1; date <= 31; date++) {
    for (const by of ['weekday', 'last'] as const) {
      const first = new Date(2026, 11, date, 9)
      if (by === 'last' && date < 25) continue
      const all = daysIn(reminder('month', first, { by }), 2026, 2031)
      assert.equal(all.length, 61)
      for (const key of all) {
        const [y, m, d] = key.split('-').map(Number)
        const day = new Date(y, m - 1, d)
        assert.equal(day.getDay(), first.getDay())
        const week = new Date(y, m - 1, d + 7)
        if (by === 'last' || date > 28) {
          assert.notEqual(week.getMonth(), day.getMonth())
        } else assert.equal(Math.ceil(d / 7), Math.ceil(date / 7))
      }
    }
  }
})
