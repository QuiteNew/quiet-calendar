import assert from 'node:assert/strict'
import { test } from 'node:test'
import { noteId, toast, whatWasPressed } from './pressed.ts'

const day = '2026-12-30'
const said = (id: string | null) => `type=action&action=0&tag=${id}`

/** What a notification says when it is clicked, and when its buttons are. */
function parts(xml: string) {
  const plain = (x: string) =>
    x
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
  const all = (of: RegExp) => [...xml.matchAll(of)].map((x) => plain(x[1]))
  return {
    launch: all(/ launch="([^"]*)"/g)[0],
    texts: all(/<text>([^<]*)<\/text>/g),
    buttons: all(/ content="([^"]*)"/g),
    said: all(/ arguments="([^"]*)"/g),
  }
}

test('a pressed button says which habit and day it was for', () => {
  for (const id of [
    '0b7a1c5e-2f0d-4a57-9a53-7c1d3f0e8a11',
    'a&tag=b',
    'me@home@2026-01-01',
    'Čaj ☕',
    'x'.repeat(200),
  ]) {
    const habit = { id, day }
    const buttons = [{ text: 'Done', habit }]
    const [args] = parts(toast({ title: 'T', body: '', buttons })).said
    assert.deepEqual(whatWasPressed(args), { habit })
  }
})

test('the button that puts an alert off says which one and for how long', () => {
  for (const key of [
    'tea@1798707600000#0',
    'habit:a&tag=b@2026-12-30#0900',
    'block:"<x>"@home.com@1798707600000',
    'type=click&line=2026-12-30',
  ]) {
    const snooze = { key, minutes: 30 }
    const habit = { id: 'read', day }
    const shown = parts(
      toast({
        title: 'Read "<more>" & more',
        body: 'One\ntwo 😀',
        buttons: [
          { text: 'Done', habit },
          { text: 'Snooze 30 minutes', snooze },
        ],
      }),
    )
    assert.deepEqual(shown.texts, ['Read "<more>" & more', 'One\ntwo 😀'])
    assert.deepEqual(shown.buttons, ['Done', 'Snooze 30 minutes'])
    assert.deepEqual(shown.said.map(whatWasPressed), [{ habit }, { snooze }])
    assert.equal(whatWasPressed(shown.launch), null)
  }
})

test('what XML can’t hold is left out rather than losing the reminder', () => {
  const title = 'Te\u0000a\u0007 \ud83d\ufffe'
  const xml = toast({ title, body: 'ok\t😀', buttons: [] })
  assert.deepEqual(parts(xml).texts, ['Tea ', 'ok\t😀'])
  assert.doesNotMatch(xml, /actions/)
})

test('the reminder of the line says which day it is about', () => {
  const reminder = { title: 'One line', body: 'Tea?', buttons: [] }
  const { launch } = parts(toast({ ...reminder, line: day }))
  assert.deepEqual(whatWasPressed(launch), { line: day })
  assert.equal(whatWasPressed(parts(toast(reminder)).launch), null)
})

test('any other notification is neither', () => {
  for (const other of [
    '',
    'type=click&tag=read@2026-12-30',
    'type=click&line=2026-12-30T10:00',
    'type=action&line=2026-12-30',
    said('0b7a1c5e-2f0d-4a57-9a53-7c1d3f0e8a11'),
    said(`@${day}`),
    'type=action&snooze=&key=tea@1#0',
    'type=action&snooze=10&key=',
    'type=click&snooze=10&key=tea@1#0',
    said('read@2026-12-30T10:00'),
  ]) {
    assert.equal(whatWasPressed(other), null)
  }
})

test('a habit with an id too long for Windows is shown without one', () => {
  assert.equal(noteId({ id: 'x'.repeat(53), day })?.length, 64)
  assert.equal(noteId({ id: 'x'.repeat(54), day }), null)
  assert.equal(noteId(undefined), null)
})
