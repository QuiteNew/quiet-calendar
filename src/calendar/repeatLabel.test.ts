import assert from 'node:assert/strict'
import { test } from 'node:test'
import { everyLabel, repeatLabel } from './repeatLabel.ts'
import type { Reminder } from './types.ts'

const first = new Date(2027, 0, 22, 9)
const on = first.toLocaleDateString(undefined, {
  day: 'numeric',
  month: 'short',
})

test('how an entry repeats, in words', () => {
  assert.equal(everyLabel({ every: 'month' }, first), 'every month on the 22nd')
  assert.equal(
    everyLabel({ every: 'month', interval: 2 }, first),
    'every other month on the 22nd',
  )
  assert.equal(
    everyLabel({ every: 'year', interval: 5 }, first),
    `every 5 years on ${on}`,
  )
  assert.equal(everyLabel({ every: 'day' }, first), 'every day')
  assert.equal(
    everyLabel({ every: 'day', interval: 2 }, first),
    'every other day',
  )
  assert.equal(everyLabel({ days: [0, 1, 2, 3, 4, 5, 6] }, first), 'every day')
  const friday = first.toLocaleDateString(undefined, { weekday: 'long' })
  assert.equal(
    everyLabel({ every: 'month', by: 'weekday' }, first),
    `every month on the fourth ${friday}`,
  )
  const january = first.toLocaleDateString(undefined, { month: 'long' })
  assert.equal(
    everyLabel({ every: 'year', by: 'last' }, first),
    `every year on the last ${friday} of ${january}`,
  )
  const day = first.toLocaleDateString(undefined, { weekday: 'short' })
  assert.equal(everyLabel({ days: [4] }, first), `every ${day}`)
  assert.equal(
    everyLabel({ days: [4], interval: 3 }, first),
    `every 3 weeks on ${day}`,
  )
  const entry = (more: Partial<Reminder>) =>
    repeatLabel({ id: 'r', title: 'R', at: first.toISOString(), ...more })
  assert.equal(entry({ days: [0, 1, 2, 3, 4] }), 'Weekdays')
  assert.equal(entry({ days: [4], interval: 2 }), `Every other week on ${day}`)
})
