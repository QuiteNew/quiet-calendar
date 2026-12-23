import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { PAGE_CHARS, openStore, type Change, type Store } from './store.ts'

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

/** Asks for parts until there are no more, as a new device does. */
function fetchAll(store: Store, from = 0) {
  const parts: Change[][] = []
  let seq = from
  for (;;) {
    const reply = store.changesSince(seq)
    assert.ok(reply.seq >= seq)
    parts.push(reply.changes)
    seq = reply.seq
    if (!reply.more) return { parts, seq }
  }
}

test('a large answer comes in parts that together hold everything', () => {
  const store = openStore(':memory:')
  const many = Array.from({ length: 3000 }, (_, i) =>
    reminder(`r${i}`, 'Long title. '.repeat(80), 1),
  )
  store.apply(many)
  const { parts, seq } = fetchAll(store)
  assert.ok(parts.length > 3, `${parts.length} parts`)
  for (const part of parts) {
    assert.ok(JSON.stringify(part).length < PAGE_CHARS * 1.1)
  }
  assert.deepEqual(
    parts.flat().map((c) => c.id),
    many.map((c) => c.id),
  )
  assert.equal(seq, 3000)
  assert.deepEqual(store.changesSince(seq), { seq, changes: [], more: false })
})

test('edits made between parts still arrive, in their latest version', () => {
  const store = openStore(':memory:')
  store.apply(
    Array.from({ length: 2000 }, (_, i) =>
      reminder(`r${i}`, 'Long title. '.repeat(80), 1),
    ),
  )
  const first = store.changesSince(0)
  assert.ok(first.more)
  // One entry already sent and one still waiting change, one is added.
  store.apply([
    reminder('r0', 'Changed after it was sent', 2),
    reminder('r1999', 'Changed before it was sent', 2),
    reminder('new', 'Added meanwhile', 2),
  ])
  const rest = fetchAll(store, first.seq).parts.flat()
  const got = new Map(
    [...first.changes, ...rest].map((c) => [c.id, c.data as { title: string }]),
  )
  assert.equal(got.size, 2001)
  assert.equal(got.get('r0')?.title, 'Changed after it was sent')
  assert.equal(got.get('r1999')?.title, 'Changed before it was sent')
  assert.equal(got.get('new')?.title, 'Added meanwhile')
})

test('an entry larger than a part comes on its own', () => {
  const store = openStore(':memory:')
  store.apply([
    reminder('a', 'small', 1),
    reminder('big', 'x'.repeat(PAGE_CHARS * 2), 1),
    reminder('b', 'small', 1),
  ])
  const { parts } = fetchAll(store)
  assert.deepEqual(
    parts.map((p) => p.map((c) => c.id)),
    [['a'], ['big'], ['b']],
  )
})

test('a database that lost changes says how far it really is', () => {
  const store = openStore(':memory:')
  store.apply([reminder('a', 'Tea', 1)])
  assert.deepEqual(store.changesSince(40), { seq: 1, changes: [], more: false })
})

test('a database keeps its id until a device shows it lost changes', () => {
  const store = openStore(':memory:')
  const id = store.identify(0)
  store.apply([reminder('a', 'Tea', 1), reminder('b', 'Gym', 1)])
  assert.equal(store.identify(0), id)
  assert.equal(store.identify(2), id)
  // A device that has seen 40 changes: this is an older copy put back.
  const renewed = store.identify(40)
  assert.notEqual(renewed, id)
  assert.equal(store.identify(2), renewed)
  assert.notEqual(openStore(':memory:').identify(0), renewed)
})

test('a database from before browsers sent their clock still opens', () => {
  const folder = mkdtempSync(join(tmpdir(), 'qc-store-'))
  const path = join(folder, 'old.db')
  try {
    const old = new DatabaseSync(path)
    old.exec(`
      CREATE TABLE push_subscriptions (
        endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL
      );
      INSERT INTO push_subscriptions VALUES ('https://a.example/1', 'k', 'a');
    `)
    old.close()
    const before = { endpoint: 'https://a.example/1', p256dh: 'k', auth: 'a' }
    const clock = { zone: 'Asia/Tokyo', keep: true, home: 'Asia/Tokyo' }
    // Opened twice, as the columns are only added once.
    for (const round of [1, 2]) {
      const store = openStore(path)
      if (round === 1) {
        assert.deepEqual(store.subscriptions(), [before])
        store.setPushState(before.endpoint, '{}')
        store.addSubscription({ ...before, clock })
      }
      assert.deepEqual(store.subscriptions(), [{ ...before, clock }])
      assert.equal(store.pushState(before.endpoint), '{}')
      store.close()
    }
  } finally {
    rmSync(folder, { recursive: true })
  }
})
