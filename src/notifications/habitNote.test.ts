import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ChecklistItem, DayChecks } from '../calendar/types.ts'
import { HABITS, setAmount, toggleCheck } from '../checklists/checklist.ts'
import { amountNoted, noteButton } from './habitNote.ts'

const day = '2026-12-30'
const habit = (id: string, goal?: number): ChecklistItem => ({
  id,
  title: id,
  since: '2026-12-01',
  ...(goal ? { track: { as: 'glass' as const, goal } } : {}),
})
const none: DayChecks[] = []

test('the button of a plain habit does all of it, once', () => {
  const read = habit('read')
  assert.equal(noteButton(read), 'Done')
  assert.equal(amountNoted(none, read, day), 1)
  const done = toggleCheck(none, HABITS, day, 'read')
  assert.equal(amountNoted(done, read, day), null)
  assert.equal(amountNoted(done, read, '2026-12-29'), 1)
})

test('a habit counted in glasses goes up by one until it is done', () => {
  const water = habit('water', 3)
  assert.equal(noteButton(water), 'One more')
  assert.equal(amountNoted(none, water, day), 1)
  const two = setAmount(none, water, day, 2)
  assert.equal(amountNoted(two, water, day), 3)
  assert.equal(amountNoted(setAmount(two, water, day, 3), water, day), null)
})

test('one counted in pages is noted as a whole', () => {
  const pages = habit('pages', 200)
  assert.equal(noteButton(pages), 'Done')
  assert.equal(amountNoted(setAmount(none, pages, day, 40), pages, day), 200)
})
