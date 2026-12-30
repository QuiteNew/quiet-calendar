import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ChecklistItem, DayChecks } from '../src/calendar/types.ts'
import {
  HABITS,
  amountOn,
  emptyHabits,
  setAmount,
} from '../src/checklists/checklist.ts'
import { mergeChecks } from '../src/checklists/mergeChecks.ts'
import { fromSubscriber, noteHabit } from './note.ts'
import { openStore } from './store.ts'

const day = '2026-12-30'
const now = Date.parse('2026-12-30T10:00:00Z')
const water: ChecklistItem = {
  id: 'water',
  title: 'Water',
  since: '2026-12-01',
  track: { as: 'glass', goal: 2 },
}
const read: ChecklistItem = { id: 'read', title: 'Read', since: '2026-12-01' }

function setUp() {
  const store = openStore(':memory:')
  store.apply([
    {
      id: HABITS,
      kind: 'checklist',
      data: { ...emptyHabits(), items: [water, read] },
      updatedAt: 1,
      deleted: false,
    },
  ])
  const checks = () =>
    store
      .currentEntries()
      .filter((x) => x.kind === 'checks')
      .map((x) => x.data as DayChecks)
  return { store, checks }
}

test('a habit noted on the server is there for every device', () => {
  const { store, checks } = setUp()
  const { seq } = store.changesSince(0)
  assert.equal(noteHabit(store, { id: 'water', day }, now), true)
  assert.equal(amountOn(checks(), water, day), 1)
  assert.equal(noteHabit(store, { id: 'read', day }, now + 1), true)
  assert.equal(noteHabit(store, { id: 'water', day }, now + 2), true)
  assert.deepEqual(checks()[0].done, ['read', 'water'])
  // Pressed on one more notification, it stays done.
  const before = store.changesSince(seq)
  assert.equal(noteHabit(store, { id: 'read', day }, now + 3), true)
  assert.equal(noteHabit(store, { id: 'water', day }, now + 3), true)
  assert.deepEqual(store.changesSince(seq), before)
  assert.equal(before.changes.length, 1)
  assert.equal(before.changes[0].id, `${HABITS}@${day}`)
})

test('it goes together with what a device ticked meanwhile', () => {
  const { store, checks } = setUp()
  noteHabit(store, { id: 'read', day }, now)
  const [phone] = setAmount([], water, day, 1, now - 5000)
  for (const both of [
    mergeChecks(phone, checks()[0]),
    mergeChecks(checks()[0], phone),
  ]) {
    assert.equal(amountOn([both], water, day), 1)
    assert.deepEqual(both.done, ['read'])
  }
})

test('a record from a clock ahead does not swallow it', () => {
  const { store, checks } = setUp()
  const [ahead] = setAmount([], water, day, 1, now + 60_000)
  store.apply([
    {
      id: ahead.id,
      kind: 'checks',
      data: ahead,
      updatedAt: ahead.updatedAt!,
      deleted: false,
    },
  ])
  noteHabit(store, { id: 'read', day }, now)
  assert.deepEqual(checks()[0].done, ['read'])
  assert.equal(amountOn(checks(), water, day), 1)
})

test('other lists and damaged entries are not in the way', () => {
  const { store, checks } = setUp()
  const other = { ...emptyHabits(), id: 'packing', title: 'Packing' }
  const broken = { id: `${HABITS}@${day}`, day, done: 5 }
  store.apply([
    {
      id: other.id,
      kind: 'checklist',
      data: other,
      updatedAt: 1,
      deleted: false,
    },
    {
      id: broken.id,
      kind: 'checks',
      data: broken,
      updatedAt: 1,
      deleted: false,
    },
  ])
  assert.equal(noteHabit(store, { id: 'read', day }, now), true)
  assert.deepEqual(checks()[0].done, ['read'])
})

test('only a habit that is there is noted, on a real day', () => {
  const { store, checks } = setUp()
  for (const wrong of [
    undefined,
    null,
    'water',
    {},
    { id: 'tea', day },
    { id: 'water' },
    { id: 'water', day: 'today' },
    { id: 'water', day: '2026-02-30' },
    { id: 'water', day: 20261230 },
  ]) {
    assert.equal(noteHabit(store, wrong, now), false)
  }
  assert.deepEqual(checks(), [])
})

test('only a browser subscribed here may note one', () => {
  const { store } = setUp()
  const endpoint = 'https://push.example.com/a'
  store.addSubscription({ endpoint, p256dh: 'k', auth: 'secret' })
  assert.equal(fromSubscriber(store, { endpoint, auth: 'secret' }), true)
  for (const wrong of [
    undefined,
    null,
    [],
    {},
    { endpoint },
    { auth: 'secret' },
    { endpoint, auth: '' },
    { endpoint, auth: 'Secret' },
    { endpoint, auth: 'secret2' },
    { endpoint, auth: ['secret'] },
    { endpoint: 'https://push.example.com/b', auth: 'secret' },
  ]) {
    assert.equal(fromSubscriber(store, wrong), false)
  }
})
