import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { HABIT_COLOURS, hueOf } from './habitColours.ts'

test('every colour offered has its shades, and others fall back', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
  const styled = [...css.matchAll(/^\[data-hue='(\w+)'\] \{/gm)].map(
    (x) => x[1],
  )
  assert.deepEqual(
    styled,
    HABIT_COLOURS.map((x) => x.id),
  )
  assert.equal(hueOf({ colour: 'teal' }), 'teal')
  assert.equal(hueOf({ colour: 'silver' }), undefined)
  assert.equal(hueOf({}), undefined)
})
