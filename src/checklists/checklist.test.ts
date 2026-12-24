import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { DayChecks } from '../calendar/types.ts'
import {
  HABITS,
  amountOn,
  blockOn,
  blockProgress,
  doneOn,
  emptyEveryDay,
  emptyList,
  firstDayFor,
  isActiveOn,
  isDone,
  isRestDay,
  itemsOn,
  listsOn,
  removeItem,
  setAmount,
  setDone,
  setRestDay,
  toggleCheck,
  toggleGoalItem,
} from './checklist.ts'

const list = {
  ...emptyEveryDay(),
  items: [
    { id: 'read', title: 'Read', since: '2026-12-10' },
    { id: 'walk', title: 'Walk', since: '2026-12-18' },
    { id: 'old', title: 'Old', since: '2026-12-01', until: '2026-12-15' },
  ],
}

test('a day lists the items added by then and not yet taken off', () => {
  const titles = (day: string) => itemsOn(list, day).map((x) => x.id)
  assert.deepEqual(titles('2026-12-14'), ['read', 'old'])
  assert.deepEqual(titles('2026-12-15'), ['read'])
  assert.deepEqual(titles('2026-12-18'), ['read', 'walk'])
})

test('ticking twice unticks, and other days stay as they were', () => {
  let checks = toggleCheck([], 'every-day', '2026-12-18', 'read', 1)
  checks = toggleCheck(checks, 'every-day', '2026-12-17', 'read', 2)
  checks = toggleCheck(checks, 'every-day', '2026-12-18', 'walk', 3)
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-18'), ['read', 'walk'])
  checks = toggleCheck(checks, 'every-day', '2026-12-18', 'read', 4)
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-18'), ['walk'])
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-17'), ['read'])
  assert.equal(checks.length, 2)
})

test('removing keeps an item on earlier days, or drops a new one', () => {
  const after = removeItem(list, 'read', '2026-12-18')
  assert.equal(after.items.find((x) => x.id === 'read')?.until, '2026-12-18')
  const gone = removeItem(list, 'walk', '2026-12-18')
  assert.equal(
    gone.items.find((x) => x.id === 'walk'),
    undefined,
  )
})

test('a period runs from its first to its last day, both included', () => {
  const december = {
    id: 'dec',
    title: 'December',
    kind: 'period' as const,
    from: '2026-12-01',
    to: '2026-12-31',
    items: [],
  }
  assert.equal(isActiveOn(december, '2026-11-30'), false)
  assert.equal(isActiveOn(december, '2026-12-01'), true)
  assert.equal(isActiveOn(december, '2026-12-31'), true)
  assert.equal(isActiveOn(december, '2027-01-01'), false)
  // Items added mid-period count from its first day.
  assert.equal(firstDayFor(december, '2026-12-18'), '2026-12-01')
  assert.equal(firstDayFor(list, '2026-12-18'), '2026-12-18')
})

test('a day lists Every day first, then forever lists, then periods', () => {
  const period = (id: string, to: string) => ({
    id,
    title: id,
    kind: 'period' as const,
    from: '2026-12-01',
    to,
    items: [],
  })
  const lists = [
    period('long', '2027-03-01'),
    period('short', '2026-12-24'),
    period('over', '2026-12-10'),
    { ...emptyEveryDay(), id: 'morning', title: 'Morning' },
  ]
  assert.deepEqual(
    listsOn(lists, '2026-12-18').map((x) => x.id),
    ['every-day', 'morning', 'short', 'long'],
  )
})

test('a goal item is done from the day it was ticked on', () => {
  const goal = {
    id: 'exam',
    title: 'Pass the exam',
    kind: 'goal' as const,
    from: '2026-12-10',
    to: '2026-12-31',
    items: [{ id: 'book', title: 'Book the exam', since: '2026-12-10' }],
  }
  const ticked = toggleGoalItem(goal, 'book', '2026-12-18')
  const item = ticked.items[0]
  assert.equal(isDone(ticked, [], item, '2026-12-17'), false)
  assert.equal(isDone(ticked, [], item, '2026-12-18'), true)
  assert.equal(isDone(ticked, [], item, '2026-12-30'), true)
  const unticked = toggleGoalItem(ticked, 'book', '2026-12-20')
  assert.equal(unticked.items[0].doneOn, undefined)
})

test('a list for a time block shows on the days the block starts', () => {
  // Tuesdays and Thursdays 22:00 to 23:30, from Tuesday 15 December.
  const gym = {
    id: 'gym',
    title: 'Gym',
    start: new Date(2026, 11, 15, 22).toISOString(),
    end: new Date(2026, 11, 15, 23, 30).toISOString(),
    days: [1, 3] as (1 | 3)[],
  }
  const kit = {
    id: 'kit',
    title: 'Gym kit',
    kind: 'block' as const,
    block: 'gym',
    items: [],
  }
  assert.equal(isActiveOn(kit, '2026-12-17', [gym]), true)
  assert.equal(isActiveOn(kit, '2026-12-18', [gym]), false)
  assert.equal(blockOn(kit, '2026-12-22', [gym])?.start.getHours(), 22)
  // With its block deleted, the list still shows so it can be dealt with.
  assert.equal(isActiveOn(kit, '2026-12-18', []), true)
})

test("a time block's lists say how far they have got that day", () => {
  const kit = {
    id: 'kit',
    title: 'Gym kit',
    kind: 'block' as const,
    block: 'gym',
    items: [
      { id: 'shoes', title: 'Shoes', since: '2026-12-01' },
      { id: 'towel', title: 'Towel', since: '2026-12-01' },
    ],
  }
  const checks = toggleCheck([], 'kit', '2026-12-17', 'towel', 1)
  assert.deepEqual(
    blockProgress([kit, list], checks, 'gym', '2026-12-17').map((x) => [
      x.list.id,
      x.done,
      x.total,
    ]),
    [['kit', 1, 2]],
  )
  assert.deepEqual(blockProgress([kit], checks, 'other', '2026-12-17'), [])
})

test('setDone replaces what was ticked on that day only', () => {
  let checks = toggleCheck([], 'every-day', '2026-12-18', 'read', 1)
  checks = toggleCheck(checks, 'every-day', '2026-12-17', 'read', 2)
  checks = setDone(checks, 'every-day', '2026-12-18', ['read', 'walk'], 3)
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-18'), ['read', 'walk'])
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-17'), ['read'])
  checks = setDone(checks, 'every-day', '2026-12-18', [], 4)
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-18'), [])
  assert.equal(checks.length, 2)
})

test('each change is seen by the next lookup', () => {
  let checks = setDone([], list.id, '2026-12-18', ['read'], 1)
  assert.deepEqual(doneOn(checks, list.id, '2026-12-18'), ['read'])
  checks = toggleCheck(checks, list.id, '2026-12-18', 'walk', 2)
  assert.deepEqual(doneOn(checks, list.id, '2026-12-18'), ['read', 'walk'])
  assert.equal(isRestDay(checks, list.id, '2026-12-18'), false)
  checks = setRestDay(checks, list.id, '2026-12-18', true, 3)
  assert.equal(isRestDay(checks, list.id, '2026-12-18'), true)
  checks = setDone(checks, list.id, '2026-12-18', [], 4)
  assert.deepEqual(doneOn(checks, list.id, '2026-12-18'), [])
  assert.deepEqual(doneOn(checks, list.id, '2026-12-17'), [])
})

test('a counted habit is done once its goal is reached', () => {
  const water = {
    id: 'water',
    title: 'Water',
    since: '2026-12-01',
    track: { as: 'glass' as const, goal: 8, unit: 'glasses' },
  }
  const list = { ...emptyList(HABITS)!, items: [water] }
  const day = '2026-12-24'
  const done = (checks: DayChecks[]) => isDone(list, checks, water, day)

  let checks = setAmount([], water, day, 5, 1)
  assert.deepEqual([amountOn(checks, water, day), done(checks)], [5, false])
  assert.equal(amountOn(checks, water, '2026-12-23'), 0)
  checks = setAmount(checks, water, day, 8, 2)
  assert.deepEqual([amountOn(checks, water, day), done(checks)], [8, true])
  // Past the goal and below nothing stop there.
  assert.equal(amountOn(setAmount(checks, water, day, 12), water, day), 8)
  checks = setAmount(checks, water, day, -3, 3)
  assert.deepEqual([amountOn(checks, water, day), done(checks)], [0, false])
  assert.equal(checks.length, 1)
  assert.equal(checks[0].amounts, undefined)
})

test('a counted habit ticked as a whole, or on a day off, keeps in step', () => {
  const pages = {
    id: 'pages',
    title: 'Reading',
    since: '2026-12-01',
    track: { as: 'bar' as const, goal: 10 },
  }
  const other = { ...pages, id: 'other' }
  const day = '2026-12-24'
  let checks = setAmount([], pages, day, 4, 1)
  checks = setAmount(checks, other, day, 7, 2)
  // Ticked in Missed: all of it was done.
  checks = toggleCheck(checks, HABITS, day, 'pages', 3)
  assert.equal(amountOn(checks, pages, day), 10)
  // Unticked again: none of it, and not the 4 from before.
  checks = toggleCheck(checks, HABITS, day, 'pages', 4)
  assert.equal(amountOn(checks, pages, day), 0)
  assert.equal(amountOn(checks, other, day), 7)
  checks = setRestDay(checks, HABITS, day, true, 5)
  assert.equal(amountOn(checks, other, day), 7)
  assert.ok(isRestDay(checks, HABITS, day))
  // Done on a day with a lower goal stays done when the goal goes up.
  checks = setAmount(checks, pages, day, 10, 6)
  const harder = { ...pages, track: { ...pages.track, goal: 20 } }
  assert.equal(amountOn(checks, harder, day), 20)
  assert.ok(doneOn(checks, HABITS, day).includes('pages'))
})

test('habits come first where lists are shown together', () => {
  const lists = [
    { ...emptyEveryDay(), id: 'a', title: 'A' },
    emptyEveryDay(),
    emptyList(HABITS)!,
  ]
  assert.deepEqual(
    listsOn(lists, '2026-12-24').map((x) => x.id),
    [HABITS, 'every-day', 'a'],
  )
})
