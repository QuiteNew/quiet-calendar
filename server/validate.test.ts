import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MAX_CHANGES, parseSyncRequest } from './validate.ts'

const ok = {
  id: 'a',
  kind: 'reminder',
  data: { title: 'Tea' },
  updatedAt: 1,
  deleted: false,
}

test('accepts a valid request', () => {
  const parsed = parseSyncRequest({ since: 0, changes: [ok] })
  assert.notEqual(typeof parsed, 'string')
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
    { since: 0, changes: [{ ...ok, deleted: 'no' }] },
    { since: 0, changes: [{ ...ok, data: null }] },
    { since: 0, changes: Array(MAX_CHANGES + 1).fill(ok) },
  ]
  for (const body of bad) {
    assert.equal(typeof parseSyncRequest(body), 'string', JSON.stringify(body))
  }
})
