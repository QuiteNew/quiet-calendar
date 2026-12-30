import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describe } from './describe.ts'

test('a countdown is said last', () => {
  const at = new Date(new Date().getFullYear() + 1, 0, 14, 9)
  const said = describe({
    kind: 'reminder',
    title: 'Exam',
    at,
    effort: 'lot',
    countdown: true,
  })
  assert.match(said, /, takes a lot, counting down the days$/)
  assert.doesNotMatch(
    describe({ kind: 'reminder', title: 'Exam', at }),
    /counting/,
  )
})

test('the year is said when it is not this one', () => {
  const year = new Date().getFullYear()
  const said = (at: Date) => describe({ kind: 'reminder', title: 'Tea', at })
  const next = new Date(year + 1, 11, 24, 16)
  assert.ok(said(next).includes(String(year + 1)), said(next))
  const now = new Date(year, 11, 24, 16)
  assert.ok(!said(now).includes(String(year)), said(now))
  // A block and something that repeats from then on say it too.
  const end = new Date(year + 1, 11, 24, 17)
  const block = { kind: 'block' as const, title: 'Tea', start: next, end }
  assert.ok(describe(block).includes(String(year + 1)))
  assert.ok(describe({ ...block, days: [0] }).includes(String(year + 1)))
})
