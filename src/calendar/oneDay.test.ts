import assert from 'node:assert/strict'
import { test } from 'node:test'
import { itemsOn } from './day.ts'
import { onceAt, onceOn, saysTheSame } from './oneDay.ts'
import { standIns } from './recurrence.ts'
import { isBlock, isReminder } from './shape.ts'
import type { Reminder, TimeBlock } from './types.ts'

/** Tuesdays and Thursdays in December 2026, the 1st being a Tuesday. */
const gym: TimeBlock = {
  id: 'gym',
  title: 'Gym',
  description: 'Bring water',
  start: new Date(2026, 11, 1, 19).toISOString(),
  end: new Date(2026, 11, 1, 20, 30).toISOString(),
  days: [1, 3],
  interval: 2,
  until: '2026-12-31',
  skipped: ['2026-12-03'],
  streak: true,
  rewards: [{ id: 'r', at: 5, text: 'Shoes', since: '2026-12-01' }],
  alertMinutesBefore: 15,
  effort: 'lot',
  colour: 'blue',
  zone: 'Europe/Berlin',
  updatedAt: 5,
}
const rent: Reminder = {
  id: 'rent',
  title: 'Rent',
  at: new Date(2026, 0, 31, 9).toISOString(),
  every: 'month',
  followUp: { everyMinutes: 5, times: 2 },
  countdown: true,
}

test('one day of a time block is the same block, once', () => {
  const day = new Date(2026, 11, 17)
  const once = onceOn({ kind: 'block', entry: gym }, day)
  assert.deepEqual(once, {
    kind: 'block',
    entry: {
      title: 'Gym',
      description: 'Bring water',
      start: new Date(2026, 11, 17, 19).toISOString(),
      end: new Date(2026, 11, 17, 20, 30).toISOString(),
      alertMinutesBefore: 15,
      effort: 'lot',
      colour: 'blue',
    },
  })
  assert.ok(isBlock({ ...once!.entry, id: 'new', standsFor: 'gym' }))
  assert.ok(!isBlock({ ...once!.entry, id: 'new', standsFor: 5 }))
})

test('one day of a reminder is the same reminder, once', () => {
  // On the last day of a month without a 31st.
  const day = new Date(2026, 1, 28, 15)
  const once = onceOn({ kind: 'reminder', entry: rent }, day)
  assert.deepEqual(once, {
    kind: 'reminder',
    entry: {
      title: 'Rent',
      at: new Date(2026, 1, 28, 9).toISOString(),
      followUp: { everyMinutes: 5, times: 2 },
      countdown: true,
    },
  })
  assert.ok(isReminder({ ...once!.entry, id: 'new' }))
})

test('a day it is not on has nothing to change', () => {
  const on = (date: number) =>
    onceOn({ kind: 'block', entry: gym }, new Date(2026, 11, date))
  assert.equal(on(2), null)
  assert.equal(on(3), null)
  assert.equal(on(8), null)
  assert.ok(on(15))
  const day = new Date(2026, 1, 27)
  assert.equal(onceOn({ kind: 'reminder', entry: rent }, day), null)
})

test('a night is changed on the day it starts, not the one it ends', () => {
  const sleep: TimeBlock = {
    id: 'sleep',
    title: 'Sleep',
    start: new Date(2026, 11, 1, 23).toISOString(),
    end: new Date(2026, 11, 2, 7).toISOString(),
    days: [0, 1, 2, 3, 4, 5, 6],
  }
  const day = new Date(2026, 11, 10)
  const once = onceOn({ kind: 'block', entry: sleep }, day)
  assert.deepEqual(once?.entry, {
    title: 'Sleep',
    start: new Date(2026, 11, 10, 23).toISOString(),
    end: new Date(2026, 11, 11, 7).toISOString(),
  })
})

test('the day has the changed one and the other days keep theirs', () => {
  const day = new Date(2026, 11, 17)
  const changed = { ...gym, skipped: [...gym.skipped!, '2026-12-17'] }
  const later = onceAt(
    { kind: 'block', entry: gym },
    new Date(2026, 11, 17, 21),
    new Date(2026, 11, 17, 22),
  )
  const moved = { ...later.entry, id: 'new', standsFor: 'gym' } as TimeBlock
  const on = (date: Date) =>
    itemsOn(date, [], [changed, moved]).map((x) => x.at.getHours())
  assert.deepEqual(on(day), [21])
  assert.deepEqual(on(new Date(2026, 11, 15)), [19])
  assert.deepEqual(standIns(gym, [changed, moved]), [moved])
  assert.deepEqual(standIns(moved, [changed, moved]), [])
})

test('saved the way it was is no change', () => {
  assert.ok(saysTheSame({ a: 1, b: undefined, c: [1] }, { c: [1], a: 1 }))
  assert.ok(!saysTheSame({ a: 1 }, { a: 2 }))
  assert.ok(!saysTheSame({ a: 1 }, { a: 1, b: '' }))
})
