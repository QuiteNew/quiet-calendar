import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, dayKey } from '../calendar/dates.ts'
import { isChecklist } from '../calendar/shape.ts'
import type { ChecklistItem, DayChecks } from '../calendar/types.ts'
import { alertsBetween, stillDue } from '../notifications/schedule.ts'
import { bestSince, runOn, streaksAtRisk } from '../streaks/streaks.ts'
import {
  HABITS,
  emptyHabits,
  setRestDay,
  withPause,
  withRule,
} from './checklist.ts'
import { checklistSheets } from './export.ts'
import { weekLabel, weekSoFar } from './perWeek.ts'
import {
  dayShare,
  listStats,
  missedDays,
  resultOn,
  weekdayShares,
} from './stats.ts'

// Monday 28 December 2026 is day 0, so the first week ends in another year.
const day = (n: number) => dayKey(addDays(new Date(2026, 11, 28), n))
const LATER = day(400)

const gym = (perWeek: number, since = -70): ChecklistItem => ({
  id: 'gym',
  title: 'Gym',
  since: day(since),
  perWeek,
})
const listOf = (...items: ChecklistItem[]) => ({ ...emptyHabits(), items })
const ticks = (...days: number[]): DayChecks[] =>
  days.map((n) => ({
    id: `${HABITS}@${day(n)}`,
    checklist: HABITS,
    day: day(n),
    done: ['gym'],
  }))
/** How each day from `from` went, as letters: Done, Missed, Open or a dash. */
const went = (
  habit: ChecklistItem,
  checks: DayChecks[],
  from = 0,
  today = LATER,
  length = 7,
) =>
  Array.from({ length }, (_, i) => {
    const x = resultOn(listOf(habit), checks, [], habit, day(from + i), today)
    return x ? x[0].toUpperCase() : '-'
  }).join('')

test('a week is short by as many misses as it has too few', () => {
  for (let perWeek = 1; perWeek <= 6; perWeek++) {
    for (let set = 0; set < 128; set++) {
      const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => set & (1 << d))
      const how = went(gym(perWeek), ticks(...days))
      const count = (letter: string) => how.split(letter).length - 1
      assert.equal(count('D'), days.length)
      assert.equal(
        count('M'),
        Math.max(0, perWeek - days.length),
        `${perWeek} a week, ${how}`,
      )
    }
  }
  // Only once too few days are left for it.
  assert.equal(went(gym(3), []), '----MMM')
  assert.equal(went(gym(3), ticks(0, 2)), 'D-D---M')
  assert.equal(went(gym(3), ticks(0, 5)), 'D----DM')
  assert.equal(went(gym(1), []), '------M')
})

test('today is open until the week has enough', () => {
  const at = (checks: DayChecks[], today: number) =>
    went(gym(3), checks, 0, day(today))
  assert.equal(at([], 0), 'O------')
  assert.equal(at(ticks(0, 1), 3), 'DD-O---')
  assert.equal(at(ticks(0, 1, 2), 3), 'DDD----')
  // One more than asked still counts as done.
  assert.equal(at(ticks(0, 1, 2, 3), 3), 'DDDD---')
  // The week before has nothing to do with it.
  assert.equal(at(ticks(-3, -2, -1), 0), 'O------')
})

test('the streak counts times and goes on over the days between', () => {
  const habit = gym(2)
  const list = listOf(habit)
  const run = (
    checks: DayChecks[],
    on: number,
    free: { since: string }[] = [],
  ) => runOn(list, habit, checks, [], day(on), day(on), free)
  const three = ticks(-14, -9, -7, -1, 1, 3)
  assert.equal(run(three, 6), 6)
  // A Sunday still open doesn't end it, and one gone by does.
  const short = ticks(-14, -9, -7, -1, 1)
  assert.equal(run(short, 6), 5)
  assert.equal(run(short, 7), 0)
  assert.equal(run(short, 7, [{ since: '2026-01-01' }]), 5)
  assert.equal(bestSince(list, habit, short, [], day(-14), day(20)), 5)
})

test('the warning waits until the day it has to be done', () => {
  const checks = ticks(-7, -6, 0)
  const warned = (on: number, more: DayChecks[] = []) =>
    streaksAtRisk([listOf(gym(2))], [...checks, ...more], [], day(on)).map(
      (x) => x.run,
    )
  for (let on = 1; on <= 5; on++) assert.deepEqual(warned(on), [], day(on))
  assert.deepEqual(warned(6), [3])
  assert.deepEqual(warned(6, ticks(4)), [])
  assert.deepEqual(warned(6, ticks(6)), [])
})

test('a week it began in asks for a part of it', () => {
  // From Friday on, three days are left: 3 a week are 2 of them.
  assert.equal(went(gym(3, 4), []), '-----MM')
  assert.equal(went(gym(3, 4), ticks(5)), '-----DM')
  assert.equal(went(gym(3, 4), ticks(4, 5)), '----DD-')
  assert.equal(went(gym(6, 6), []), '------M')
  assert.equal(went(gym(3, 0), []), '----MMM')
  // It is still asked for up to the whole number.
  assert.equal(went(gym(3, 4), ticks(4, 5), 0, day(6)), '----DDO')
})

test('days on hold and days off ask for less', () => {
  const hold = (from: number, until?: number) =>
    withPause(
      gym(3),
      { from: day(from), until: until === undefined ? undefined : day(until) },
      day(from),
    )
  assert.equal(went(hold(0), []), '-------')
  assert.equal(went(hold(0, 4), []), '-----MM')
  assert.equal(went(hold(5, 10), []), '----M--')
  let checks: DayChecks[] = []
  for (let d = 0; d < 7; d++) {
    checks = setRestDay(checks, HABITS, day(d), true)
    // Four days off leave three days, for two of the three times.
    if (d === 3) assert.equal(went(gym(3), checks), '-----MM')
  }
  assert.equal(went(gym(3), checks), '-------')
  assert.equal(
    went(gym(3), setRestDay(ticks(0, 1), HABITS, day(6), true)),
    'DD-----',
  )
})

test('changing how often leaves the weeks before as they were', () => {
  const daily: ChecklistItem = { id: 'gym', title: 'Gym', since: day(-70) }
  const flexible = withRule(daily, { perWeek: 3 }, day(0))
  assert.deepEqual(flexible.earlier, [{ days: undefined, until: day(0) }])
  assert.equal(went(flexible, [], -7), 'MMMMMMM')
  assert.equal(went(flexible, [], 0), '----MMM')
  const often = withRule(flexible, { perWeek: 5 }, day(9))
  assert.equal(went(often, [], 0), '----MMM')
  // From Wednesday on, five a week are four of the five days left.
  assert.equal(went(often, [], 7), '---MMMM')
  assert.equal(went(often, [], 14), '--MMMMM')
  // Fewer from Thursday on: what the week has by then is enough.
  const seldom = withRule(gym(4), { perWeek: 2 }, day(3))
  assert.equal(went(seldom, ticks(0, 1)), 'DD-----')
  const days = withRule(often, { days: [0] }, day(16))
  assert.equal(days.perWeek, undefined)
  assert.ok(!('perWeek' in days))
  assert.equal(went(days, [], 21), 'M------')
  assert.equal(went(days, [], 0), '----MMM')
  // The same again, or changed twice on a day, leaves nothing behind.
  assert.equal(withRule(often, { perWeek: 5 }, day(20)), often)
  assert.deepEqual(withRule(flexible, { days: undefined }, day(0)), {
    ...daily,
    days: undefined,
  })
})

test('statistics count times, and no weekday is worse for it', () => {
  const list = listOf(gym(3))
  const checks = ticks(0, 2)
  const [stats] = listStats(list, checks, [], day(7), 7, day(6))
  assert.deepEqual([stats.done, stats.counted], [2, 3])
  assert.equal(
    weekdayShares([stats]).reduce((n, x) => n + x.counted, 0),
    0,
  )
  assert.deepEqual(dayShare([list], checks, [], day(1), day(7)), {
    done: 0,
    counted: 0,
    open: 0,
  })
  assert.deepEqual(
    missedDays([list], checks, [], day(7)).map((x) => x.day),
    [day(6)],
  )
})

test('its reminders come each day until the week has enough', () => {
  const habit = { ...gym(2), reminders: ['18:00'] }
  const lists = (checks: DayChecks[]) => ({
    checklists: [{ ...listOf(habit), remindAt: '20:00' }],
    checks,
  })
  const [from, to] = [new Date(2026, 11, 28), new Date(2027, 0, 11)]
  const alerts = (checks: DayChecks[]) =>
    alertsBetween([], [], from.getTime(), to.getTime() - 1, lists(checks))
  assert.equal(alerts([]).filter((x) => x.habit).length, 14)
  const some = alerts(ticks(1, 3))
  const days = some.filter((x) => x.habit).map((x) => x.habit!.day)
  // Done on Tuesday and Thursday, and again from Monday on.
  assert.deepEqual(days, [7, 8, 9, 10, 11, 12, 13].map(day))
  assert.equal(some.filter((x) => !x.habit).length, 7)
  const [first] = alerts(ticks(1)).filter((x) => x.habit)
  assert.equal(first.body, '1 of 2 this week so far')

  const now = first.at + 60_000
  assert.equal(stillDue([first], lists(ticks(1)), [], now).length, 1)
  assert.equal(stillDue([first], lists(ticks(1, 3)), [], now).length, 0)
  assert.equal(stillDue([first], lists(ticks(0, 1)), [], now).length, 0)
})

test('the export only marks days it was missed on', () => {
  const sheets = checklistSheets([listOf(gym(2, 0))], ticks(1), [], day(8))
  const sheet = sheets.find((x) => x.name === 'Habits')!
  const cells = sheet.rows
    .slice(1)
    .map((row) => row[1] && 'number' in row[1] && row[1].number)
  assert.deepEqual(cells, [null, 1, null, null, null, null, 0, null, null])
})

test('how far the week has got is said in words', () => {
  const said = (on: number, today: number, ...done: number[]) =>
    weekLabel(ticks(...done), gym(3), day(on), day(today))
  assert.equal(said(2, 2), '0 of 3 this week')
  assert.equal(said(0, 6, 0, 6), '2 of 3 this week')
  assert.equal(said(6, 7, 0, 6, 7), '2 of 3 that week')
  assert.equal(said(2, 2, 0, 1, 2, 3), '4 times this week')
  const daily = { ...gym(3), perWeek: undefined }
  assert.equal(weekLabel([], daily, day(0), day(0)), undefined)
  assert.equal(weekSoFar([], daily, day(0)), null)
})

test('only one to six times a week are taken from elsewhere', () => {
  const valid = (item: object) =>
    isChecklist(listOf({ ...gym(3), ...item } as ChecklistItem))
  for (const perWeek of [1, 6, undefined]) assert.ok(valid({ perWeek }))
  for (const perWeek of [0, 7, -1, 2.5, '3', null, Infinity]) {
    assert.ok(!valid({ perWeek }), String(perWeek))
    const earlier = [{ perWeek, until: day(0) }]
    assert.ok(!valid({ earlier }), String(perWeek))
  }
  assert.ok(valid({ earlier: [{ perWeek: 2, until: day(0) }] }))
})
