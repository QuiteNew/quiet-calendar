import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Checklist, ChecklistItem } from '../calendar/types.ts'
import { applyIncoming } from '../sync/merge.ts'
import { emptyHabits, removeItem, toggleGoalItem } from './checklist.ts'
import { changedList, mergeLists, sameList } from './mergeLists.ts'

const item = (id: string, more: Partial<ChecklistItem> = {}) => ({
  id,
  title: id,
  since: '2026-12-01',
  ...more,
})
const add = (list: Checklist, id: string, at: number) =>
  changedList(list, { ...list, items: [...list.items, item(id)] }, at)
const rename = (list: Checklist, id: string, title: string, at: number) =>
  changedList(
    list,
    {
      ...list,
      items: list.items.map((x) => (x.id === id ? { ...x, title } : x)),
    },
    at,
  )
const goal: Checklist = {
  id: 'move',
  title: 'Move house',
  kind: 'goal',
  from: '2026-12-01',
  to: '2026-12-31',
  items: [item('pack'), item('clean'), item('keys')],
  updatedAt: 100,
}
/** Both ways round, which have to come to the same. */
function both(a: Checklist, b: Checklist) {
  const ab = mergeLists(a, b)
  assert.ok(sameList(ab, mergeLists(b, a)))
  assert.deepEqual(ab.times, mergeLists(b, a).times)
  return ab
}
const titles = (list: Checklist) => list.items.map((x) => x.title)

test('habits added on two devices are both kept, also the very first ones', () => {
  const start = emptyHabits()
  const first = (id: string, at: number) =>
    changedList(undefined, { ...start, items: [item(id)] }, at)
  const met = both(first('water', 200), first('read', 300))
  assert.deepEqual(titles(met).sort(), ['read', 'water'])
  // And a name given to the group isn't lost to a device without one.
  const named = changedList(
    first('water', 200),
    { ...start, title: 'Mine', items: [item('water')] },
    250,
  )
  assert.equal(both(named, first('read', 300)).title, 'Mine')
})

test('changes to different items are both kept, for one the later wins', () => {
  const a = rename(goal, 'pack', 'Pack books', 200)
  const b = rename(goal, 'clean', 'Clean oven', 300)
  assert.deepEqual(titles(both(a, b)), ['Pack books', 'Clean oven', 'keys'])
  const later = rename(goal, 'pack', 'Pack plates', 300)
  assert.equal(titles(both(a, later))[0], 'Pack plates')
})

test('a step ticked on one device and renamed on another is both', () => {
  const ticked = changedList(
    goal,
    toggleGoalItem(goal, 'keys', '2026-12-20'),
    200,
  )
  const renamed = rename(goal, 'keys', 'Hand in keys', 300)
  const { title, doneOn } = both(ticked, renamed).items[2]
  assert.deepEqual([title, doneOn], ['Hand in keys', '2026-12-20'])
  // Unticked again later, it stays unticked.
  const again = changedList(
    ticked,
    toggleGoalItem(ticked, 'keys', '2026-12-21'),
    400,
  )
  assert.equal(both(ticked, again).items[2].doneOn, undefined)
})

test('an item taken off stays off, unless it was changed afterwards', () => {
  // Added that same day, so it goes without a trace.
  const gone = changedList(goal, removeItem(goal, 'pack', '2026-12-01'), 200)
  assert.deepEqual(titles(both(gone, goal)), ['clean', 'keys'])
  assert.deepEqual(titles(both(gone, add(goal, 'van', 300))), [
    'clean',
    'keys',
    'van',
  ])
  const kept = both(gone, rename(goal, 'pack', 'Pack books', 300))
  assert.ok(titles(kept).includes('Pack books'))
  // Coming back like that, it is still ticked.
  const done = changedList(
    goal,
    toggleGoalItem(goal, 'pack', '2026-12-20'),
    200,
  )
  const off = changedList(done, removeItem(done, 'pack', '2026-12-01'), 300)
  const back = both(off, rename(done, 'pack', 'Pack books', 400))
  const pack = back.items.find((x) => x.id === 'pack')
  assert.equal(pack?.doneOn, '2026-12-20')
})

test('a new order and a new item on another device are both kept', () => {
  const turned = changedList(
    goal,
    { ...goal, items: [...goal.items].reverse() },
    200,
  )
  assert.deepEqual(titles(both(turned, add(goal, 'van', 300))), [
    'keys',
    'clean',
    'pack',
    'van',
  ])
})

test('the days a list runs stay together, apart from its name', () => {
  const longer = changedList(goal, { ...goal, to: '2027-01-15' }, 200)
  const named = changedList(goal, { ...goal, title: 'New home' }, 300)
  const { title, from, to } = both(longer, named)
  assert.deepEqual([title, from, to], ['New home', '2026-12-01', '2027-01-15'])
  // A reminder turned off stays off.
  const on = changedList(goal, { ...goal, remindAt: '21:00' }, 200)
  const off = changedList(on, { ...on, remindAt: undefined }, 300)
  assert.equal(both(on, off).remindAt, undefined)
})

test('a list changed by an older app counts as changed as a whole', () => {
  const mine = add(goal, 'van', 200)
  // It keeps the times it got, which are then for another version.
  const theirs = { ...mine, items: [item('pack')], updatedAt: 300 }
  assert.deepEqual(titles(both(mine, theirs)), ['pack'])
  assert.deepEqual(titles(both(add(mine, 'boxes', 400), theirs)), [
    'pack',
    'boxes',
  ])
  for (const times of [5, null, 'x', {}, { of: 200, base: 'a', parts: 1 }]) {
    const odd = { ...mine, times } as unknown as Checklist
    assert.equal(both(odd, goal).items.length, 4)
  }
})

test('a sync sends the joined list on once, and keeps what it does not know', () => {
  const calendar = (list: Checklist) => ({
    reminders: [],
    blocks: [],
    checklists: [list],
    checks: [],
    unsynced: [] as string[],
    deleted: [],
  })
  const change = (data: Checklist) => ({
    id: data.id,
    kind: 'checklist' as const,
    data,
    updatedAt: data.updatedAt!,
    deleted: false,
  })
  const phone = calendar(add(goal, 'van', 200))
  const newer = { ...goal, mood: 'calm', items: [...goal.items] }
  const theirs = add(newer, 'boxes', 300)
  const joined = applyIncoming(phone, [], [change(theirs)], 310)
  assert.deepEqual(joined.unsynced, ['move'])
  assert.equal(joined.checklists[0].items.length, 5)
  assert.equal((joined.checklists[0] as typeof newer).mood, 'calm')
  const there = applyIncoming(
    calendar(theirs),
    [],
    [change(joined.checklists[0])],
    320,
  )
  assert.deepEqual(there.unsynced, [])
  assert.ok(sameList(there.checklists[0], joined.checklists[0]))
  // Sent back what it already has, nothing changes.
  assert.equal(applyIncoming(there, [], [change(phone.checklists[0])]), there)
})
