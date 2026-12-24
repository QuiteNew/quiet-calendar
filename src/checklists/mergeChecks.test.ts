import assert from 'node:assert/strict'
import { test } from 'node:test'
import { savedData } from '../calendar/shape.ts'
import type { DayChecks } from '../calendar/types.ts'
import { applyIncoming, type Change } from '../sync/merge.ts'
import { HABITS, setAmount, setRestDay, toggleCheck } from './checklist.ts'
import { mergeChecks, sameTicks, withoutOldTimes } from './mergeChecks.ts'

const DAY = '2026-12-24'
const water = {
  id: 'water',
  title: 'Water',
  since: '2026-12-01',
  track: { as: 'glass' as const, goal: 8 },
}
const drink = (checks: DayChecks[], glasses: number, at: number) =>
  setAmount(checks, water, DAY, glasses, at)
const tick = (checks: DayChecks[], item: string, at: number) =>
  toggleCheck(checks, HABITS, DAY, item, at)
/** The day as an app from before the times would have saved it. */
const plain = ([record]: DayChecks[]): DayChecks => {
  const old = { ...record }
  delete old.times
  return old
}

test('ticks made on two devices the same day are all kept', () => {
  const [phone] = drink([], 3, 100)
  const [computer] = tick([], 'vitamins', 200)
  const both = mergeChecks(phone, computer)
  assert.deepEqual(both.done, ['vitamins'])
  assert.deepEqual(both.amounts, { water: 3 })
  assert.equal(both.updatedAt, 200)
  // Whichever way round, and again with either of them, it's the same.
  assert.ok(sameTicks(both, mergeChecks(computer, phone)))
  assert.ok(sameTicks(both, mergeChecks(both, phone)))
  assert.ok(!sameTicks(both, computer) && !sameTicks(both, phone))
})

test('for one item the later change wins, also when it was unticked', () => {
  const start = tick(drink([], 3, 100), 'vitamins', 110)
  const [phone] = drink(start, 5, 300)
  const [computer] = tick(drink(start, 4, 200), 'vitamins', 400)
  const both = mergeChecks(phone, computer)
  assert.deepEqual(both.amounts, { water: 5 })
  assert.deepEqual(both.done, [])
  // A day off is a change like any other.
  const [off] = setRestDay(start, HABITS, DAY, true, 250)
  assert.equal(mergeChecks(off, computer).rest, true)
  const [on] = setRestDay([off], HABITS, DAY, false, 500)
  assert.equal(mergeChecks(off, on).rest, undefined)
})

test('a day changed by an older app counts as changed as a whole', () => {
  const start = tick([], 'read', 100)
  // Unticked in the older app, which knows nothing of the times it keeps.
  const [mine] = start
  const theirs = { ...mine, done: [], updatedAt: 200 }
  assert.deepEqual(mergeChecks(mine, theirs).done, [])
  // Two of its versions behave as they always did: the newer one stays.
  const a = plain(tick([], 'read', 100))
  const b = plain(tick([], 'walk', 200))
  assert.deepEqual(mergeChecks(a, b).done, ['walk'])
  // What it unticked stays so after being put together with a third.
  const none = { ...a, done: [], updatedAt: 200 }
  const three = mergeChecks(mergeChecks(none, tick([], 'tea', 250)[0]), a)
  assert.deepEqual(three.done, ['tea'])
  // What was ticked here after that is kept with it.
  const [later] = tick([a], 'tea', 300)
  assert.deepEqual(mergeChecks(later, b).done.sort(), ['tea', 'walk'])
})

test('times that make no sense do no harm', () => {
  const [good] = tick([], 'read', 100)
  for (const times of [
    null,
    'soon',
    {},
    { of: 200, base: 'x', items: {} },
    { of: 200, base: 0, items: null },
    { of: 200, base: 0, items: { walk: 'x', constructor: null } },
  ]) {
    const bad = {
      ...good,
      done: ['walk', 'constructor', '__proto__'],
      updatedAt: 200,
      times,
    } as unknown as DayChecks
    for (const both of [mergeChecks(good, bad), mergeChecks(bad, good)]) {
      assert.ok(both.done.includes('walk'), JSON.stringify(times))
      assert.equal(both.updatedAt, 200)
    }
  }
})

test('a sync puts the day together and sends it on, once', () => {
  const calendar = (checks: DayChecks[]) => ({
    reminders: [],
    blocks: [],
    checklists: [],
    checks,
    unsynced: [] as string[],
    deleted: [],
  })
  const change = (data: DayChecks): Change => ({
    id: data.id,
    kind: 'checks',
    data,
    updatedAt: data.updatedAt!,
    deleted: false,
  })
  const phone = calendar(drink([], 3, 100))
  const computer = calendar(tick([], 'vitamins', 200))
  // The phone's version was replaced on the server by the computer's.
  const joined = applyIncoming(phone, [], [change(computer.checks[0])], 210)
  assert.deepEqual(joined.checks[0].amounts, { water: 3 })
  assert.deepEqual(joined.checks[0].done, ['vitamins'])
  assert.deepEqual(joined.unsynced, [`${HABITS}@${DAY}`])
  assert.equal(joined.checks[0].updatedAt, 210)
  // The computer takes it as it is, with nothing to send back.
  const there = applyIncoming(computer, [], [change(joined.checks[0])], 220)
  assert.ok(sameTicks(there.checks[0], joined.checks[0]))
  assert.equal(there.checks[0].updatedAt, 210)
  assert.deepEqual(there.unsynced, [])
  // An older version with nothing new in it changes nothing at all.
  assert.equal(applyIncoming(there, [], [change(phone.checks[0])], 230), there)
})

test('times are left out once a day is long past', () => {
  const now = Date.parse('2026-12-24T12:00:00Z')
  const days = (n: number) => n * 24 * 60 * 60 * 1000
  const old = tick([], 'read', now - days(31))
  const recent = tick([], 'read', now - days(29))
  const [a, b] = withoutOldTimes([...old, ...recent], now)
  assert.equal(a.times, undefined)
  assert.deepEqual(a.done, ['read'])
  assert.equal(b, recent[0])
  // They come through opening the app, whatever they hold.
  const saved = savedData({ checks: [{ ...recent[0], times: 'soon' }] })
  assert.equal(saved.checks.length, 1)
})
