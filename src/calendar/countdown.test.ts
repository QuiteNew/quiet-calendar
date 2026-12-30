import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canCountDown, countdowns, daysLeft } from './countdown.ts'
import { addDays, dayKey } from './dates.ts'
import { occurrenceOn } from './recurrence.ts'
import type { Reminder, TimeBlock } from './types.ts'

const now = new Date(2026, 11, 30, 15)
const reminder = (at: Date, more: Partial<Reminder> = {}): Reminder => ({
  id: 'r',
  title: 'r',
  at: at.toISOString(),
  countdown: true,
  ...more,
})
const block = (start: Date, end: Date, more = {}): TimeBlock => ({
  id: 'b',
  title: 'b',
  start: start.toISOString(),
  end: end.toISOString(),
  countdown: true,
  ...more,
})
const left = (entry: Reminder, on = now) =>
  countdowns([entry], [], on).map((x) => x.days)[0]

test('days are counted from one date to the other, whatever the time', () => {
  assert.equal(left(reminder(new Date(2027, 0, 14, 0, 5))), 15)
  assert.equal(left(reminder(new Date(2026, 11, 31, 0, 0))), 1)
  assert.equal(
    left(reminder(new Date(2027, 5, 30, 8)), new Date(2027, 0, 1, 23)),
    180,
  )
  // On its own day there is nothing left to count, nor after it.
  const evening = reminder(new Date(2026, 11, 30, 21))
  assert.equal(left(evening), undefined)
  assert.equal(left(evening, new Date(2026, 11, 31)), undefined)
  assert.deepEqual([1, 2, 400].map(daysLeft), ['1 day', '2 days', '400 days'])
})

test('one that comes back is counted down to its next time', () => {
  const birthday = reminder(new Date(1998, 0, 3, 9), { every: 'year' })
  const [{ item, days }] = countdowns([birthday], [], now)
  assert.equal(days, 4)
  assert.deepEqual(item.at, new Date(2027, 0, 3, 9))
  assert.equal(left(birthday, new Date(2027, 0, 3, 22)), undefined)
  assert.equal(left(birthday, new Date(2027, 0, 4)), 364)
  // Not before it first happens.
  const later = reminder(new Date(2029, 0, 3, 9), { every: 'year' })
  assert.deepEqual(countdowns([later], [], now)[0].item.at.getFullYear(), 2029)
  // In a shorter month it is on the last day.
  const rent = reminder(new Date(2026, 0, 31, 9), { every: 'month' })
  assert.equal(left(rent, new Date(2027, 1, 1)), 27)
})

test('skipped times and long gaps are looked past', () => {
  const first = new Date(2020, 11, 31, 9)
  const skipped = ['2026-12-31', '2027-12-31', '2028-12-31']
  const at = (more: Partial<Reminder>) =>
    countdowns([reminder(first, { every: 'year', ...more })], [], now).map(
      (x) => dayKey(x.item.at),
    )[0]
  assert.equal(at({ skipped }), '2029-12-31')
  assert.equal(at({ interval: 99 }), '2119-12-31')
  assert.equal(at({ interval: 5 }), '2030-12-31')
  assert.equal(at({ until: '2026-12-30' }), undefined)
  assert.equal(at({ until: '2026-12-31' }), '2026-12-31')
})

test('they come nearest first, reminders and time blocks together', () => {
  const trip = block(new Date(2027, 0, 9), new Date(2027, 0, 16))
  const exam = block(new Date(2027, 0, 5, 9), new Date(2027, 0, 5, 11), {
    id: 'exam',
  })
  const bill = reminder(new Date(2027, 0, 7, 9))
  const plain = reminder(new Date(2027, 0, 1), { countdown: undefined })
  const all = countdowns([bill, plain], [trip, exam], now)
  assert.deepEqual(
    all.map((x) => [x.item.entry.id, x.days]),
    [
      ['exam', 6],
      ['r', 8],
      ['b', 10],
    ],
  )
  const [first] = all
  assert.ok(first.item.kind === 'block')
  assert.deepEqual(first.item.end, new Date(2027, 0, 5, 11))
  // Once it has begun there is nothing left to count.
  assert.deepEqual(countdowns([], [trip], new Date(2027, 0, 10)), [])
})

test('something back within days is not counted down', () => {
  assert.ok(canCountDown({}))
  assert.ok(canCountDown({ days: [] }))
  assert.ok(canCountDown({ every: 'month' }))
  assert.ok(canCountDown({ every: 'year', interval: 2 }))
  assert.ok(!canCountDown({ days: [0] }))
  assert.ok(!canCountDown({ every: 'day', interval: 3 }))
  const gym = reminder(new Date(2026, 11, 1), { days: [0] })
  const [start, end] = [new Date(2026, 11, 1, 9), new Date(2026, 11, 1, 10)]
  const course = block(start, end, { days: [0] })
  assert.deepEqual(countdowns([gym], [course], now), [])
})

test('the next time is the first day the calendar shows it on', () => {
  let seed = 7
  const pick = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed % n
  }
  for (let i = 0; i < 400; i++) {
    const first = new Date(2024 + pick(4), pick(12), 1 + pick(31), pick(24), 30)
    const entry = reminder(first, {
      every: pick(2) ? 'month' : 'year',
      by: ([undefined, 'weekday', 'last'] as const)[pick(3)],
      interval: 1 + pick(3),
      ...(pick(3) ? {} : { until: dayKey(addDays(now, pick(700))) }),
    })
    const all = () => countdowns([entry], [], now)[0]
    // Every now and then the next one is skipped.
    if (all() && !pick(3)) entry.skipped = [dayKey(all().item.at)]
    let day = addDays(now, 1)
    let shown: Date | null = null
    for (let k = 0; k < 6 * 366 && !shown; k++, day = addDays(day, 1)) {
      shown = occurrenceOn(entry, day)
    }
    const found = all()
    // One on today itself is not counted, nor the time after it.
    if (occurrenceOn(entry, now)) {
      assert.equal(found, undefined)
      continue
    }
    // A gap of up to three years, twice when one is skipped.
    if (!shown)
      assert.ok(!found || +found.item.at > +day, JSON.stringify(entry))
    else assert.deepEqual(found?.item.at, shown, JSON.stringify(entry))
  }
})
