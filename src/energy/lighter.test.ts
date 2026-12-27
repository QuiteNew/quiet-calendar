import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayKey } from '../calendar/dates.ts'
import { itemsOn } from '../calendar/day.ts'
import type { Effort, Reminder, TimeBlock } from '../calendar/types.ts'
import { laterDays, tooMuch } from './lighter.ts'

// Sunday, 27 December 2026.
const at = (day: number, h: number, m = 0) =>
  new Date(2026, 11, day, h, m).toISOString()
const NOW = new Date(2026, 11, 27, 10)

const reminder = (id: string, day: number, h: number, effort?: Effort) =>
  ({ id, title: id, at: at(day, h), effort }) satisfies Reminder
const block = (
  id: string,
  day: number,
  from: number,
  to: number,
  effort?: Effort,
) =>
  ({
    id,
    title: id,
    start: at(day, from),
    end: at(day, to),
    effort,
  }) satisfies TimeBlock

test('what is too much depends on the energy there is', () => {
  const reminders: Reminder[] = [
    reminder('over', 27, 9, 'lot'),
    reminder('call', 27, 11, 'little'),
    reminder('post', 27, 12, 'some'),
    reminder('taxes', 27, 13, 'lot'),
    reminder('dentist', 27, 14),
    { ...reminder('pills', 27, 15, 'lot'), days: [6] },
  ]
  const blocks = [block('going on', 27, 9, 12, 'lot')]
  const today = itemsOn(NOW, reminders, blocks)
  const ids = (power: 'low' | 'half' | 'full') =>
    tooMuch(today, power, NOW).map((x) => x.entry.id)
  assert.deepEqual(ids('full'), [])
  assert.deepEqual(ids('half'), ['taxes'])
  // Little energy asks about the one that doesn't say as well.
  assert.deepEqual(ids('low'), ['post', 'taxes', 'dentist'])
})

test('things move to the days with the least on them, at the same time', () => {
  const reminders = [
    reminder('a', 27, 11, 'lot'),
    reminder('b', 27, 12, 'some'),
    reminder('c', 27, 13, 'lot'),
    // Monday is full, Tuesday has a little on it.
    reminder('m1', 28, 9, 'lot'),
    reminder('m2', 28, 10, 'lot'),
    reminder('t1', 29, 9, 'little'),
  ]
  const today = itemsOn(NOW, reminders, [])
  const moves = laterDays(today, NOW, reminders, [])
  assert.deepEqual(
    moves.map((x) => [x.item.entry.id, dayKey(x.at), x.at.getHours()]),
    [
      ['a', '2026-12-30', 11],
      ['b', '2026-12-31', 12],
      ['c', '2027-01-01', 13],
    ],
  )
})

test('more than there are days for are spread evenly', () => {
  const reminders = Array.from({ length: 13 }, (_, i) =>
    reminder(`r${i}`, 27, 11 + (i % 12), 'some'),
  )
  const moves = laterDays(itemsOn(NOW, reminders, []), NOW, reminders, [])
  const perDay = new Map<string, number>()
  for (const { at } of moves) {
    perDay.set(dayKey(at), (perDay.get(dayKey(at)) ?? 0) + 1)
  }
  assert.deepEqual([...perDay.values()].sort(), [2, 2, 2, 2, 2, 3])
})

test('a block goes where its time is free', () => {
  const heavy = block('deep work', 27, 14, 16, 'lot')
  const blocks = [
    heavy,
    // Only Thursday has the afternoon free, though it has the most on it.
    ...[28, 29, 30].map((d) => block(`gym ${d}`, d, 15, 17, 'little')),
    block('early', 31, 8, 14, 'lot'),
    block('late', 31, 16, 22, 'lot'),
    ...[32, 33].map((d) => block(`trip ${d}`, d, 0, 23, 'little')),
  ]
  const today = itemsOn(NOW, [], [heavy])
  const [move] = laterDays(today, NOW, [], blocks)
  assert.equal(dayKey(move.at), '2026-12-31')
  assert.equal(+move.end! - +move.at, 2 * 60 * 60 * 1000)
  // Two at the same time don't end up on top of each other.
  const twin = { ...heavy, id: 'twin' }
  const full = [29, 30, 31, 32, 33].flatMap((d) =>
    [1, 2, 3].map((n) => reminder(`${d} ${n}`, d, 9, 'lot')),
  )
  const both = laterDays(itemsOn(NOW, [], [heavy, twin]), NOW, full, [])
  assert.notEqual(dayKey(both[0].at), dayKey(both[1].at))
  // With no day free at that time, it still gets one.
  const everyDay = { ...block('work', 27, 8, 18), days: [0, 1, 2, 3, 4, 5, 6] }
  const busy = laterDays(today, NOW, [], [everyDay as TimeBlock])
  assert.equal(dayKey(busy[0].at), '2026-12-28')
})
