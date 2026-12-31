import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import { isBlock } from '../calendar/shape.ts'
import type { ChecklistItem, DayChecks, TimeBlock } from '../calendar/types.ts'
import {
  emptyAvoid,
  emptyHabits,
  setRestDay,
  toggleCheck,
} from '../checklists/checklist.ts'
import { listStats } from '../checklists/stats.ts'
import {
  KEPT_BLOCKS,
  blockRun,
  keptLists,
  keepsStreak,
  runOn,
  streakWarning,
  streaksAtRisk,
} from './streaks.ts'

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

test('a day moved by itself keeps the streak going where it is now', () => {
  const skipped = { ...gym, skipped: ['2026-12-10'], until: '2026-12-17' }
  const on = (id: string, date: number): TimeBlock => ({
    id,
    title: 'Gym',
    start: new Date(2026, 11, date, 8).toISOString(),
    end: new Date(2026, 11, date, 9).toISOString(),
    standsFor: 'gym',
  })
  const blocks = [skipped, on('a', 11)]
  const run = (day: string, checks: DayChecks[], all = blocks) =>
    blockRun(all[0], checks, day, [], all)
  const checks = did('2026-12-08', '2026-12-11', '2026-12-15')
  assert.equal(run('2026-12-15', checks), 3)
  // Not done on the day it was moved to, that day is missed.
  assert.equal(run('2026-12-15', did('2026-12-08', '2026-12-15')), 1)
  assert.equal(run('2026-12-11', did('2026-12-08')), 1)
  // Done before its first day, or after its last, it counts as well.
  const early = [{ ...skipped, skipped: ['2026-12-01'] }, on('b', -1)]
  assert.equal(run('2026-12-03', did('2026-11-29', '2026-12-03'), early), 2)
  const late = [{ ...skipped, skipped: ['2026-12-17'] }, on('c', 19)]
  const ended = did('2026-12-15', '2026-12-19')
  assert.equal(run('2026-12-19', ended, late), 2)
  assert.equal(run('2027-01-05', ended, late), 2)
  assert.equal(keptLists(late, '2026-12-19')[0].items[0].until, '2026-12-20')
  // Its streak is warned about on the day it is on now.
  const risk = (day: string, all: TimeBlock[]) =>
    streaksAtRisk([], did('2026-12-03', '2026-12-08'), all, day)
  assert.deepEqual(
    risk('2026-12-11', blocks).map((x) => x.run),
    [2],
  )
  assert.deepEqual(risk('2026-12-10', blocks), [])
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

test('streaks at risk are those still open, longest first', () => {
  const habit = (id: string, more: Partial<ChecklistItem> = {}) => ({
    id,
    title: id,
    since: '2026-11-01',
    ...more,
  })
  const lists = [
    {
      ...emptyHabits(),
      items: [
        habit('read'),
        habit('walk'),
        habit('done'),
        habit('once'),
        habit('new'),
        habit('off', { streak: false }),
        habit('other day', { days: [0] }),
        habit('paused', { pauses: [{ from: '2026-12-09' }] }),
        habit('gone', { until: '2026-12-10' }),
      ],
    },
  ]
  let checks = did('2026-12-01', '2026-12-03', '2026-12-08')
  const tick = (id: string, ...days: number[]) => {
    for (const d of days) {
      const day = `2026-12-${String(d).padStart(2, '0')}`
      checks = toggleCheck(checks, 'habits', day, id, 1)
    }
  }
  tick('read', 8, 9)
  tick('walk', 5, 6, 7, 8, 9)
  tick('done', 8, 9, 10)
  tick('once', 9)
  for (const id of ['off', 'other day', 'paused', 'gone']) tick(id, 7, 8, 9)
  // Thursday the 10th, one of the days of the block.
  const at = (day: string, all = lists, blocks = [gym]) =>
    streaksAtRisk(all, checks, blocks, day).map((x) => `${x.title} ${x.run}`)
  assert.deepEqual(at('2026-12-10'), ['walk 5', 'Gym 3', 'read 2'])
  assert.deepEqual(at('2026-12-10', lists, [{ ...gym, streak: undefined }]), [
    'walk 5',
    'read 2',
  ])
  assert.deepEqual(
    at(
      '2026-12-10',
      lists.map((x) => ({ ...x, streak: false })),
    ),
    ['Gym 3'],
  )
  // The day after, what was still open on the 10th is lost.
  assert.deepEqual(at('2026-12-11'), ['done 3'])
  // On a day off nothing can be lost.
  checks = setRestDay(checks, 'habits', '2026-12-10', true, 1)
  assert.deepEqual(at('2026-12-10'), ['Gym 3'])
})

test('goals and things to avoid have no streak to lose', () => {
  const items = [{ id: 'a', title: 'A', since: '2026-12-01' }]
  const goal = {
    id: 'g',
    title: 'Goal',
    kind: 'goal' as const,
    from: '2026-12-01',
    to: '2026-12-31',
    items,
  }
  const checks = ['g', 'avoid'].flatMap((list) =>
    ['2026-12-08', '2026-12-09'].reduce(
      (all, day) => toggleCheck(all, list, day, 'a', 1),
      [] as DayChecks[],
    ),
  )
  const lists = [goal, { ...emptyAvoid(), items }]
  assert.deepEqual(streaksAtRisk(lists, checks, [], '2026-12-10'), [])
})

test('the warning names the longest streaks', () => {
  const some = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ title: `T${i}`, run: 20 - i }))
  assert.deepEqual(streakWarning(some(1)), {
    title: 'Don’t lose your streak',
    body: 'T0: 20 in a row, and still to do today',
  })
  assert.deepEqual(streakWarning(some(2)), {
    title: 'Don’t lose your 2 streaks',
    body: 'T0 (20 in a row), T1 (19 in a row)',
  })
  assert.ok(streakWarning(some(4)).body.endsWith('T3 (17 in a row)'))
  assert.ok(streakWarning(some(7)).body.endsWith('T3 (17 in a row) and 3 more'))
})

test('the time blocks that keep a streak come by name, up to their last day', () => {
  const tea = { ...gym, id: 'tea', title: 'Afternoon tea', until: '2026-12-08' }
  const once = { ...gym, id: 'once', days: undefined }
  const quiet = { ...gym, id: 'quiet', streak: undefined }
  const later = { ...gym, id: 'later', start: '2026-12-15T12:00:00.000Z' }
  const blue = { ...gym, colour: 'blue' }
  assert.equal(keptLists([blue], '2026-12-10')[0].items[0].colour, 'blue')
  const lists = keptLists([gym, once, tea, quiet, later], '2026-12-10')
  assert.deepEqual(
    lists.map((x) => x.title),
    ['Afternoon tea', gym.title],
  )
  assert.equal(lists[0].items[0].until, '2026-12-09')
  assert.ok(!('until' in lists[1].items[0]))
  // What it got to by its last day stays.
  const done = ['2026-12-01', '2026-12-03', '2026-12-08'].map((day) => ({
    id: `${KEPT_BLOCKS}@${day}`,
    checklist: KEPT_BLOCKS,
    day,
    done: ['tea'],
  }))
  assert.equal(blockRun(tea, done, '2026-12-08'), 3)
  assert.equal(blockRun(tea, done, '2026-12-20'), 3)
})
