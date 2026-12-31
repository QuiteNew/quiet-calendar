import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, fromDayKey } from '../calendar/dates.ts'
import type {
  CalendarData,
  Checklist,
  DayChecks,
  TimeBlock,
} from '../calendar/types.ts'
import {
  blockListsOn,
  canTickAhead,
  doneOn,
  emptyEveryDay,
  isRestDay,
  setRestDay,
  toggleCheck,
} from './checklist.ts'
import { mergeChecks } from './mergeChecks.ts'
import { ticksMoved } from './moveTicks.ts'

const trip = (from: string, more: Partial<TimeBlock> = {}): TimeBlock => ({
  id: 'trip',
  title: 'Trip',
  start: fromDayKey(from).toISOString(),
  end: addDays(fromDayKey(from), 3).toISOString(),
  allDay: true,
  ...more,
})
const since = '2027-01-01'
const listOf = (id: string, block: string): Checklist => ({
  id,
  title: id,
  kind: 'block',
  block,
  items: [{ id: 'socks', title: 'Socks', since }],
})
const lists = [listOf('bags', 'trip'), listOf('papers', 'trip')]
const calendar = (checks: DayChecks[], blocks: TimeBlock[]): CalendarData => ({
  reminders: [],
  blocks,
  checklists: [...lists, listOf('kit', 'gym'), emptyEveryDay()],
  checks,
  unsynced: [],
  deleted: [],
})
const [fri, sat] = ['2027-01-29', '2027-01-30']

test('what was ticked ahead goes along when a trip moves', () => {
  let checks = toggleCheck([], 'bags', fri, 'socks', 1)
  checks = toggleCheck(checks, 'kit', fri, 'socks', 1)
  checks = setRestDay(checks, 'papers', fri, true, 1)
  const before = calendar(checks, [trip(sat)])
  const after = ticksMoved(before, before.blocks, 'trip', fri, sat, 5)
  assert.deepEqual(doneOn(after.checks, 'bags', sat), ['socks'])
  assert.deepEqual(doneOn(after.checks, 'bags', fri), [])
  assert.ok(isRestDay(after.checks, 'papers', sat))
  assert.ok(!isRestDay(after.checks, 'papers', fri))
  // The list of another block stays where it is.
  assert.deepEqual(doneOn(after.checks, 'kit', fri), ['socks'])
  assert.deepEqual([...after.unsynced].sort(), [
    `bags@${fri}`,
    `bags@${sat}`,
    `papers@${fri}`,
    `papers@${sat}`,
  ])
  // And back, as undo does.
  const back = ticksMoved(after, before.blocks, 'trip', sat, fri, 6)
  assert.deepEqual(doneOn(back.checks, 'bags', fri), ['socks'])
  assert.deepEqual(doneOn(back.checks, 'bags', sat), [])
  // A device that still has them on the old day follows with its next sync.
  for (const x of after.checks) {
    const old = before.checks.find((y) => y.id === x.id)
    const merged = old ? mergeChecks(old, x) : x
    assert.deepEqual([...merged.done], [...x.done])
  }
})

test('ticks that are there already are not written over', () => {
  let checks = toggleCheck([], 'bags', fri, 'socks', 1)
  checks = toggleCheck(checks, 'bags', sat, 'map', 1)
  const d = calendar(checks, [trip(sat)])
  assert.deepEqual(ticksMoved(d, d.blocks, 'trip', fri, sat, 5).checks, checks)
  // Nothing ticked, or not moved to another day, changes nothing at all.
  const none = calendar([], [trip(sat)])
  assert.deepEqual(ticksMoved(none, none.blocks, 'trip', fri, sat), none)
  assert.equal(ticksMoved(d, d.blocks, 'trip', fri, fri), d)
  // Ticked and unticked again is nothing either.
  const off = calendar(
    toggleCheck(checks, 'bags', fri, 'socks', 2),
    none.blocks,
  )
  assert.deepEqual(ticksMoved(off, off.blocks, 'trip', fri, sat), off)
  const other = toggleCheck(off.checks, 'bags', sat, 'map', 3)
  const both = calendar(other, none.blocks)
  assert.deepEqual(ticksMoved(both, both.blocks, 'trip', fri, sat), both)
})

test('a repeating one keeps the ticks of the days it is on by itself', () => {
  // Fridays and Mondays, with this Friday put off.
  const weekly = trip(fri, {
    end: addDays(fromDayKey(fri), 1).toISOString(),
    days: [0, 4],
    skipped: [fri],
  })
  const d = calendar(toggleCheck([], 'bags', fri, 'socks', 1), [weekly])
  const moved = ticksMoved(d, d.blocks, 'trip', fri, sat, 5)
  assert.deepEqual(doneOn(moved.checks, 'bags', sat), ['socks'])
  // To a Monday, which has a time and ticks of its own.
  const monday = '2027-02-01'
  assert.equal(ticksMoved(d, d.blocks, 'trip', fri, monday, 5), d)
  // From a Friday it is still on.
  const still = calendar(d.checks, [{ ...weekly, skipped: [] }])
  assert.equal(ticksMoved(still, still.blocks, 'trip', fri, sat, 5), still)
})

test('only the list of a time block can be ticked ahead', () => {
  const blocks = [trip(fri)]
  assert.ok(canTickAhead(lists[0], blocks))
  // Its block is gone, or it goes by the days.
  assert.ok(!canTickAhead(lists[0], []))
  assert.ok(!canTickAhead(emptyEveryDay(), blocks))
  const goal = { ...lists[0], kind: 'goal' as const, from: fri, to: sat }
  assert.ok(!canTickAhead(goal, blocks))
})

test('tomorrow has the lists of what starts then, with something on them', () => {
  const empty = { ...listOf('empty', 'trip'), items: [] }
  const all = [...lists, empty, listOf('lost', 'gone'), emptyEveryDay()]
  const on = (day: string) =>
    blockListsOn(all, day, [], [trip(fri)]).map((x) => x.id)
  assert.deepEqual(on(fri), ['bags', 'papers'])
  // The second day is in the middle of it.
  assert.deepEqual(on(sat), [])
  assert.deepEqual(on('2027-01-28'), [])
})
