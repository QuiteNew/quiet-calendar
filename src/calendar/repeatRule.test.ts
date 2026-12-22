import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayNumber, daysOfRule, type RepeatRule } from './repeatRule.ts'

const rule = (over: Partial<RepeatRule>): RepeatRule => ({
  freq: 'MONTHLY',
  interval: 1,
  count: null,
  weekStart: 1,
  byMonth: [],
  byMonthDay: [],
  byYearDay: [],
  byDay: [],
  bySetPos: [],
  ...over,
})
const num = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return dayNumber(y, m - 1, d)
}
const days = (r: RepeatRule, start: string, last: string, from = start) =>
  daysOfRule(r, num(start), num(from), num(last)).map((n) =>
    new Date(n * 86_400_000).toISOString().slice(0, 10),
  )
const on = (weekday: number, nth = 0) => ({ weekday, nth })

test('days of the month, from its end, and ones it does not have', () => {
  assert.deepEqual(days(rule({}), '2026-01-31', '2026-05-31'), [
    '2026-01-31',
    '2026-03-31',
    '2026-05-31',
  ])
  assert.deepEqual(
    days(rule({ byMonthDay: [-1] }), '2026-01-31', '2026-03-31'),
    ['2026-01-31', '2026-02-28', '2026-03-31'],
  )
  // The last working day.
  const work = rule({
    byDay: [1, 2, 3, 4, 5].map((d) => on(d)),
    bySetPos: [-1],
  })
  assert.deepEqual(days(work, '2026-01-01', '2026-03-31'), [
    '2026-01-30',
    '2026-02-27',
    '2026-03-31',
  ])
  // Every Thursday and the 5th Sunday, whichever comes.
  const mixed = rule({ byDay: [on(4), on(0, 5)] })
  assert.deepEqual(days(mixed, '2026-03-20', '2026-03-31'), [
    '2026-03-26',
    '2026-03-29',
  ])
})

test('every other week goes by the day weeks start on', () => {
  const every = (weekStart: number) =>
    rule({ freq: 'WEEKLY', interval: 2, weekStart, byDay: [on(2), on(0)] })
  // The example the standard gives, from Tuesday August 5.
  assert.deepEqual(days(every(1), '1997-08-05', '1997-08-31'), [
    '1997-08-05',
    '1997-08-10',
    '1997-08-19',
    '1997-08-24',
  ])
  assert.deepEqual(days(every(0), '1997-08-05', '1997-08-31'), [
    '1997-08-05',
    '1997-08-17',
    '1997-08-19',
    '1997-08-31',
  ])
})

test('a leap day only comes in leap years', () => {
  assert.deepEqual(
    days(rule({ freq: 'YEARLY' }), '2020-02-29', '2029-01-01', '2021-01-01'),
    ['2024-02-29', '2028-02-29'],
  )
})

test('a count is counted from the start, and rules without a day end', () => {
  const five = rule({ freq: 'DAILY', count: 5 })
  assert.deepEqual(days(five, '2026-01-01', '2027-01-01', '2026-01-04'), [
    '2026-01-04',
    '2026-01-05',
  ])
  const never = { byMonth: [2], byMonthDay: [30] }
  for (const freq of ['DAILY', 'MONTHLY', 'YEARLY'] as const) {
    assert.deepEqual(
      days(rule({ freq, ...never }), '1990-01-01', '2029-01-01'),
      [],
    )
  }
  assert.equal(
    days(rule({ freq: 'DAILY', interval: 0 }), '2026-01-01', '2026-01-03')
      .length,
    3,
  )
})
