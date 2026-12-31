import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, dayKey, startOfDay } from '../calendar/dates.ts'
import { isChecklist } from '../calendar/shape.ts'
import type { DayChecks, TimeBlock } from '../calendar/types.ts'
import {
  HABITS,
  amountOn,
  blockOn,
  blockProgress,
  doneOn,
  emptyAvoid,
  emptyEveryDay,
  emptyHabits,
  emptyList,
  emptyLine,
  emptyStreaks,
  firstDayFor,
  habitsResting,
  isActiveOn,
  isDone,
  isDue,
  isRestDay,
  itemsOn,
  listsOn,
  listsToTick,
  pauseAhead,
  removeItem,
  setAmount,
  setDone,
  setRestDay,
  toggleCheck,
  toggleGoalItem,
  withRule,
  withPause,
} from './checklist.ts'

const list = {
  ...emptyEveryDay(),
  items: [
    { id: 'read', title: 'Read', since: '2026-12-10' },
    { id: 'walk', title: 'Walk', since: '2026-12-18' },
    { id: 'old', title: 'Old', since: '2026-12-01', until: '2026-12-15' },
  ],
}

test('a day lists the items added by then and not yet taken off', () => {
  const titles = (day: string) => itemsOn(list, day, []).map((x) => x.id)
  assert.deepEqual(titles('2026-12-14'), ['read', 'old'])
  assert.deepEqual(titles('2026-12-15'), ['read'])
  assert.deepEqual(titles('2026-12-18'), ['read', 'walk'])
})

test('ticking twice unticks, and other days stay as they were', () => {
  let checks = toggleCheck([], 'every-day', '2026-12-18', 'read', 1)
  checks = toggleCheck(checks, 'every-day', '2026-12-17', 'read', 2)
  checks = toggleCheck(checks, 'every-day', '2026-12-18', 'walk', 3)
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-18'), ['read', 'walk'])
  checks = toggleCheck(checks, 'every-day', '2026-12-18', 'read', 4)
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-18'), ['walk'])
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-17'), ['read'])
  assert.equal(checks.length, 2)
})

test('removing keeps an item on earlier days, or drops a new one', () => {
  const after = removeItem(list, 'read', '2026-12-18')
  assert.equal(after.items.find((x) => x.id === 'read')?.until, '2026-12-18')
  const gone = removeItem(list, 'walk', '2026-12-18')
  assert.equal(
    gone.items.find((x) => x.id === 'walk'),
    undefined,
  )
})

test('a period runs from its first to its last day, both included', () => {
  const december = {
    id: 'dec',
    title: 'December',
    kind: 'period' as const,
    from: '2026-12-01',
    to: '2026-12-31',
    items: [],
  }
  assert.equal(isActiveOn(december, '2026-11-30'), false)
  assert.equal(isActiveOn(december, '2026-12-01'), true)
  assert.equal(isActiveOn(december, '2026-12-31'), true)
  assert.equal(isActiveOn(december, '2027-01-01'), false)
  // Items added mid-period count from its first day.
  assert.equal(firstDayFor(december, '2026-12-18'), '2026-12-01')
  assert.equal(firstDayFor(list, '2026-12-18'), '2026-12-18')
})

test('a day lists Every day first, then forever lists, then periods', () => {
  const period = (id: string, to: string) => ({
    id,
    title: id,
    kind: 'period' as const,
    from: '2026-12-01',
    to,
    items: [],
  })
  const lists = [
    period('long', '2027-03-01'),
    period('short', '2026-12-24'),
    period('over', '2026-12-10'),
    { ...emptyEveryDay(), id: 'morning', title: 'Morning' },
  ]
  assert.deepEqual(
    listsOn(lists, '2026-12-18').map((x) => x.id),
    ['every-day', 'morning', 'short', 'long'],
  )
})

test('a goal item is done from the day it was ticked on', () => {
  const goal = {
    id: 'exam',
    title: 'Pass the exam',
    kind: 'goal' as const,
    from: '2026-12-10',
    to: '2026-12-31',
    items: [{ id: 'book', title: 'Book the exam', since: '2026-12-10' }],
  }
  const ticked = toggleGoalItem(goal, 'book', '2026-12-18')
  const item = ticked.items[0]
  assert.equal(isDone(ticked, [], item, '2026-12-17'), false)
  assert.equal(isDone(ticked, [], item, '2026-12-18'), true)
  assert.equal(isDone(ticked, [], item, '2026-12-30'), true)
  const unticked = toggleGoalItem(ticked, 'book', '2026-12-20')
  assert.equal(unticked.items[0].doneOn, undefined)
})

test('a list for a time block shows on the days the block starts', () => {
  // Tuesdays and Thursdays 22:00 to 23:30, from Tuesday 15 December.
  const gym = {
    id: 'gym',
    title: 'Gym',
    start: new Date(2026, 11, 15, 22).toISOString(),
    end: new Date(2026, 11, 15, 23, 30).toISOString(),
    days: [1, 3] as (1 | 3)[],
  }
  const kit = {
    id: 'kit',
    title: 'Gym kit',
    kind: 'block' as const,
    block: 'gym',
    items: [],
  }
  assert.equal(isActiveOn(kit, '2026-12-17', [gym]), true)
  assert.equal(isActiveOn(kit, '2026-12-18', [gym]), false)
  assert.equal(blockOn(kit, '2026-12-22', [gym])?.start.getHours(), 22)
  // With its block deleted, the list still shows so it can be dealt with.
  assert.equal(isActiveOn(kit, '2026-12-18', []), true)
})

test('a list goes along when one day of its time block is changed', () => {
  const gym = {
    id: 'gym',
    title: 'Gym',
    start: new Date(2026, 11, 15, 19).toISOString(),
    end: new Date(2026, 11, 15, 20).toISOString(),
    days: [1, 3] as (1 | 3)[],
    skipped: ['2026-12-17'],
  }
  const moved = {
    id: 'new',
    title: 'Gym with Ana',
    start: new Date(2026, 11, 18, 8).toISOString(),
    end: new Date(2026, 11, 18, 9).toISOString(),
    standsFor: 'gym',
  }
  const kit = {
    id: 'kit',
    title: 'Gym kit',
    kind: 'block' as const,
    block: 'gym',
    items: [],
  }
  const on = (day: string, blocks: TimeBlock[]) => [
    isActiveOn(kit, day, blocks),
    blockOn(kit, day, blocks)?.start.getHours(),
  ]
  assert.deepEqual(on('2026-12-17', [gym, moved]), [false, undefined])
  assert.deepEqual(on('2026-12-18', [gym, moved]), [true, 8])
  assert.deepEqual(on('2026-12-22', [gym, moved]), [true, 19])
  assert.deepEqual(on('2026-12-18', [gym]), [false, undefined])
  // One in place of another block has nothing to do with it.
  const other = { ...moved, standsFor: 'tea' }
  assert.deepEqual(on('2026-12-18', [gym, other]), [false, undefined])
})

test("a time block's lists say how far they have got that day", () => {
  const kit = {
    id: 'kit',
    title: 'Gym kit',
    kind: 'block' as const,
    block: 'gym',
    items: [
      { id: 'shoes', title: 'Shoes', since: '2026-12-01' },
      { id: 'towel', title: 'Towel', since: '2026-12-01' },
    ],
  }
  const checks = toggleCheck([], 'kit', '2026-12-17', 'towel', 1)
  assert.deepEqual(
    blockProgress([kit, list], checks, 'gym', '2026-12-17', []).map((x) => [
      x.list.id,
      x.done,
      x.total,
    ]),
    [['kit', 1, 2]],
  )
  assert.deepEqual(blockProgress([kit], checks, 'other', '2026-12-17', []), [])
})

test('setDone replaces what was ticked on that day only', () => {
  let checks = toggleCheck([], 'every-day', '2026-12-18', 'read', 1)
  checks = toggleCheck(checks, 'every-day', '2026-12-17', 'read', 2)
  checks = setDone(checks, 'every-day', '2026-12-18', ['read', 'walk'], 3)
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-18'), ['read', 'walk'])
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-17'), ['read'])
  checks = setDone(checks, 'every-day', '2026-12-18', [], 4)
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-18'), [])
  assert.equal(checks.length, 2)
})

test('each change is seen by the next lookup', () => {
  let checks = setDone([], list.id, '2026-12-18', ['read'], 1)
  assert.deepEqual(doneOn(checks, list.id, '2026-12-18'), ['read'])
  checks = toggleCheck(checks, list.id, '2026-12-18', 'walk', 2)
  assert.deepEqual(doneOn(checks, list.id, '2026-12-18'), ['read', 'walk'])
  assert.equal(isRestDay(checks, list.id, '2026-12-18'), false)
  checks = setRestDay(checks, list.id, '2026-12-18', true, 3)
  assert.equal(isRestDay(checks, list.id, '2026-12-18'), true)
  checks = setDone(checks, list.id, '2026-12-18', [], 4)
  assert.deepEqual(doneOn(checks, list.id, '2026-12-18'), [])
  assert.deepEqual(doneOn(checks, list.id, '2026-12-17'), [])
})

test('a counted habit is done once its goal is reached', () => {
  const water = {
    id: 'water',
    title: 'Water',
    since: '2026-12-01',
    track: { as: 'glass' as const, goal: 8, unit: 'glasses' },
  }
  const list = { ...emptyList(HABITS)!, items: [water] }
  const day = '2026-12-24'
  const done = (checks: DayChecks[]) => isDone(list, checks, water, day)

  let checks = setAmount([], water, day, 5, 1)
  assert.deepEqual([amountOn(checks, water, day), done(checks)], [5, false])
  assert.equal(amountOn(checks, water, '2026-12-23'), 0)
  checks = setAmount(checks, water, day, 8, 2)
  assert.deepEqual([amountOn(checks, water, day), done(checks)], [8, true])
  // Past the goal and below nothing stop there.
  assert.equal(amountOn(setAmount(checks, water, day, 12), water, day), 8)
  checks = setAmount(checks, water, day, -3, 3)
  assert.deepEqual([amountOn(checks, water, day), done(checks)], [0, false])
  assert.equal(checks.length, 1)
  assert.equal(checks[0].amounts, undefined)
})

test('a counted habit ticked as a whole, or on a day off, keeps in step', () => {
  const pages = {
    id: 'pages',
    title: 'Reading',
    since: '2026-12-01',
    track: { as: 'bar' as const, goal: 10 },
  }
  const other = { ...pages, id: 'other' }
  const day = '2026-12-24'
  let checks = setAmount([], pages, day, 4, 1)
  checks = setAmount(checks, other, day, 7, 2)
  // Ticked in Missed: all of it was done.
  checks = toggleCheck(checks, HABITS, day, 'pages', 3)
  assert.equal(amountOn(checks, pages, day), 10)
  // Unticked again: none of it, and not the 4 from before.
  checks = toggleCheck(checks, HABITS, day, 'pages', 4)
  assert.equal(amountOn(checks, pages, day), 0)
  assert.equal(amountOn(checks, other, day), 7)
  checks = setRestDay(checks, HABITS, day, true, 5)
  assert.equal(amountOn(checks, other, day), 7)
  assert.ok(isRestDay(checks, HABITS, day))
  // Done on a day with a lower goal stays done when the goal goes up.
  checks = setAmount(checks, pages, day, 10, 6)
  const harder = { ...pages, track: { ...pages.track, goal: 20 } }
  assert.equal(amountOn(checks, harder, day), 20)
  assert.ok(doneOn(checks, HABITS, day).includes('pages'))
})

test('habits come first where lists are shown together', () => {
  const lists = [
    { ...emptyEveryDay(), id: 'a', title: 'A' },
    emptyEveryDay(),
    emptyList(HABITS)!,
  ]
  assert.deepEqual(
    listsOn(lists, '2026-12-24').map((x) => x.id),
    [HABITS, 'every-day', 'a'],
  )
})

const isSame = (a: number[] = [], b: number[]) => {
  const all = (x: number[]) => [...(x.length ? x : [0, 1, 2, 3, 4, 5, 6])]
  return all(a).sort().join() === all(b).sort().join()
}

// December 2026: the 21st is a Monday, the 24th a Thursday.
const gym = {
  id: 'gym',
  title: 'Gym',
  since: '2026-12-01',
  days: [0, 2, 4],
}
const dueIn = (item: Parameters<typeof isDue>[0], from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((d) =>
    isDue(item, `2026-12-${String(d).padStart(2, '0')}`),
  )

test('a habit for some weekdays is only on the list on those', () => {
  const list = { ...emptyList(HABITS)!, items: [gym] }
  assert.deepEqual(dueIn(gym, 20, 27), [21, 23, 25])
  const on = (day: string, checks: DayChecks[] = []) =>
    itemsOn(list, day, checks).length
  assert.equal(on('2026-12-23'), 1)
  assert.equal(on('2026-12-24'), 0)
  assert.equal(habitsResting(list, '2026-12-24', []).length, 1)
  assert.equal(habitsResting(list, '2026-12-23', []).length, 0)
  // Before it was added it is neither.
  assert.equal(habitsResting(list, '2026-11-24', []).length, 0)
  // Done on another day all the same, it counts.
  const extra = toggleCheck([], HABITS, '2026-12-24', 'gym')
  assert.equal(on('2026-12-24', extra), 1)
  assert.equal(habitsResting(list, '2026-12-24', extra).length, 0)
  // No days picked can't mean never.
  assert.equal(dueIn({ ...gym, days: [] }, 21, 27).length, 7)
})

test('days gone by keep the weekdays a habit had then', () => {
  const daily = withRule(gym, { days: undefined }, '2026-12-24')
  assert.deepEqual(dueIn(daily, 14, 27), [14, 16, 18, 21, 23, 24, 25, 26, 27])
  // Changed again the same day, only the last choice holds.
  const weekend = withRule(daily, { days: [5, 6] }, '2026-12-24')
  assert.deepEqual(dueIn(weekend, 21, 27), [21, 23, 26, 27])
  assert.equal(weekend.earlier!.length, 1)
  // Put back the same day, it is as if nothing was changed.
  assert.deepEqual(withRule(daily, { days: [4, 2, 0] }, '2026-12-24'), {
    ...gym,
    days: [4, 2, 0],
  })
  // Changed again later, each stretch keeps its own.
  const later = withRule(weekend, { days: [1] }, '2026-12-27')
  assert.deepEqual(dueIn(later, 21, 31), [21, 23, 26, 29])
  // Changed from a day before both, everything after it is new.
  const back = withRule(later, { days: [3] }, '2026-12-22')
  assert.deepEqual(dueIn(back, 14, 31), [14, 16, 18, 21, 24, 31])
  // Nothing went before a habit new that day.
  assert.equal(
    withRule({ ...gym, since: '2026-12-24' }, { days: [1] }, '2026-12-24')
      .earlier,
    undefined,
  )
  // Every day until then, and only some days after.
  const fewer = withRule(
    { ...gym, days: undefined },
    { days: [0, 2, 4] },
    '2026-12-24',
  )
  assert.deepEqual(dueIn(fewer, 21, 31), [21, 22, 23, 25, 28, 30])
  // All seven is the same as every day.
  const every = { ...gym, days: undefined }
  assert.equal(
    withRule(every, { days: [0, 1, 2, 3, 4, 5, 6] }, '2026-12-24'),
    every,
  )
})

test('changing weekdays at random always keeps the days before', () => {
  let seed = 7
  const random = (n: number) => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n)
  }
  const day = (n: number) => dayKey(new Date(2026, 9, 1 + n))
  for (let run = 0; run < 300; run++) {
    let habit = { ...gym, since: day(3) } as Parameters<typeof withRule>[0]
    let expected = Array.from({ length: 60 }, (_, n) => isDue(habit, day(n)))
    for (let change = 0; change < 6; change++) {
      const from = 3 + random(57)
      const days = [0, 1, 2, 3, 4, 5, 6].filter(() => random(2))
      const same = isSame(habit.days, days)
      habit = withRule(habit, { days }, day(from))
      if (same) continue
      expected = expected.map((was, n) =>
        n < from ? was : isDue({ ...gym, days }, day(n)),
      )
      assert.deepEqual(
        expected.map((_, n) => isDue(habit, day(n))).slice(3),
        expected.slice(3),
      )
    }
  }
})

test('a habit on hold is not due, and other days stay as they were', () => {
  const daily = { ...gym, days: undefined, since: '2026-12-01' }
  const held = (item: Parameters<typeof isDue>[0]) =>
    Array.from({ length: 31 }, (_, i) => i + 1).filter(
      (d) => !isDue(item, `2026-12-${String(d).padStart(2, '0')}`),
    )
  const days = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const ill = withPause(
    daily,
    { from: '2026-12-10', until: '2026-12-13' },
    '2026-12-11',
  )
  assert.deepEqual(held(ill), [10, 11, 12])
  // Until further notice, on top of the pause already over.
  const away = withPause(ill, { from: '2026-12-20' }, '2026-12-20')
  assert.deepEqual(held(away), [10, 11, 12, ...days(20, 31)])
  assert.equal(pauseAhead(away, '2026-12-25')?.from, '2026-12-20')
  // Switched back on the 25th: that day counts again, those before don't.
  const back = withPause(away, undefined, '2026-12-25')
  assert.deepEqual(held(back), [10, 11, 12, ...days(20, 24)])
  assert.equal(pauseAhead(back, '2026-12-25'), undefined)
  // Set for later or begun today and thought better of, nothing is left.
  for (const from of ['2026-12-20', '2026-12-28']) {
    const planned = withPause(daily, { from }, '2026-12-20')
    assert.equal(withPause(planned, undefined, '2026-12-20').pauses, undefined)
  }
  // Another date replaces the pause it is on.
  const longer = withPause(
    away,
    { from: '2026-12-18', until: '2026-12-30' },
    '2026-12-25',
  )
  assert.deepEqual(held(longer), [10, 11, 12, ...days(18, 29)])
  const list = { ...emptyList(HABITS)!, items: [ill] }
  assert.deepEqual(itemsOn(list, '2026-12-11', []), [])
  assert.deepEqual(habitsResting(list, '2026-12-11', []), [ill])
  // Done all the same, it counts.
  const checks = toggleCheck([], HABITS, '2026-12-11', ill.id)
  assert.deepEqual(itemsOn(list, '2026-12-11', checks), [ill])
})

test('what is kept as a list for other things is not one to tick', () => {
  const others = [emptyAvoid(), emptyStreaks(), emptyLine()]
  const lists = [emptyHabits(), ...others, emptyEveryDay()]
  assert.deepEqual(
    listsToTick(lists).map((x) => x.id),
    ['habits', 'every-day'],
  )
  for (const list of others) {
    assert.ok(isChecklist(list))
    assert.deepEqual(emptyList(list.id), list)
    assert.ok(!isActiveOn(list, '1970-01-01', []))
    assert.ok(!isActiveOn(list, '2026-12-29', []))
  }
})

test('a list for a block runs on the days one of its times starts', () => {
  let s = 5
  const rand = (n: number) => {
    s = (s * 1103515245 + 12345) % 2147483648
    return Math.floor((s / 2147483648) * n)
  }
  let on = 0
  for (let round = 0; round < 300; round++) {
    const start = new Date(2026, rand(12), 1 + rand(28), rand(24), rand(60))
    const every = (['day', 'month', 'year', undefined, undefined] as const)[
      rand(5)
    ]
    const block: TimeBlock = {
      id: 'b',
      title: 'Block',
      start: start.toISOString(),
      // Some run past midnight into the next day, which isn't theirs.
      end: new Date(start.getTime() + (1 + rand(1440)) * 60_000).toISOString(),
      ...(every
        ? { every }
        : rand(4) > 0
          ? { days: ([0, 1, 2, 3, 4, 5, 6] as const).filter(() => rand(2)) }
          : {}),
      ...(rand(2) ? { interval: 1 + rand(3) } : {}),
      ...(rand(3) ? {} : { until: dayKey(addDays(start, rand(200))) }),
      ...(rand(3) ? {} : { skipped: [dayKey(addDays(start, rand(14)))] }),
      ...(rand(4) ? {} : { by: 'weekday' as const }),
    }
    const list = { ...emptyEveryDay(), kind: 'block' as const, block: 'b' }
    for (let i = -3; i < 60; i++) {
      const day = dayKey(addDays(startOfDay(start), i))
      const active = isActiveOn(list, day, [block])
      assert.equal(
        active,
        blockOn(list, day, [block]) !== undefined,
        `${JSON.stringify(block)} on ${day}`,
      )
      if (active) on++
    }
  }
  assert.ok(on > 1000)
})
