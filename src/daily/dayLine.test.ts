import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isChecks } from '../calendar/shape.ts'
import { mergeChecks } from '../checklists/mergeChecks.ts'
import { toggleCheck } from '../checklists/checklist.ts'
import { checklistSheets } from '../checklists/export.ts'
import { daysToShow, lineOn, linesBefore, setLine } from './dayLine.ts'
import { setTop } from './top.ts'

test('each day has a line, and the days before come latest first', () => {
  let checks = setLine([], '2026-12-25', 'Snow at last.', 100)
  checks = setLine(checks, '2026-12-27', 'Long walk.', 200)
  checks = setLine(checks, '2026-12-26', 'Everyone was here.', 300)
  // Other records of those days are not lines.
  checks = toggleCheck(checks, 'every-day', '2026-12-26', 'read', 400)
  checks = setTop(checks, '2026-12-24', ['Taxes'], 500)
  assert.equal(lineOn(checks, '2026-12-27'), 'Long walk.')
  assert.equal(lineOn(checks, '2026-12-24'), '')
  assert.deepEqual(linesBefore(checks, '2026-12-27'), [
    { day: '2026-12-26', text: 'Everyone was here.' },
    { day: '2026-12-25', text: 'Snow at last.' },
  ])
  assert.ok(checks.every(isChecks))
})

test('a line that was emptied is not among them', () => {
  let checks = setLine([], '2026-12-26', 'Snow', 100)
  checks = setLine(checks, '2026-12-26', '', 200)
  assert.deepEqual(linesBefore(checks, '2026-12-27'), [])
})

test('several pasted lines become one', () => {
  const text = 'Snow \r\n\r\n  all day\nand tea'
  const checks = setLine([], '2026-12-26', text, 100)
  assert.equal(lineOn(checks, '2026-12-26'), 'Snow all day and tea')
})

test('of two devices, the line written last is kept', () => {
  const [a] = setLine([], '2026-12-26', 'A much longer line', 100)
  const [b] = setLine([], '2026-12-26', 'Short', 200)
  for (const both of [mergeChecks(a, b), mergeChecks(b, a)]) {
    assert.equal(lineOn([both], '2026-12-26'), 'Short')
  }
})

test('looking back, yesterday has a place, and a search narrows it', () => {
  const today = '2027-01-01'
  assert.deepEqual(daysToShow([], today, ''), ['2026-12-31'])
  let checks = setLine([], '2026-12-24', 'First Snow', 100)
  checks = setLine(checks, '2026-12-20', 'Baked bread', 200)
  assert.deepEqual(daysToShow(checks, today, ''), [
    '2026-12-31',
    '2026-12-24',
    '2026-12-20',
  ])
  assert.deepEqual(daysToShow(checks, today, ' snow '), ['2026-12-24'])
  assert.deepEqual(daysToShow(checks, today, 'rain'), [])
  // Written after all, it isn't there twice.
  checks = setLine(checks, '2026-12-31', 'Fireworks', 300)
  assert.equal(daysToShow(checks, today, '').length, 3)
})

test('the lines are a sheet, oldest first and up to today', () => {
  let checks = setLine([], '2026-12-27', 'Long walk', 100)
  checks = setLine(checks, '2026-12-20', '=1+1', 200)
  checks = setLine(checks, '2026-12-24', 'Snow', 250)
  checks = setLine(checks, '2026-12-28', 'Tomorrow, on a device ahead', 300)
  const sheets = checklistSheets([], checks, [], '2026-12-27')
  assert.deepEqual(
    sheets.map((x) => x.name),
    ['One line a day'],
  )
  assert.deepEqual(sheets[0].rows.slice(1), [
    [{ day: '2026-12-20' }, { text: '=1+1' }],
    [{ day: '2026-12-24' }, { text: 'Snow' }],
    [{ day: '2026-12-27' }, { text: 'Long walk' }],
  ])
  assert.deepEqual(checklistSheets([], [], [], '2026-12-27'), [])
})
