import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lineToast, noteId, whatWasPressed } from './pressed.ts'

const day = '2026-12-30'
const said = (id: string | null) => `type=action&action=0&tag=${id}`

test('a pressed button says which habit and day it was for', () => {
  for (const id of [
    '0b7a1c5e-2f0d-4a57-9a53-7c1d3f0e8a11',
    'a&tag=b',
    'me@home@2026-01-01',
    'Čaj ☕',
  ]) {
    const habit = { id, day }
    assert.deepEqual(whatWasPressed(said(noteId(habit))), { habit })
  }
})

test('the reminder of the line says which day it is about', () => {
  const toast = lineToast('One <line> & "more"', 'Tea?', day)!
  assert.match(toast, /<text>One &lt;line&gt; &amp; &quot;more&quot;<\/text>/)
  const launch = /launch="([^"]*)"/.exec(toast)![1].replace('&amp;', '&')
  assert.deepEqual(whatWasPressed(launch), { line: day })
  for (const none of [undefined, null, '', 'today', 5, `${day}"/>`]) {
    assert.equal(lineToast('Line', 'Tea?', none), null)
  }
})

test('any other notification is neither', () => {
  for (const other of [
    '',
    'type=click&tag=read@2026-12-30',
    'type=click&line=2026-12-30T10:00',
    'type=action&line=2026-12-30',
    said('0b7a1c5e-2f0d-4a57-9a53-7c1d3f0e8a11'),
    said(`@${day}`),
    said('read@2026-12-30T10:00'),
  ]) {
    assert.equal(whatWasPressed(other), null)
  }
})

test('what is no habit, or has an id Windows would refuse, gets no button', () => {
  assert.equal(noteId({ id: 'x'.repeat(53), day })?.length, 64)
  assert.equal(noteId({ id: 'x'.repeat(54), day }), null)
  for (const none of [undefined, null, {}, { id: 'read' }, { day }]) {
    assert.equal(noteId(none), null)
  }
})
