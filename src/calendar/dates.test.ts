import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addDays,
  dayOfWeek,
  dayKey,
  dayWithin,
  formatTime,
  fromDayKey,
  inWeekOrder,
  startOfDay,
  setFirstWeekday,
  startOfWeek,
  weekNumber,
  weekOrder,
  weekdayOf,
} from './dates.ts'

test('weeks start on Monday or Sunday, and repeat days keep their numbers', () => {
  // Saturday 19 December 2026.
  const saturday = new Date(2026, 11, 19, 15, 30)
  try {
    setFirstWeekday(0)
    assert.equal(dayKey(startOfWeek(saturday)), '2026-12-14')
    assert.equal(dayOfWeek(saturday), 5)
    assert.deepEqual(inWeekOrder([6, 0, 2]), [0, 2, 6])

    setFirstWeekday(6)
    assert.equal(dayKey(startOfWeek(saturday)), '2026-12-13')
    assert.equal(dayOfWeek(saturday), 6)
    assert.equal(dayOfWeek(new Date(2026, 11, 13)), 0)
    assert.deepEqual(weekOrder(), [6, 0, 1, 2, 3, 4, 5])
    assert.deepEqual(inWeekOrder([6, 0, 2]), [6, 0, 2])
    // Saturday is still day 5, whichever day the week starts on.
    assert.equal(weekdayOf(saturday), 5)
  } finally {
    setFirstWeekday(0)
  }
})

test('stepping day by day from a start of day stays on starts of days', () => {
  // A year of days, wherever the clocks change and even when they skip
  // midnight, each one the next date and starting at its first moment.
  let d = fromDayKey('2026-01-01')
  for (let i = 1; i <= 366; i++) {
    const next = addDays(d, 1)
    assert.equal(next.getTime(), startOfDay(next).getTime(), dayKey(next))
    assert.equal(
      dayKey(next),
      dayKey(new Date(2026, 0, 1 + i, 12)),
      `${dayKey(d)} + 1`,
    )
    d = next
  }
  // Any other time keeps its time of day.
  const tea = new Date(2026, 2, 7, 16, 30)
  assert.equal(addDays(tea, 2).getHours(), 16)
  assert.equal(addDays(tea, 2).getDate(), 9)
})

test('times read as the device writes them, on days the clocks change too', () => {
  const own = (d: Date) =>
    d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  for (const day of [new Date(2026, 2, 29), new Date(2026, 9, 25)]) {
    for (let minute = 0; minute < 24 * 60; minute++) {
      const at = new Date(day.getTime() + minute * 60_000)
      assert.equal(formatTime(at), own(at), at.toISOString())
    }
  }
  assert.equal(formatTime(new Date(NaN)), '')
})

test('going back over a day the place left out gets past it', () => {
  // Setting the zone back needs its name: without one the old stays.
  const before = Intl.DateTimeFormat().resolvedOptions().timeZone
  process.env.TZ = 'Pacific/Apia'
  try {
    // Samoa went from the 29th of December 2011 straight to the 31st.
    for (const hour of [0, 10]) {
      const after = new Date(2011, 11, 31, hour)
      assert.equal(dayKey(addDays(after, -1)), '2011-12-29')
      assert.equal(dayKey(addDays(after, -3)), '2011-12-28')
      assert.equal(addDays(after, -1).getHours(), hour)
      assert.equal(
        dayKey(addDays(new Date(2011, 11, 29, hour), 1)),
        '2011-12-31',
      )
      assert.equal(
        dayKey(addDays(new Date(2012, 0, 5, hour), -1)),
        '2012-01-04',
      )
    }
  } finally {
    process.env.TZ = before
  }
})

test('a week or month opens on the day gone to, then today, then its first', () => {
  const week = ['2026-12-28', '2027-01-03'] as const
  assert.equal(dayWithin(...week, '2026-12-30', '2027-01-01'), '2026-12-30')
  assert.equal(dayWithin(...week, undefined, '2027-01-01'), '2027-01-01')
  // A day gone to in another week doesn't count here.
  assert.equal(dayWithin(...week, '2027-03-18', '2027-01-01'), '2027-01-01')
  assert.equal(dayWithin(...week, '2027-03-18', '2027-01-04'), '2026-12-28')
  assert.equal(dayWithin(...week, '2026-12-27'), '2026-12-28')
  // Both ends belong to it.
  assert.equal(dayWithin(...week, '2026-12-28', '2027-01-01'), '2026-12-28')
  assert.equal(dayWithin(...week, '2027-01-03', '2027-01-01'), '2027-01-03')
})

test('weeks are counted from the one with the first Thursday of the year', () => {
  const number = (...[y, m, d]: [number, number, number]) =>
    weekNumber(new Date(y, m - 1, d, 15, 30))
  try {
    for (const first of [0, 6] as const) {
      setFirstWeekday(first)
      // New Year's Day on a Friday is still in the last week of 2026.
      assert.equal(number(2027, 1, 1), 53)
      assert.equal(number(2027, 1, 2), 53)
      assert.equal(number(2027, 1, 4), 1)
      assert.equal(number(2027, 1, 9), 1)
      // On a Wednesday it is in week 1, and so are the days before it.
      assert.equal(number(2024, 12, 30), 1)
      assert.equal(number(2025, 1, 1), 1)
      assert.equal(number(2026, 12, 26), 52)
      assert.equal(number(2026, 12, 28), 53)
      assert.equal(number(2026, 7, 1), 27)
    }
    // A Sunday goes with the days it is shown with.
    setFirstWeekday(0)
    assert.equal(number(2027, 1, 3), 53)
    setFirstWeekday(6)
    assert.equal(number(2027, 1, 3), 1)
  } finally {
    setFirstWeekday(0)
  }
})
