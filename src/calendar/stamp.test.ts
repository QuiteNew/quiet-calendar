import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setDone } from '../checklists/checklist.ts'
import { stampAfter } from './stamp.ts'

test('a change is stamped now, or just after a version stamped later', () => {
  assert.equal(stampAfter([], 1000), 1000)
  assert.equal(stampAfter([undefined, 400], 1000), 1000)
  // A clock a year ahead stamped the version here.
  const ahead = 1000 + 365 * 864e5
  assert.equal(stampAfter([ahead, 400], 1000), ahead + 1)
  // Two changes in the same millisecond still follow each other.
  assert.equal(stampAfter([1000], 1000), 1001)
  // Times a date can't hold, or that aren't numbers, are passed over.
  assert.equal(stampAfter([NaN, Infinity], 1000), 1000)
  assert.equal(stampAfter([8.64e15], 1000), 8.64e15)
})

test("a day's ticks go after a version stamped by a clock ahead", () => {
  const ahead = Date.now() + 365 * 864e5
  const checks = [
    {
      id: 'every-day@2026-12-22',
      checklist: 'every-day',
      day: '2026-12-22',
      done: ['read'],
      updatedAt: ahead,
    },
  ]
  const [record] = setDone(checks, 'every-day', '2026-12-22', [])
  assert.deepEqual(record.done, [])
  assert.equal(record.updatedAt, ahead + 1)
})
