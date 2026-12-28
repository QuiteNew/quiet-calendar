import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setRestDay, toggleCheck } from '../checklists/checklist.ts'
import { setLine } from '../daily/dayLine.ts'
import { setTop } from '../daily/top.ts'
import { setEnergy } from '../energy/energy.ts'
import { daysIn } from './backupSize.ts'

test('days ticked are told apart from days written about', () => {
  assert.deepEqual(daysIn([]), { ticked: 0, written: 0 })
  // Two lists and three other things on one day are still one day of each.
  let checks = toggleCheck([], 'every-day', '2026-12-27', 'read')
  checks = toggleCheck(checks, 'habits', '2026-12-27', 'gym')
  checks = setLine(checks, '2026-12-27', 'Long walk')
  checks = setTop(checks, '2026-12-27', ['Taxes'])
  checks = setEnergy(checks, '2026-12-27', 50)
  assert.deepEqual(daysIn(checks), { ticked: 1, written: 1 })
  checks = setRestDay(checks, 'habits', '2026-12-28', true)
  checks = setEnergy(checks, '2026-12-25', 80)
  assert.deepEqual(daysIn(checks), { ticked: 2, written: 2 })
})

test('a day that was unticked or emptied again is not counted', () => {
  let checks = toggleCheck([], 'habits', '2026-12-27', 'gym')
  checks = toggleCheck(checks, 'habits', '2026-12-27', 'gym')
  checks = setLine(setLine(checks, '2026-12-27', 'Snow'), '2026-12-27', '')
  checks = setEnergy(checks, '2026-12-27', undefined)
  assert.equal(checks.length, 3)
  assert.deepEqual(daysIn(checks), { ticked: 0, written: 0 })
})
