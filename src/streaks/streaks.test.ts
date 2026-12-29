import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import { isBlock } from '../calendar/shape.ts'
import type { ChecklistItem, DayChecks, TimeBlock } from '../calendar/types.ts'
import {
  emptyHabits,
  setRestDay,
  toggleCheck,
} from '../checklists/checklist.ts'
import { listStats } from '../checklists/stats.ts'
import { KEPT_BLOCKS, blockRun, keepsStreak, runOn } from './streaks.ts'

/** Tuesdays and Thursdays from the 1st of December 2026, a Tuesday. */
const gym: TimeBlock = {
  id: 'gym',
  title: 'Gym',
  start: new Date(2026, 11, 1, 19).toISOString(),
  end: new Date(2026, 11, 1, 20).toISOString(),
  days: [1, 3],
  streak: true,
}
const did = (...days: string[]) =>
  days.reduce(
    (checks, day) => toggleCheck(checks, KEPT_BLOCKS, day, 'gym', 1),
    [] as DayChecks[],
  )

test('a time block counts the times in a row it was done', () => {
  assert.ok(isBlock(gym))
  assert.ok(!isBlock({ ...gym, streak: 'yes' }))
  const checks = did('2026-12-01', '2026-12-08', '2026-12-10', '2026-12-15')
  // The 3rd was missed.
  assert.equal(blockRun(gym, checks, '2026-12-15'), 3)
  // The days between are not its days, and today is still open.
  assert.equal(blockRun(gym, checks, '2026-12-16'), 3)
  assert.equal(blockRun(gym, checks, '2026-12-17'), 3)
  assert.equal(blockRun(gym, checks, '2026-12-18'), 0)
  assert.equal(blockRun(gym, checks, '2026-12-01'), 1)
  assert.equal(blockRun(gym, checks, '2026-11-30'), 0)
})

test('a day it is skipped does not end the streak', () => {
  const checks = did('2026-12-08', '2026-12-10', '2026-12-17')
  assert.equal(blockRun(gym, checks, '2026-12-17'), 1)
  const skipped = { ...gym, skipped: ['2026-12-15'] }
  assert.equal(blockRun(skipped, checks, '2026-12-17'), 3)
})

test('only a repeating block keeps a streak', () => {
  assert.ok(keepsStreak(gym))
  assert.ok(!keepsStreak({ ...gym, streak: undefined }))
  assert.ok(!keepsStreak({ ...gym, days: undefined }))
  assert.ok(keepsStreak({ ...gym, days: undefined, every: 'month' }))
})

test('a streak is the one the statistics have', () => {
  let s = 7
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), s | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  for (let round = 0; round < 60; round++) {
    const habit: ChecklistItem = {
      id: 'h',
      title: 'Read',
      since: '2026-11-01',
      ...(rand() < 0.5 ? { days: [0, 2, 4] } : {}),
      ...(rand() < 0.4
        ? { pauses: [{ from: '2026-11-20', until: '2026-11-25' }] }
        : {}),
    }
    const list = { ...emptyHabits(), items: [habit] }
    let checks: DayChecks[] = []
    for (let i = 0; i < 60; i++) {
      const day = dayKey(addDays(fromDayKey('2026-11-01'), i))
      if (rand() < 0.85) checks = toggleCheck(checks, 'habits', day, 'h', 1)
      else if (rand() < 0.4) checks = setRestDay(checks, 'habits', day, true, 1)
    }
    for (const day of ['2026-11-01', '2026-11-22', '2026-12-05']) {
      const [stats] = listStats(list, checks, [], day, 7)
      const run = runOn(list, habit, checks, [], day)
      assert.equal(run, stats.streak, `round ${round}, ${day}`)
    }
  }
})
