import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { isBlock, isReminder } from './calendar/shape.ts'
import { COLOURS, hueOf } from './colours.ts'

test('every colour offered has its shades, and others fall back', () => {
  const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8')
  const styled = [...css.matchAll(/^\[data-hue='(\w+)'\] \{/gm)].map(
    (x) => x[1],
  )
  assert.deepEqual(
    styled,
    COLOURS.map((x) => x.id),
  )
  assert.equal(hueOf({ colour: 'teal' }), 'teal')
  assert.equal(hueOf({ colour: 'silver' }), undefined)
  assert.equal(hueOf({}), undefined)
})

test('an entry can have a colour, also one only a newer version knows', () => {
  const at = '2026-12-31T18:00:00.000Z'
  const reminder = { id: 'a', title: 'Call Ana', at }
  const block = { ...reminder, start: at, end: '2026-12-31T19:00:00.000Z' }
  for (const [check, entry] of [
    [isReminder, reminder],
    [isBlock, block],
  ] as const) {
    assert.ok(check({ ...entry, colour: 'teal' }))
    assert.ok(check({ ...entry, colour: 'silver' }))
    assert.ok(!check({ ...entry, colour: 5 }))
    assert.ok(!check({ ...entry, colour: '' }))
  }
})
