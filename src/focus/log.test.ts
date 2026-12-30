import assert from 'node:assert/strict'
import { test } from 'node:test'
import { daysIn } from '../calendar/backupSize.ts'
import { isChecks } from '../calendar/shape.ts'
import { toggleCheck } from '../checklists/checklist.ts'
import { mergeChecks } from '../checklists/mergeChecks.ts'
import { setEnergy } from '../energy/energy.ts'
import { weekReview } from '../review/week.ts'
import { firstFocusDay, focusStats, focusedOn, noteFocused } from './log.ts'

const day = '2026-12-30'

test('the stretches of a day add up, each once', () => {
  assert.equal(focusedOn([], day), 0)
  assert.equal(firstFocusDay([]), undefined)
  let checks = noteFocused([], day, 'a', 25, 100)
  checks = noteFocused(checks, day, 'b', 12, 200)
  checks = noteFocused(checks, day, 'a', 25, 300)
  assert.equal(focusedOn(checks, day), 37)
  assert.equal(focusedOn(checks, '2026-12-29'), 0)
  assert.equal(firstFocusDay(checks), day)
  const earlier = noteFocused(checks, '2026-12-28', 'c', 5)
  assert.equal(firstFocusDay(earlier), '2026-12-28')
  assert.ok(checks.every(isChecks))
  // The day's other records are not focus.
  const others = setEnergy(toggleCheck([], 'habits', day, 'gym'), day, 80)
  assert.equal(focusedOn(others, day), 0)
  assert.equal(firstFocusDay(others), undefined)
  assert.deepEqual(daysIn(checks), { ticked: 0, written: 1 })
})

test('what two devices focused adds up when they sync', () => {
  const [both] = noteFocused([], day, 'a', 25, 100)
  const [phone] = noteFocused([both], day, 'b', 10, 200)
  const [desk] = noteFocused(
    noteFocused([both], day, 'c', 50, 150),
    day,
    'd',
    5,
    300,
  )
  for (const merged of [mergeChecks(phone, desk), mergeChecks(desk, phone)]) {
    assert.equal(focusedOn([merged], day), 90)
  }
})

test('the minutes of some days are compared to as many before', () => {
  let checks = noteFocused([], '2026-12-30', 'a', 25)
  checks = noteFocused(checks, '2026-12-24', 'b', 50)
  checks = noteFocused(checks, '2026-12-23', 'c', 10)
  checks = noteFocused(checks, '2026-12-31', 'd', 99)
  const week = focusStats(checks, day, 7)
  assert.deepEqual([week.total, week.on, week.before], [75, 2, 10])
  assert.deepEqual(
    [week.days[0], week.days[6]],
    [
      { day: '2026-12-24', minutes: 50 },
      { day: '2026-12-30', minutes: 25 },
    ],
  )
  const month = focusStats(checks, day, 30)
  assert.deepEqual([month.total, month.on], [85, 3])
  assert.ok(!('before' in month))
})

test('a week to look back on has its minutes, if there were any', () => {
  const review = (checks = noteFocused([], day, 'a', 25)) =>
    weekReview([], checks, [], day, day).focus
  assert.equal(review()?.total, 25)
  assert.equal(review()?.minutes.length, 7)
  assert.equal(review()?.minutes.filter((x) => x > 0).length, 1)
  assert.equal(review([]), undefined)
  assert.equal(review(noteFocused([], '2026-12-15', 'a', 25)), undefined)
})
