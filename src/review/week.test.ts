import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setFirstWeekday } from '../calendar/dates.ts'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types.ts'
import {
  emptyAvoid,
  emptyEveryDay,
  emptyHabits,
  emptyStreaks,
  setRestDay,
  toggleCheck,
} from '../checklists/checklist.ts'
import { setLine } from '../daily/dayLine.ts'
import { setTop, TOP } from '../daily/top.ts'
import { setEnergy } from '../energy/energy.ts'
import { withFreeMiss } from '../streaks/freeMiss.ts'
import { KEPT_BLOCKS } from '../streaks/streaks.ts'
import { weekOf, weekReview, weekToReview, weeksAfter } from './week.ts'

const day = (d: number) => `2026-12-${String(d).padStart(2, '0')}`
const tick = (
  checks: DayChecks[],
  list: string,
  item: string,
  days: number[],
) => days.reduce((all, d) => toggleCheck(all, list, day(d), item, 1), checks)
const item = (id: string, since = day(1), more = {}) => ({
  id,
  title: id,
  since,
  ...more,
})
/** Tuesdays and Thursdays from the 1st of December 2026, a Tuesday. */
const gym: TimeBlock = {
  id: 'gym',
  title: 'Gym',
  start: new Date(2026, 11, 1, 19).toISOString(),
  end: new Date(2026, 11, 1, 20).toISOString(),
  days: [1, 3],
  streak: true,
}

test('a week starts on the day this device starts them on', (t) => {
  t.after(() => setFirstWeekday(0))
  // The 20th is a Sunday.
  assert.deepEqual(weekOf(day(20)), [14, 15, 16, 17, 18, 19, 20].map(day))
  setFirstWeekday(6)
  assert.deepEqual(weekOf(day(20)), [20, 21, 22, 23, 24, 25, 26].map(day))
  assert.equal(weekOf('2026-12-31')[6], '2027-01-02')
  assert.equal(weeksAfter(day(20), -1), day(13))
  assert.equal(weeksAfter(day(28), 1), '2027-01-04')
})

test('a week is looked back on as it ends and on the day after', (t) => {
  t.after(() => setFirstWeekday(0))
  // From Saturday the 19th to Tuesday the 22nd.
  const all = () => [19, 20, 21, 22].map((d) => weekToReview(day(d)))
  assert.deepEqual(all(), [undefined, day(20), day(14), undefined])
  setFirstWeekday(6)
  assert.deepEqual(all(), [day(19), day(13), undefined, undefined])
})

test('a week sums up its days and compares to the one before', () => {
  const lists: Checklist[] = [
    { ...emptyEveryDay(), items: [item('dishes')] },
    { ...emptyHabits(), items: [item('read'), item('walk', day(16))] },
  ]
  let checks = tick([], 'habits', 'read', [7, 8, 14, 15, 16, 18, 19, 20])
  checks = tick(checks, 'habits', 'walk', [16, 17])
  checks = tick(checks, 'every-day', 'dishes', [14, 15, 16, 17, 18, 19, 20])
  const week = weekReview(lists, checks, [], day(17), day(24))
  assert.deepEqual(
    week.days.map((x) => [x.day, x.done, x.counted]),
    [
      [day(14), 2, 2],
      [day(15), 2, 2],
      [day(16), 3, 3],
      [day(17), 2, 3],
      [day(18), 2, 3],
      [day(19), 2, 3],
      [day(20), 2, 3],
    ],
  )
  assert.deepEqual(week.total, { done: 15, counted: 19 })
  assert.deepEqual(week.before, { done: 2, counted: 14 })
  // Habits come first, as on the tab.
  assert.deepEqual(
    week.groups.map((x) => [x.title, x.items.map((y) => y.done)]),
    [
      ['Habits', [6, 2]],
      ['Every day', [7]],
    ],
  )
  const [read, walk] = week.groups[0].items
  // The streak is the one at the end of that week, not the one of today.
  assert.deepEqual([read.streak, walk.streak], [3, 0])
  assert.deepEqual([walk.done, walk.counted], [2, 5])
  assert.equal(walk.days[0].result, null)
  // Nothing was on any list the week before the first.
  const first = weekReview(lists, checks, [], day(3), day(24))
  assert.equal(first.before, undefined)
})

test('the week that is on leaves out what is still open', () => {
  const lists = [{ ...emptyHabits(), items: [item('read'), item('walk')] }]
  const checks = tick([], 'habits', 'read', [14, 15, 16])
  const week = weekReview(lists, checks, [], day(18), day(16))
  // Reading three times, and walking missed twice.
  assert.deepEqual(week.total, { done: 3, counted: 5 })
  // But the bar of today is one of two.
  assert.deepEqual(week.days[2], { day: day(16), done: 1, counted: 2 })
  assert.deepEqual(week.days[3], { day: day(17), done: 0, counted: 0 })
  assert.equal(week.groups[0].items[1].days[2].result, 'open')
  assert.equal(week.groups[0].items[1].days[3].result, null)
  // One still to come has nothing.
  const next = weekReview(lists, checks, [], day(23), day(16))
  assert.deepEqual(next.total, { done: 0, counted: 0 })
  assert.deepEqual(next.groups, [])
})

test('only what was for one of its days is on a week', () => {
  const lists: Checklist[] = [
    {
      ...emptyHabits(),
      items: [
        item('gone', day(1), { until: day(14) }),
        item('went', day(1), { until: day(16) }),
        item('later', day(21)),
        item('paused', day(1), { pauses: [{ from: day(10) }] }),
      ],
    },
    {
      id: 'exams',
      title: 'Exams',
      kind: 'period',
      from: day(1),
      to: day(12),
      items: [item('study')],
    },
    { ...emptyAvoid(), items: [item('sugar')] },
  ]
  const checks = tick([], 'habits', 'went', [14])
  const week = weekReview(lists, checks, [], day(14), day(24))
  assert.deepEqual(
    week.groups.flatMap((x) => x.items.map((y) => y.item.id)),
    ['went'],
  )
  assert.deepEqual(week.total, { done: 1, counted: 2 })
})

test('time blocks that keep a streak are on it too', () => {
  const checks = tick([], KEPT_BLOCKS, 'gym', [8, 10, 15])
  const other = { ...gym, id: 'other', streak: undefined }
  const week = weekReview([], checks, [gym, other], day(14), day(24))
  assert.equal(week.groups.length, 1)
  const { title, items } = week.groups[0]
  assert.equal(title, 'Time blocks')
  assert.deepEqual(
    items.map((x) => [x.item.title, x.done, x.counted, x.streak]),
    [['Gym', 1, 2, 0]],
  )
  assert.deepEqual(week.total, { done: 1, counted: 2 })
  assert.deepEqual(week.before, { done: 2, counted: 2 })
})

test('a free miss and a day off show on their week', () => {
  const streaks = withFreeMiss(emptyStreaks(), true, day(1))
  const lists = [{ ...emptyHabits(), items: [item('read')] }, streaks]
  let checks = tick(
    [],
    'habits',
    'read',
    [...Array(20).keys()].map((x) => x + 1),
  )
  checks = tick(checks, 'habits', 'read', [16, 18])
  checks = setRestDay(checks, 'habits', day(16), true, 1)
  const week = weekReview(lists, checks, [], day(14), day(24))
  const [read] = week.groups[0].items
  assert.equal(read.streak, 18)
  assert.deepEqual(week.total, { done: 5, counted: 6 })
  assert.deepEqual(
    read.days.map((x) => (x.free ? 'free' : x.result)),
    ['done', 'done', null, 'done', 'free', 'done', 'done'],
  )
  const off = [{ ...lists[0], streak: false }, streaks]
  assert.equal(
    weekReview(off, checks, [], day(14), day(24)).groups[0].items[0].streak,
    0,
  )
})

test('steps of goals are on the week they were done in', () => {
  const goal: Checklist = {
    id: 'move',
    title: 'Move house',
    kind: 'goal',
    from: day(1),
    to: day(31),
    items: [
      item('keys', day(1), { doneOn: day(20) }),
      item('pack', day(1), { doneOn: day(14) }),
      item('clean', day(1), { doneOn: day(13) }),
      item('paint'),
    ],
  }
  const week = weekReview([goal], [], [], day(17), day(24))
  assert.deepEqual(week.steps, [
    { id: 'pack', day: day(14), title: 'pack', goal: 'Move house' },
    { id: 'keys', day: day(20), title: 'keys', goal: 'Move house' },
  ])
  // They aren't counted among the days.
  assert.deepEqual(week.total, { done: 0, counted: 0 })
  assert.deepEqual(week.groups, [])
})

test('what was written down about its days is on the week', () => {
  let checks = setLine([], day(13), 'The Sunday before', 1)
  checks = setLine(checks, day(14), 'Snow', 1)
  checks = setLine(checks, day(21), 'The Monday after', 1)
  checks = setTop(checks, day(16), ['Invoice', 'Bank'], 1)
  checks = toggleCheck(checks, TOP, day(16), '2', 1)
  // Only its energy was set.
  checks = setEnergy(checks, day(18), 40, 1)
  const { notes } = weekReview([], checks, [], day(17), day(24))
  assert.deepEqual(notes, [
    { day: day(14), line: 'Snow', top: [] },
    {
      day: day(16),
      line: '',
      top: [
        { id: '1', text: 'Invoice', done: false },
        { id: '2', text: 'Bank', done: true },
      ],
    },
  ])
})

test('the energy of a week is the one of the days it was set on', () => {
  let checks: DayChecks[] = []
  for (const [d, level] of [
    [8, 20],
    [14, 40],
    [16, 80],
    [21, 100],
  ]) {
    checks = setEnergy(checks, day(d), level, 1)
  }
  const none = undefined
  const energyOf = (d: number) =>
    weekReview([], checks, [], day(d), day(24)).energy
  assert.deepEqual(energyOf(15), {
    levels: [40, none, 80, none, none, none, none],
    average: 60,
    before: 20,
  })
  assert.equal(energyOf(9)?.before, undefined)
  assert.equal(energyOf(30), undefined)
})

test('rewards are on the week they were taken in', () => {
  const reward = (id: string, taken?: string) => ({
    id,
    at: 5,
    text: `Reward ${id}`,
    since: day(1),
    ...(taken ? { taken } : {}),
  })
  const read = item('read', day(1), {
    rewards: [reward('a', day(20)), reward('b', day(13)), reward('c')],
  })
  const smoke = item('smoke', day(1), { rewards: [reward('d', day(14))] })
  const lists = [
    { ...emptyHabits(), items: [read] },
    { ...emptyAvoid(), items: [smoke] },
  ]
  const block = { ...gym, rewards: [reward('e', day(17))] }
  const { rewards } = weekReview(lists, [], [block], day(16), day(24))
  assert.deepEqual(
    rewards.map((x) => [x.id, x.day, x.title, x.text]),
    [
      ['d', day(14), 'smoke', 'Reward d'],
      ['e', day(17), 'Gym', 'Reward e'],
      ['a', day(20), 'read', 'Reward a'],
    ],
  )
})

test('things to avoid say on which days they happened', () => {
  const lists = [
    {
      ...emptyAvoid(),
      items: [
        item('sugar'),
        item('coffee', day(17)),
        item('later', day(21)),
        item('gone', day(1), { until: day(14) }),
      ],
    },
  ]
  const checks = tick([], 'avoid', 'sugar', [13, 15, 18])
  const at = (d: number, today: number) =>
    weekReview(lists, checks, [], day(d), day(today)).avoided.map((x) => [
      x.title,
      x.days
        .map((y) => (y.days === undefined ? '-' : y.happened ? 'x' : 'o'))
        .join(''),
    ])
  assert.deepEqual(at(16, 24), [
    ['sugar', 'oxooxoo'],
    ['coffee', '---oooo'],
  ])
  // As far as the week has come.
  assert.deepEqual(at(16, 17), [
    ['sugar', 'oxoo---'],
    ['coffee', '---o---'],
  ])
  assert.deepEqual(at(23, 17), [])
})
