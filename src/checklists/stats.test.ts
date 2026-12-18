import assert from 'node:assert/strict'
import { test } from 'node:test'
import { listStats } from './stats.ts'

const list = {
  id: 'every-day',
  title: 'Every day',
  kind: 'forever' as const,
  items: [{ id: 'read', title: 'Read', since: '2026-12-10' }],
}
/** Ticks for `read` on the given days of December. */
const ticked = (...days: number[]) =>
  days.map((d) => ({
    id: `every-day@2026-12-${d}`,
    checklist: 'every-day',
    day: `2026-12-${d}`,
    done: ['read'],
  }))

test('streaks count days in a row, and an open today does not break them', () => {
  // Done 10-12, missed 13, done 14-17, today (18) not done yet.
  const [read] = listStats(
    list,
    ticked(10, 11, 12, 14, 15, 16, 17),
    [],
    '2026-12-18',
    7,
  )
  assert.equal(read.streak, 4)
  assert.equal(read.best, 4)
  // The last 7 days, the 12th to the 18th.
  assert.deepEqual(
    read.days.map((x) => x.result),
    ['done', 'missed', 'done', 'done', 'done', 'done', 'open'],
  )
  assert.equal(read.done, 5)
  assert.equal(read.counted, 6)
})

test('a missed day ends the streak, and days before an item count for nothing', () => {
  const [read] = listStats(
    list,
    ticked(10, 11, 12, 13, 14),
    [],
    '2026-12-16',
    10,
  )
  assert.equal(read.streak, 0)
  assert.equal(read.best, 5)
  // The 7th to the 9th were before it was on the list.
  assert.deepEqual(
    read.days.slice(0, 3).map((x) => x.result),
    [null, null, null],
  )
})
