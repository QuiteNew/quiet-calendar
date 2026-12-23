import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  MAX_CHANGES,
  parsePushSubscription,
  parseSyncRequest,
} from './validate.ts'

const ok = {
  id: 'a',
  kind: 'reminder',
  data: { id: 'a', title: 'Tea', at: '2026-12-20T09:00:00.000Z' },
  updatedAt: 1,
  deleted: false,
}

test('accepts a valid request', () => {
  const parsed = parseSyncRequest({ since: 0, changes: [ok] })
  assert.notEqual(typeof parsed, 'string')
})

test('accepts every kind of entry', () => {
  const changes = [
    ok,
    {
      ...ok,
      id: 'b',
      kind: 'block',
      data: {
        title: 'Gym',
        start: '2026-12-20T17:00:00.000Z',
        end: '2026-12-20T18:00:00.000Z',
      },
    },
    {
      ...ok,
      id: 'c',
      kind: 'checklist',
      data: { title: 'Run', kind: 'forever', items: [] },
    },
    {
      ...ok,
      id: 'c@2026-12-20',
      kind: 'checks',
      data: { checklist: 'c', day: '2026-12-20', done: [] },
    },
  ]
  const parsed = parseSyncRequest({ since: 0, changes })
  assert.deepEqual(parsed, { since: 0, changes })
})

test('leaves out entries the apps could not show and keeps the rest', () => {
  const damaged = [
    { ...ok, id: 'x', data: { title: 'Tea' } },
    { ...ok, id: 'y', data: { ...ok.data, days: 'mon' } },
    { ...ok, id: 'z', kind: 'checklist', data: { title: 'Run' } },
  ]
  const parsed = parseSyncRequest({ since: 0, changes: [...damaged, ok] })
  assert.deepEqual(parsed, { since: 0, changes: [ok] })
})

test('accepts a delete without data', () => {
  const parsed = parseSyncRequest({
    since: 3,
    changes: [{ ...ok, data: null, deleted: true }],
  })
  assert.notEqual(typeof parsed, 'string')
})

test('rejects bad requests with a message', () => {
  const bad: unknown[] = [
    null,
    'text',
    { since: -1, changes: [] },
    { since: 1.5, changes: [] },
    { since: 0 },
    { since: 0, changes: [{ ...ok, id: '' }] },
    { since: 0, changes: [{ ...ok, id: 'x'.repeat(101) }] },
    { since: 0, changes: [{ ...ok, kind: 'cat' }] },
    { since: 0, changes: [{ ...ok, updatedAt: 'soon' }] },
    { since: 0, changes: [{ ...ok, updatedAt: -1 }] },
    { since: 0, changes: [{ ...ok, updatedAt: 1e300 }] },
    { since: 0, changes: [{ ...ok, updatedAt: Infinity }] },
    { since: 0, changes: [{ ...ok, updatedAt: NaN }] },
    { since: 0, changes: [{ ...ok, deleted: 'no' }] },
    { since: 0, changes: [{ ...ok, data: null }] },
    { since: 0, changes: Array(MAX_CHANGES + 1).fill(ok) },
  ]
  for (const body of bad) {
    assert.equal(typeof parseSyncRequest(body), 'string', JSON.stringify(body))
  }
})

const subscription = {
  endpoint: 'https://push.example.com/abc',
  expirationTime: null,
  keys: { p256dh: 'BKx-y_z', auth: 'q1w2' },
}

test('accepts a push subscription as the browser gives it', () => {
  assert.deepEqual(parsePushSubscription(subscription), {
    endpoint: 'https://push.example.com/abc',
    p256dh: 'BKx-y_z',
    auth: 'q1w2',
  })
})

test('rejects a push subscription that is not https or lacks keys', () => {
  const plainHttp = { ...subscription, endpoint: 'http://push.example.com/a' }
  assert.equal(typeof parsePushSubscription(plainHttp), 'string')
  assert.equal(
    typeof parsePushSubscription({ ...subscription, keys: { auth: 'q1w2' } }),
    'string',
  )
})

test("a browser's clock is kept only when it makes sense", () => {
  const clock = { zone: 'Asia/Tokyo', keep: true, home: 'Europe/Berlin' }
  const read = (clock: unknown) => {
    const parsed = parsePushSubscription({
      endpoint: 'https://push.example.com/a',
      keys: { p256dh: 'k', auth: 'a' },
      clock,
    })
    assert.equal(typeof parsed, 'object')
    return (parsed as { clock?: unknown }).clock
  }
  assert.deepEqual(read({ ...clock, more: 1 }), clock)
  for (const wrong of [
    undefined,
    null,
    'Asia/Tokyo',
    { ...clock, zone: 'Mars/Base' },
    { ...clock, home: '' },
    { ...clock, keep: 'yes' },
    { zone: 'Asia/Tokyo' },
  ]) {
    assert.equal(read(wrong), undefined, JSON.stringify(wrong))
  }
})
