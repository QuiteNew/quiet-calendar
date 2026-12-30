import assert from 'node:assert/strict'
import { test } from 'node:test'
import { noteId, pressedHabit } from './pressed.ts'

const day = '2026-12-30'
const said = (id: string | null) => `type=action&action=0&tag=${id}`

test('a pressed button says which habit and day it was for', () => {
  for (const id of [
    '0b7a1c5e-2f0d-4a57-9a53-7c1d3f0e8a11',
    'a&tag=b',
    'me@home@2026-01-01',
    'Čaj ☕',
  ]) {
    assert.deepEqual(pressedHabit(said(noteId({ id, day }))), { id, day })
  }
})

test('any other notification is not a habit', () => {
  for (const other of [
    '',
    'type=click&tag=read@2026-12-30',
    said('0b7a1c5e-2f0d-4a57-9a53-7c1d3f0e8a11'),
    said(`@${day}`),
    said('read@2026-12-30T10:00'),
  ]) {
    assert.equal(pressedHabit(other), null)
  }
})

test('what is no habit, or has an id Windows would refuse, gets no button', () => {
  assert.equal(noteId({ id: 'x'.repeat(53), day })?.length, 64)
  assert.equal(noteId({ id: 'x'.repeat(54), day }), null)
  for (const none of [undefined, null, {}, { id: 'read' }, { day }]) {
    assert.equal(noteId(none), null)
  }
})
