import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isChecks } from '../calendar/shape.ts'
import type { DayChecks } from '../calendar/types.ts'
import { setText, toggleCheck } from '../checklists/checklist.ts'
import { mergeChecks, sameTicks } from '../checklists/mergeChecks.ts'
import { TOP, leftFromBefore, setTop, topOn } from './top.ts'

const DAY = '2026-12-27'
const read = (checks: DayChecks[], day = DAY) =>
  topOn(checks, day).map((x) => (x.done ? `${x.text} done` : x.text))
const write = (checks: DayChecks[], place: string, text: string, at: number) =>
  setText(checks, TOP, DAY, place, text, at)
const tick = (checks: DayChecks[], place: string, at: number, day = DAY) =>
  toggleCheck(checks, TOP, day, place, at)

test('each day has its own three places', () => {
  assert.deepEqual(read([]), ['', '', ''])
  let checks = write([], '2', 'Call mum', 100)
  checks = tick(write(checks, '1', 'Taxes', 200), '1', 300)
  assert.deepEqual(read(checks), ['Taxes done', 'Call mum', ''])
  assert.deepEqual(read(checks, '2026-12-28'), ['', '', ''])
  assert.ok(checks.every(isChecks))
})

test('an emptied place is not done either', () => {
  let checks = tick(write([], '1', 'Taxes', 100), '1', 200)
  checks = write(checks, '1', '', 300)
  assert.deepEqual(read(checks), ['', '', ''])
  assert.deepEqual(read(write(checks, '1', 'Rent', 400)), ['Rent', '', ''])
  assert.equal(checks[0].texts, undefined)
  // Only spaces are nothing, and one between words stays while typing.
  assert.deepEqual(read(write(checks, '1', '   ', 400)), ['', '', ''])
  assert.deepEqual(read(write(checks, '1', ' Pay ', 400)), ['Pay ', '', ''])
})

test('what yesterday left undone can come over while today is empty', () => {
  const day = '2026-12-26'
  let checks = setTop([], day, ['Taxes', 'Call mum', 'Bins'], 100)
  checks = tick(checks, '2', 200, day)
  assert.deepEqual(leftFromBefore(checks, DAY), ['Taxes', 'Bins'])
  assert.deepEqual(leftFromBefore(checks, '2026-12-28'), [])
  checks = setTop(checks, DAY, leftFromBefore(checks, DAY), 300)
  assert.deepEqual(read(checks), ['Taxes', 'Bins', ''])
  assert.deepEqual(leftFromBefore(checks, DAY), [])
  // Yesterday stays as it was.
  assert.deepEqual(read(checks, day), ['Taxes', 'Call mum done', 'Bins'])
})

test('places written on two devices are all kept', () => {
  const [start] = write([], '1', 'Taxes', 100)
  const [phone] = write([start], '2', 'Call mum', 300)
  const [computer] = tick(write([start], '3', 'Bins', 200), '1', 400)
  const both = mergeChecks(phone, computer)
  assert.deepEqual(read([both]), ['Taxes done', 'Call mum', 'Bins'])
  assert.ok(sameTicks(both, mergeChecks(computer, phone)))
  assert.ok(!sameTicks(both, phone) && !sameTicks(both, computer))
  assert.ok(isChecks(both))
})

test('for one place the later text wins, also when it was emptied', () => {
  const [start] = write([], '1', 'Taxes', 100)
  const [phone] = write([start], '1', 'Taxes and rent', 200)
  const [computer] = write([start], '1', '', 300)
  assert.deepEqual(read([mergeChecks(phone, computer)]), ['', '', ''])
  const [later] = write([start], '1', 'Rent', 400)
  assert.deepEqual(read([mergeChecks(phone, later)]), ['Rent', '', ''])
  // At the very same moment, every device picks the same one.
  const [a] = write([], '1', 'Bins', 100)
  const [b] = write([], '1', 'Rent', 100)
  assert.deepEqual(read([mergeChecks(a, b)]), read([mergeChecks(b, a)]))
})

test('a day with something else than text in it is not let in', () => {
  const day = { id: `top@${DAY}`, checklist: 'top', day: DAY, done: [] }
  assert.ok(isChecks({ ...day, texts: { 1: 'Taxes' } }))
  for (const texts of [{ 1: 5 }, { 1: '' }, 'Taxes', null, { 1: null }]) {
    assert.ok(!isChecks({ ...day, texts }), JSON.stringify(texts))
  }
})
