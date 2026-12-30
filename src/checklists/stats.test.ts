import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setRestDay, toggleCheck } from './checklist.ts'
import {
  dayShare,
  listStats,
  missedCount,
  missedDays,
  overdueGoals,
  shareBefore,
  weekdayShares,
} from './stats.ts'

const list = {
  id: 'every-day',
  title: 'Every day',
  kind: 'forever' as const,
  items: [{ id: 'read', title: 'Read', since: '2026-12-10' }],
}
/** Ticks for `read` on the given days of December. */
const ticked = (...days: number[]) =>
  days.map((d) => ({
    id: `every-day@2026-12-${d}`,
    checklist: 'every-day',
    day: `2026-12-${d}`,
    done: ['read'],
  }))

test('streaks count days in a row, and an open today does not break them', () => {
  // Done 10-12, missed 13, done 14-17, today (18) not done yet.
  const [read] = listStats(
    list,
    ticked(10, 11, 12, 14, 15, 16, 17),
    [],
    '2026-12-18',
    7,
  )
  assert.equal(read.streak, 4)
  assert.equal(read.best, 4)
  // The last 7 days, the 12th to the 18th.
  assert.deepEqual(
    read.days.map((x) => x.result),
    ['done', 'missed', 'done', 'done', 'done', 'done', 'open'],
  )
  assert.equal(read.done, 5)
  assert.equal(read.counted, 6)
})

test('a missed day ends the streak, and days before an item count for nothing', () => {
  const [read] = listStats(
    list,
    ticked(10, 11, 12, 13, 14),
    [],
    '2026-12-16',
    10,
  )
  assert.equal(read.streak, 0)
  assert.equal(read.best, 5)
  // The 7th to the 9th were before it was on the list.
  assert.deepEqual(
    read.days.slice(0, 3).map((x) => x.result),
    [null, null, null],
  )
})

test('missed days list what was left unticked, newest first', () => {
  const missed = missedDays([list], ticked(16), [], '2026-12-18', 3)
  // The 17th was missed, the 16th done, the 15th missed; today isn't over.
  assert.deepEqual(
    missed.map((x) => [x.day, x.missed.map((m) => m.item.id)]),
    [
      ['2026-12-17', ['read']],
      ['2026-12-15', ['read']],
    ],
  )
})

test('a goal past its deadline with steps left is overdue', () => {
  const goal = (to: string, doneOn?: string) => ({
    id: to,
    title: 'Goal',
    kind: 'goal' as const,
    from: '2026-12-01',
    to,
    items: [{ id: 'a', title: 'Step', since: '2026-12-01', doneOn }],
  })
  const lists = [
    goal('2026-12-10'),
    goal('2026-12-11', '2026-12-05'),
    goal('2026-12-31'),
  ]
  assert.deepEqual(
    overdueGoals(lists, '2026-12-18').map((x) => x.id),
    ['2026-12-10'],
  )
  // Read was missed on 6 of the 7 days before the 18th, plus the goal.
  assert.equal(missedCount([list, ...lists], ticked(16), [], '2026-12-18'), 7)
})

test('weekday shares count each weekday of the period on its own', () => {
  // The 14th to the 18th: Monday to Friday. Done Monday, Wednesday and
  // Thursday; Tuesday missed; today, Friday, still open so not counted.
  const shares = weekdayShares(
    listStats(list, ticked(14, 16, 17), [], '2026-12-18', 5),
  )
  assert.deepEqual(
    shares.map((x) => [x.done, x.counted]),
    [
      [1, 1],
      [0, 1],
      [1, 1],
      [1, 1],
      [0, 0],
      [0, 0],
      [0, 0],
    ],
  )
})

test("a day's share counts every daily list, and today only once done", () => {
  const morning = {
    id: 'm',
    title: 'Morning',
    kind: 'forever' as const,
    items: [{ id: 'tea', title: 'Tea', since: '2026-12-10' }],
  }
  const checks = ticked(17)
  assert.deepEqual(
    dayShare([list, morning], checks, [], '2026-12-17', '2026-12-18'),
    { done: 1, counted: 2, open: 0 },
  )
  // Today nothing is done yet, so nothing counts.
  assert.deepEqual(
    dayShare([list, morning], checks, [], '2026-12-18', '2026-12-18'),
    { done: 0, counted: 0, open: 2 },
  )
})

test('the period before counts the days just before the last span', () => {
  // Read is on from Dec 10. With 3 days up to Dec 18, the 3 before are
  // Dec 13 to 15, and two of them were ticked.
  const checks = ticked(13, 15, 17)
  assert.equal(shareBefore([list], checks, [], '2026-12-18', 3), 2 / 3)
  // With 7 days, the 7 before are Dec 5 to 11: only Dec 10 and 11 had Read
  // on the list, and neither was ticked.
  assert.equal(shareBefore([list], checks, [], '2026-12-18', 7), 0)
  assert.equal(shareBefore([list], [], [], '2026-12-12', 7), null)
  // Two lists together: the other one was never done on those 3 days.
  const other = { ...list, id: 'other' }
  assert.equal(shareBefore([list, other], checks, [], '2026-12-18', 3), 2 / 6)
})

test('a day off is neither done nor missed, and keeps the streak', () => {
  let checks = setRestDay(ticked(15, 16), 'every-day', '2026-12-17', true, 1)
  checks = toggleCheck(checks, 'every-day', '2026-12-17', 'other', 2)
  // Ticking something else that day keeps it a day off.
  assert.equal(checks.find((c) => c.day === '2026-12-17')?.rest, true)
  const [read] = listStats(list, checks, [], '2026-12-18', 4)
  assert.deepEqual(
    read.days.map((x) => x.result),
    ['done', 'done', null, 'open'],
  )
  assert.equal(read.streak, 2)
  assert.deepEqual(missedDays([list], checks, [], '2026-12-18', 2), [])
  checks = setRestDay(checks, 'every-day', '2026-12-17', false, 3)
  assert.equal(missedDays([list], checks, [], '2026-12-18', 2).length, 1)
})

test('statistics over years of ticks take moments, not seconds', () => {
  const since = '2021-12-20'
  const lists = ['a', 'b', 'c', 'd'].map((id) => ({
    ...list,
    id,
    items: Array.from({ length: 6 }, (_, j) => ({
      id: `i${j}`,
      title: `I${j}`,
      since,
    })),
  }))
  const checks = lists.flatMap((l) =>
    Array.from({ length: 5 * 365 }, (_, d) => {
      const day = new Date(2026, 11, 20 - d).toLocaleDateString('sv')
      return { id: `${l.id}@${day}`, checklist: l.id, day, done: ['i0'] }
    }),
  )
  const started = performance.now()
  const stats = lists.map((l) => listStats(l, checks, [], '2026-12-20', 90))
  // Five years of ticks took over 20 seconds when every lookup searched them all.
  assert.ok(performance.now() - started < 3000)
  assert.equal(stats[0][0].best, 5 * 365)
  assert.equal(stats[0][1].done, 0)
})

test('runs over twenty years come out right for every item of a list', () => {
  const since = new Date(2026, 11, 20 - 20 * 365).toLocaleDateString('sv')
  const list = {
    id: 'every-day',
    title: 'Every day',
    kind: 'forever' as const,
    items: Array.from({ length: 6 }, (_, j) => ({
      id: `i${j}`,
      title: `I${j}`,
      since,
    })),
  }
  const checks = Array.from({ length: 20 * 365 }, (_, d) => {
    const day = new Date(2026, 11, 20 - d).toLocaleDateString('sv')
    const done = d % 10 === 3 ? ['i0'] : ['i0', 'i1']
    return { id: `every-day@${day}`, checklist: 'every-day', day, done }
  })
  // A day fewer where one was left out, as in Samoa in 2011.
  const days = new Set(checks.map((x) => x.day)).size
  // All six walked through the days together, each keeping its own runs.
  const stats = listStats(list, checks, [], '2026-12-20', 90)
  assert.deepEqual(
    stats.map((x) => [x.best, x.streak]),
    [
      [days, days],
      [9, 3],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ],
  )
})

test('days a habit is not for neither break its streak nor count as missed', () => {
  // Monday, Wednesday and Friday, all done from the 14th to the 23rd.
  const habits = {
    id: 'habits',
    title: 'Habits',
    kind: 'forever' as const,
    items: [{ id: 'gym', title: 'Gym', since: '2026-12-14', days: [0, 2, 4] }],
  }
  const checks = [14, 16, 18, 21, 23].map((d) => ({
    id: `habits@2026-12-${d}`,
    checklist: 'habits',
    day: `2026-12-${d}`,
    done: ['gym'],
  }))
  const [gym] = listStats(habits, checks, [], '2026-12-24', 14)
  assert.equal(gym.streak, 5)
  assert.equal(gym.done, 5)
  assert.equal(gym.counted, 5)
  assert.equal(missedCount([habits], checks, [], '2026-12-24'), 0)
  // Missing one of its own days does both.
  const without = checks.filter((x) => x.day !== '2026-12-21')
  assert.equal(listStats(habits, without, [], '2026-12-24', 14)[0].streak, 1)
  assert.deepEqual(
    missedDays([habits], without, [], '2026-12-24').map((x) => x.day),
    ['2026-12-21'],
  )
  // Done on a Thursday as well, that day counts too.
  const extra = toggleCheck(checks, 'habits', '2026-12-24', 'gym')
  assert.equal(listStats(habits, extra, [], '2026-12-24', 14)[0].streak, 6)
})

test('looking back at a day, the streak is the one of that day', () => {
  // Done 10-12, missed 13, done 14-16. Today is the 18th.
  const upTo = (last: string) => {
    const [read] = listStats(
      list,
      ticked(10, 11, 12, 14, 15, 16),
      [],
      '2026-12-18',
      3,
      last,
    )
    return [read.streak, ...read.days.map((x) => x.result)]
  }
  assert.deepEqual(upTo('2026-12-18'), [0, 'done', 'missed', 'open'])
  // The day itself was missed: nothing is left open in the past.
  assert.deepEqual(upTo('2026-12-13'), [0, 'done', 'done', 'missed'])
  // What was done afterwards doesn't count for it yet.
  assert.deepEqual(upTo('2026-12-12'), [3, 'done', 'done', 'done'])
  assert.deepEqual(upTo('2026-12-10'), [1, null, null, 'done'])
  // Before the item came there is nothing to count.
  assert.deepEqual(upTo('2026-12-08'), [0, null, null, null])
})

test('days on hold keep the streak and are not missed', () => {
  // Done 10-12 and 16-17, on hold from the 13th to the 15th.
  const held = {
    ...list,
    items: [
      {
        ...list.items[0],
        pauses: [{ from: '2026-12-13', until: '2026-12-16' }],
      },
    ],
  }
  const [read] = listStats(
    held,
    ticked(10, 11, 12, 16, 17),
    [],
    '2026-12-17',
    8,
  )
  assert.deepEqual([read.streak, read.done, read.counted], [5, 5, 5])
  assert.equal(missedCount([held], ticked(10, 11, 12, 16), [], '2026-12-17'), 0)
})
