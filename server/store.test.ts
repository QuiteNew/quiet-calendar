import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openStore, type Change } from './store.ts'

const reminder = (id: string, title: string, updatedAt: number): Change => ({
  id,
  kind: 'reminder',
  data: { id, title },
  updatedAt,
  deleted: false,
})

test('a new device gets everything that was saved', () => {
  const store = openStore(':memory:')
  store.apply([reminder('a', 'Tea', 1), reminder('b', 'Gym', 1)])
  const { seq, changes } = store.changesSince(0)
  assert.equal(seq, 2)
  assert.deepEqual(
    changes.map((c) => c.id),
    ['a', 'b'],
  )
})

test('only changes after the given number are returned', () => {
  const store = openStore(':memory:')
  store.apply([reminder('a', 'Tea', 1)])
  const first = store.changesSince(0)
  store.apply([reminder('b', 'Gym', 1)])
  const next = store.changesSince(first.seq)
  assert.deepEqual(
    next.changes.map((c) => c.id),
    ['b'],
  )
  assert.deepEqual(store.changesSince(next.seq).changes, [])
  assert.equal(store.changesSince(next.seq).seq, next.seq)
})

test('the newer edit wins and an older one is ignored', () => {
  const store = openStore(':memory:')
  store.apply([reminder('a', 'Tea', 10)])
  store.apply([reminder('a', 'Coffee', 5)])
  assert.deepEqual(store.changesSince(0).changes[0].data, {
    id: 'a',
    title: 'Tea',
  })
  store.apply([reminder('a', 'Green tea', 20)])
  assert.deepEqual(store.changesSince(0).changes[0].data, {
    id: 'a',
    title: 'Green tea',
  })
})

test('on a tie the stored version stays', () => {
  const store = openStore(':memory:')
  store.apply([reminder('a', 'First', 10)])
  store.apply([reminder('a', 'Second', 10)])
  assert.deepEqual(store.changesSince(0).changes[0].data, {
    id: 'a',
    title: 'First',
  })
})

test('a delete is kept so other devices hear about it', () => {
  const store = openStore(':memory:')
  store.apply([reminder('a', 'Tea', 1)])
  const before = store.changesSince(0).seq
  store.apply([
    { id: 'a', kind: 'reminder', data: null, updatedAt: 2, deleted: true },
  ])
  const { changes } = store.changesSince(before)
  assert.equal(changes.length, 1)
  assert.equal(changes[0].deleted, true)
  assert.equal(changes[0].data, null)
})

test('an older edit cannot bring back a deleted entry', () => {
  const store = openStore(':memory:')
  store.apply([
    { id: 'a', kind: 'reminder', data: null, updatedAt: 5, deleted: true },
  ])
  store.apply([reminder('a', 'Tea', 3)])
  assert.equal(store.changesSince(0).changes[0].deleted, true)
})

test('an older change sent in gets the stored version sent back', () => {
  const store = openStore(':memory:')
  store.apply([reminder('a', 'Tea', 10)])
  // The device fetched Tea, then deleted it with a clock that is behind.
  const fetched = store.changesSince(0).seq
  store.apply([
    { id: 'a', kind: 'reminder', data: null, updatedAt: 8, deleted: true },
  ])
  const { changes } = store.changesSince(fetched)
  assert.deepEqual(
    changes.map((c) => [c.id, c.deleted, c.updatedAt]),
    [['a', false, 10]],
  )
})

test('push subscriptions are kept once per endpoint and can be removed', () => {
  const store = openStore(':memory:')
  const sub = {
    endpoint: 'https://push.example.com/a',
    p256dh: 'k1',
    auth: 'a1',
  }
  store.addSubscription(sub)
  store.addSubscription({ ...sub, p256dh: 'k2' })
  assert.deepEqual(store.subscriptions(), [{ ...sub, p256dh: 'k2' }])
  store.removeSubscription(sub.endpoint)
  assert.deepEqual(store.subscriptions(), [])
})
