import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  dayOfWeek,
  dayKey,
  inWeekOrder,
  setFirstWeekday,
  startOfWeek,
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
