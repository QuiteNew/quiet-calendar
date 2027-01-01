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
  assert.equal(formatDuration(25), '25 minutes')
  assert.equal(formatDuration(120), '2 hours')
  assert.equal(formatDuration(1), '1 minute')
  assert.equal(formatDuration(61), '1 hour 1 minute')
  assert.equal(formatDuration(90), '1 hour 30 minutes')
  assert.equal(formatDuration(-5), '0 minutes')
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
  assert.equal(entryMeta(item(block)), '2 hours 30 minutes')
  assert.equal(
    entryMeta(item({ ...block, alertMinutesBefore: 5, description: 'Laptop' })),
    '2 hours 30 minutes, alert 5 minutes before · Laptop',
  )
  const meta = (alertMinutesBefore: number, alertEarlier?: number) =>
    entryMeta(item({ ...block, alertMinutesBefore, alertEarlier }))
  assert.equal(
    meta(60, 1440),
    '2 hours 30 minutes, alert 1 day before and 1 hour before',
  )
  assert.equal(
    meta(0, 2880),
    '2 hours 30 minutes, alert 2 days before and as it starts',
  )
  assert.equal(meta(1500), '2 hours 30 minutes, alert 25 hours before')
  assert.equal(
    entryMeta(item({ ...block, effort: 'lot' })),
    '2 hours 30 minutes · takes a lot',
  )
  // Said by a newer version of the app, in a way not known here.
  assert.equal(entryMeta(item({ ...block, effort: '?' })), '2 hours 30 minutes')
  const call = { id: 'c', title: 'Call', at: block.start }
  assert.equal(
    entryMeta({
      kind: 'reminder',
      entry: { ...call, effort: 'little' },
      at: new Date(call.at),
    }),
    'Takes a little',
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

test('a long block shows on every day it runs into, however short the rest', () => {
  const blocks = [
    { id: 'trip', title: 'Trip', start: at(10, 9), end: at(14, 18) },
    { id: 'tea', title: 'Tea', start: at(11, 16), end: at(11, 17) },
  ]
  const on = (day: number) =>
    itemsOn(new Date(2026, 11, day), [], blocks).map((x) => x.entry.id)
  assert.deepEqual(on(9), [])
  assert.deepEqual(on(11), ['trip', 'tea'])
  assert.deepEqual(on(14), ['trip'])
  assert.deepEqual(on(15), [])
})

test('entries at the same time keep their order, and a changed list counts', () => {
  const day = new Date(2026, 11, 16)
  const reminders = ['c', 'a', 'b'].map((id) => ({
    id,
    title: id,
    at: at(16, 9),
  }))
  assert.deepEqual(
    itemsOn(day, reminders, []).map((x) => x.entry.id),
    ['c', 'a', 'b'],
  )
  // A list with one more entry is a new list, as edits make one.
  const more = [...reminders, { id: 'd', title: 'd', at: at(16, 8) }]
  assert.deepEqual(
    itemsOn(day, more, []).map((x) => x.entry.id),
    ['d', 'c', 'a', 'b'],
  )
})

test('a month of days is quick to fill with years of entries', () => {
  const day = (offset: number, hour: number) =>
    new Date(2026, 11, 21 - offset, hour).toISOString()
  // Twenty years of one-off reminders and blocks, and a few repeating ones.
  const reminders = Array.from({ length: 3000 }, (_, i) => ({
    id: `r${i}`,
    title: `R${i}`,
    at: day((i * 7) % 7300, 9),
    ...(i % 100 === 0 ? { days: [0, 3] as (0 | 3)[] } : {}),
  }))
  const blocks = Array.from({ length: 6000 }, (_, i) => ({
    id: `b${i}`,
    title: `B${i}`,
    start: day((i * 13) % 7300, 10),
    end: day((i * 13) % 7300, 11),
  }))
  const begun = performance.now()
  let items = 0
  for (let d = 0; d < 42; d++) {
    items += itemsOn(new Date(2026, 10, d), reminders, blocks).length
  }
  // Checking every entry for each day took 200 ms here, most of a second
  // with the month view's own work.
  assert.ok(performance.now() - begun < 100)
  assert.ok(items > 42)
})

test('a repeating reminder says how often', () => {
  const meta = (more: object) => {
    const entry = { id: 'r', title: 'R', at: at(16, 9), ...more }
    return entryMeta({ kind: 'reminder', entry, at: new Date(entry.at) })
  }
  assert.equal(meta({ days: [0, 2] }), 'Repeats weekly')
  assert.equal(meta({ days: [0, 1, 2, 3, 4, 5, 6] }), 'Repeats every day')
  assert.equal(meta({ every: 'day', interval: 3 }), 'Repeats every 3 days')
  assert.equal(meta({ every: 'month' }), 'Repeats every month on the 16th')
  assert.match(
    meta({ days: [2], interval: 2 }),
    /^Repeats every other week on /,
  )
})
