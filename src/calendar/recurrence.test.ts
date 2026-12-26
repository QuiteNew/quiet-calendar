import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayKey } from './dates.ts'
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
