import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entryMeta, formatDuration, isAhead, itemsOn } from './day.ts'

const at = (day: number, h: number, m = 0) =>
  new Date(2026, 11, day, h, m).toISOString()

test('a day lists its reminders and blocks in time order', () => {
  const items = itemsOn(
    new Date(2026, 11, 16),
    [
      { id: 'late', title: 'Water plants', at: at(16, 18, 30) },
      // Mondays and Wednesdays at 8, starting a week earlier.
      { id: 'pilates', title: 'Pilates', at: at(7, 8), days: [0, 2] },
      { id: 'other day', title: 'Dentist', at: at(22, 16) },
    ],
    [
      { id: 'work', title: 'Deep work', start: at(16, 9), end: at(16, 11) },
      // Runs over midnight into the 16th.
      { id: 'night', title: 'Night shift', start: at(15, 22), end: at(16, 6) },
      {
        id: 'ends at midnight',
        title: 'Late',
        start: at(15, 20),
        end: at(16, 0),
      },
    ],
  )
  assert.deepEqual(
    items.map((x) => x.entry.id),
    ['night', 'pilates', 'work', 'late'],
  )
  assert.equal(items[1].at.getHours(), 8)
})

test('blocks stay ahead until they end, reminders until they go off', () => {
  const now = new Date(2026, 11, 16, 10)
  const [block, reminder] = itemsOn(
    new Date(2026, 11, 16),
    [{ id: 'r', title: 'Stretch', at: at(16, 9, 30) }],
    [{ id: 'b', title: 'Deep work', start: at(16, 9), end: at(16, 11) }],
  )
  assert.equal(isAhead(block, now), true)
  assert.equal(isAhead(reminder, now), false)
})

test('durations read as minutes and hours', () => {
  assert.equal(formatDuration(25), '25 min')
  assert.equal(formatDuration(120), '2 h')
  assert.equal(formatDuration(90), '1 h 30 min')
  assert.equal(formatDuration(-5), '0 min')
})

test("a block's line shows its length, alert and note", () => {
  const block = {
    id: 'b',
    title: 'Deep work',
    start: at(16, 9),
    end: at(16, 11, 30),
  }
  const item = (entry: typeof block & Record<string, unknown>) => ({
    kind: 'block' as const,
    entry,
    at: new Date(entry.start),
    end: new Date(entry.end),
  })
  assert.equal(entryMeta(item(block)), '2 h 30 min')
  assert.equal(
    entryMeta(item({ ...block, alertMinutesBefore: 5, description: 'Laptop' })),
    '2 h 30 min, alert 5 min before · Laptop',
  )
})

test('a repeating reminder is left out on a day it skips', () => {
  const pilates = {
    id: 'pilates',
    title: 'Pilates',
    at: at(7, 8),
    days: [0, 2] as (0 | 2)[],
    skipped: ['2026-12-16'],
  }
  assert.equal(itemsOn(new Date(2026, 11, 16), [pilates], []).length, 0)
  assert.equal(itemsOn(new Date(2026, 11, 21), [pilates], []).length, 1)
})

test('a repeating block shows on its days, also past midnight', () => {
  // Mondays and Wednesdays 22:00 to 1:00, from Monday 7 December.
  const late = {
    id: 'late',
    title: 'Night shift',
    start: at(7, 22),
    end: at(8, 1),
    days: [0, 2] as (0 | 2)[],
  }
  const times = (day: number) =>
    itemsOn(new Date(2026, 11, day), [], [late]).map((x) => [
      x.at.getDate(),
      x.at.getHours(),
      x.kind === 'block' && x.end.getHours(),
    ])
  // Wednesday the 16th: that evening's shift.
  assert.deepEqual(times(16), [[16, 22, 1]])
  // Thursday the 17th: the end of Wednesday's.
  assert.deepEqual(times(17), [[16, 22, 1]])
  assert.deepEqual(times(18), [])
  // Not before the first one.
  assert.deepEqual(times(2), [])
})

test('a repeating block is left out on a day it skips', () => {
  const gym = {
    id: 'gym',
    title: 'Gym',
    start: at(7, 7),
    end: at(7, 8),
    days: [0, 2] as (0 | 2)[],
    skipped: ['2026-12-16'],
  }
  assert.equal(itemsOn(new Date(2026, 11, 16), [], [gym]).length, 0)
  assert.equal(itemsOn(new Date(2026, 11, 14), [], [gym]).length, 1)
})

/** The days of 2026 that aren't 24 hours long where the tests run. */
const clockChanges = () =>
  Array.from({ length: 365 }, (_, i) => new Date(2026, 0, 1 + i)).filter(
    (d) =>
      new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() -
        d.getTime() !==
      86_400_000,
  )

test('a day when the clocks change holds its own blocks, late ones too', (t) => {
  const days = clockChanges()
  if (days.length === 0) return t.skip('no clock changes in this time zone')
  const at = (d: Date, days: number, h: number, m: number) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h, m)
  for (const day of days) {
    const block = (id: string, start: Date) => ({
      id,
      title: id,
      start: start.toISOString(),
      end: new Date(start.getTime() + 15 * 60_000).toISOString(),
    })
    const late = block('late', at(day, 0, 23, 30))
    const next = block('next', at(day, 1, 0, 30))
    const daily = {
      ...block('daily', at(day, -3, 23, 30)),
      days: [0, 1, 2, 3, 4, 5, 6] as const,
    }
    const on = itemsOn(
      day,
      [],
      [late, next, { ...daily, days: [...daily.days] }],
    )
    assert.deepEqual(
      on.map((x) => [x.entry.id, x.at.getHours()]),
      [
        ['late', 23],
        ['daily', 23],
      ],
      day.toDateString(),
    )
  }
})
