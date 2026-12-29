import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import { isChecklist } from '../calendar/shape.ts'
import type { ChecklistItem, DayChecks, TimeBlock } from '../calendar/types.ts'
import {
  emptyHabits,
  emptyStreaks,
  isListed,
  setRestDay,
  toggleCheck,
} from '../checklists/checklist.ts'
import { mergeLists, changedList } from '../checklists/mergeLists.ts'
import { listStats } from '../checklists/stats.ts'
import { alertsBetween } from '../notifications/schedule.ts'
import {
  freeMissOf,
  freeOn,
  isFreeMissOn,
  withFreeMiss,
  type FreeMiss,
} from './freeMiss.ts'
import { rewardsEarned, rewardsNow } from './rewards.ts'
import {
  KEPT_BLOCKS,
  bestSince,
  blockRun,
  listOfBlock,
  runOn,
  streaksAtRisk,
} from './streaks.ts'

const day = (d: number, month = 12) =>
  `2026-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const from = (a: number, b: number, month = 12) =>
  Array.from({ length: b - a + 1 }, (_, i) => day(a + i, month))
const read: ChecklistItem = { id: 'read', title: 'Reading', since: day(1, 11) }
const habits = { ...emptyHabits(), items: [read] }
const ticked = (days: string[], list = 'habits', id = 'read') =>
  days.reduce(
    (checks, x) => toggleCheck(checks, list, x, id, 1),
    [] as DayChecks[],
  )
/** On from the start of November 2026. */
const on: FreeMiss = [{ since: day(1, 11) }]
const run = (days: string[], today: string, free = on) =>
  runOn(habits, read, ticked(days), [], today, today, free)

test('the first miss of a month passes, the second ends the streak', () => {
  const missed5 = [...from(1, 4), ...from(6, 12)]
  assert.equal(run(missed5, day(12)), 11)
  assert.equal(run(missed5, day(12), []), 7)
  // The day after a miss the streak still stands.
  assert.equal(run(from(1, 4), day(6)), 4)
  assert.equal(run(from(1, 4), day(7)), 0)
  // Missed on the 13th as well: only what came after it counts.
  assert.equal(run([...missed5, ...from(14, 20)], day(20)), 7)
  // A third one, with nothing done since the second.
  assert.equal(run([...missed5, ...from(16, 20)], day(20)), 5)
})

test('every month has one of its own', () => {
  const days = [
    ...from(1, 9, 11),
    ...from(11, 29, 11),
    ...from(2, 10),
    ...from(12, 14),
  ]
  // Missed on Nov 10 and 30, and on Dec 1 and 11.
  assert.equal(run(days, day(10)), 9)
  assert.equal(run(days, day(29, 11)), 28)
  assert.equal(run(days, day(14)), 3)
  // With only one in each, it goes on through both.
  const fewer = [...days, day(30, 11), day(11)]
  assert.equal(run(fewer, day(14)), 9 + 20 + 13)
})

test('it counts from the month it is switched on in, until it is off', () => {
  const days = [...from(1, 9, 11), ...from(11, 30, 11), ...from(1, 4)]
  const streaks = withFreeMiss(emptyStreaks(), true, day(20))
  const free = freeMissOf([habits, streaks])
  assert.ok(isChecklist(streaks))
  assert.ok(isFreeMissOn(free, day(20)))
  // Nov 10 was before it, Dec 5 is mended.
  const checks = [...days, ...from(6, 20)]
  assert.equal(run(checks, day(20), []), 15)
  assert.equal(run(checks, day(20), free), 20 + 4 + 15)
  // Switched off, the months it was on for stay as they were.
  const off = withFreeMiss(streaks, false, '2027-01-10')
  assert.ok(isChecklist(off))
  assert.ok(!isFreeMissOn(off.items, '2027-01-10'))
  assert.equal(run(checks, day(20), off.items), 39)
  const isFree = freeOn(habits, [], off.items)
  assert.ok(isFree('2027-01-09'))
  assert.ok(!isFree('2027-01-10'))
  // And on once more.
  const again = withFreeMiss(off, true, '2027-03-05')
  assert.ok(isFreeMissOn(again.items, '2027-03-05'))
  assert.ok(!freeOn(habits, [], again.items)('2027-02-28'))
  assert.ok(freeOn(habits, [], again.items)('2027-03-01'))
  // Switched off again, the first time ends where it did.
  const gone = withFreeMiss(again, false, '2027-04-10')
  assert.deepEqual(
    gone.items.map((x) => x.until),
    ['2027-01-10', '2027-04-10'],
  )
})

test('switched on and off on one day, it changes nothing', () => {
  const start = { ...emptyStreaks(), remindAt: '20:00' }
  const tried = withFreeMiss(withFreeMiss(start, true, day(20)), false, day(20))
  assert.deepEqual(tried, start)
  // Nor does switching to what it is already.
  assert.equal(withFreeMiss(start, false, day(20)), start)
  const streaks = withFreeMiss(start, true, day(1))
  assert.equal(withFreeMiss(streaks, true, day(20)), streaks)
  assert.equal(freeMissOf([]), freeMissOf([habits]))
})

test('switched on on two devices and off on one of them, it is off', () => {
  const change = (list = emptyStreaks(), on: boolean, d: number) =>
    changedList(list, withFreeMiss(list, on, day(d)), d)
  const a = change(undefined, true, 10)
  const b = change(undefined, true, 12)
  const both = mergeLists(a, b)
  assert.ok(isFreeMissOn(both.items, day(13)))
  const off = change(both, false, 14)
  for (const met of [mergeLists(off, b), mergeLists(a, off)]) {
    assert.ok(!isFreeMissOn(met.items, day(14)))
    assert.ok(met.items.every((x) => !isListed(x, day(14))))
  }
})

test('a time block has one only if it comes every week', () => {
  const block = (more: Partial<TimeBlock>): TimeBlock => ({
    id: 'b',
    title: 'Block',
    start: new Date(2026, 9, 6, 19).toISOString(),
    end: new Date(2026, 9, 6, 20).toISOString(),
    streak: true,
    ...more,
  })
  const has = (more: Partial<TimeBlock>) => {
    const b = block(more)
    return freeOn(listOfBlock(b), [b], on)(day(8))
  }
  assert.ok(has({ days: [1] }))
  assert.ok(has({ days: [1, 3], interval: 2 }))
  assert.ok(!has({ days: [1], interval: 2 }))
  assert.ok(has({ every: 'day' }))
  assert.ok(has({ every: 'day', interval: 7 }))
  assert.ok(!has({ every: 'day', interval: 8 }))
  assert.ok(!has({ every: 'month' }))
  assert.ok(!has({ every: 'year' }))
  // Tuesdays, with the 8th of December missed.
  const weekly = block({ days: [1] })
  const days = [day(17, 11), day(24, 11), day(1), day(15)]
  const checks = ticked(days, KEPT_BLOCKS, 'b')
  assert.equal(blockRun(weekly, checks, day(15), on), 4)
  assert.equal(blockRun(weekly, checks, day(15)), 1)
})

test('the warning waits until the free miss is used', () => {
  const streaks = {
    ...withFreeMiss(emptyStreaks(), true, day(1)),
    remindAt: '20:00',
  }
  const lists = [habits, streaks]
  const at = (days: string[], today: string, all = lists) =>
    streaksAtRisk(all, ticked(days), [], today).map((x) => x.run)
  assert.deepEqual(at(from(1, 9), day(10)), [])
  assert.deepEqual(at(from(1, 9), day(10), [habits]), [9])
  // Missed on the 10th: the next one would end it.
  assert.deepEqual(at(from(1, 9), day(11)), [9])
  assert.deepEqual(at(from(1, 9), day(12)), [])
  // 14 in a row from Nov 1 to 15, over the 10th, and once more by Dec 15, over
  // the 5th: a reward for 14 is only still to be earned if it is newer.
  const days = [
    ...[...from(1, 9, 11), ...from(11, 15, 11), ...from(17, 25, 11)],
    ...[...from(1, 4), ...from(6, 14)],
  ]
  const earns = (since: string) => {
    const rewards = [{ id: 'r', at: 14, text: 'Shoes', since }]
    const list = { ...habits, items: [{ ...read, rewards }] }
    const november = withFreeMiss(emptyStreaks(), true, day(1, 11))
    return streaksAtRisk([list, november], ticked(days), [], day(15))
  }
  assert.deepEqual(earns(day(1)), [
    { title: 'Reading', run: 13, reward: 'Shoes' },
  ])
  assert.deepEqual(earns(day(1, 11)), [
    { title: 'Reading', run: 13, reward: undefined },
  ])
  // Used last month, it is there again on the first.
  assert.deepEqual(at(from(2, 30, 11), day(1)), [])
  // Planned ahead, with nothing ticked on the days until then: the first one
  // passes, the second is warned about, and then there is nothing left.
  const alerts = alertsBetween(
    [],
    [],
    new Date(2026, 11, 10, 9).getTime(),
    new Date(2026, 11, 14, 9).getTime(),
    { checklists: lists, checks: ticked(from(1, 9)) },
  )
  assert.deepEqual(
    alerts.map((x) => [dayKey(new Date(x.at)), x.body]),
    [[day(11), 'Reading: 9 in a row, and still to do today']],
  )
})

test('a day off or on hold is not the miss', () => {
  let checks = ticked([...from(1, 4), ...from(6, 9), ...from(11, 12)])
  // The 5th was a day off, the 10th missed.
  checks = setRestDay(checks, 'habits', day(5), true, 1)
  assert.equal(runOn(habits, read, checks, [], day(12), day(12), on), 10)
  const [stats] = listStats(habits, checks, [], day(12), 8, day(12), on)
  assert.deepEqual(
    stats.days.filter((x) => x.free).map((x) => x.day),
    [day(10)],
  )
  // It still counts as missed.
  assert.deepEqual([stats.done, stats.counted, stats.streak], [6, 7, 10])
})

test('statistics say whether it was used this month', () => {
  const used = (days: string[], today: string, free = on) =>
    listStats(habits, ticked(days), [], today, 7, today, free)[0].freeUsed
  assert.ok(!used(from(1, 9), day(10)))
  assert.ok(used(from(1, 9), day(11)))
  assert.ok(!used(from(1, 9), day(11), []))
  // Used in November, it is a new month.
  assert.ok(used(from(2, 30, 11), day(30, 11)))
  assert.ok(!used(from(2, 30, 11), day(1)))
  // After a second miss it is still used.
  assert.ok(used([...from(1, 4), ...from(6, 9), ...from(11, 12)], day(12)))
})

test('a reward counts through a free miss', () => {
  const reward = { id: 'r', at: 10, text: 'New shoes', since: day(3) }
  const item = { ...read, rewards: [reward] }
  const list = { ...habits, items: [item] }
  const checks = ticked([...from(1, 4), ...from(6, 11)])
  assert.equal(rewardsNow(list, item, checks, [], day(11)).earned.length, 0)
  assert.equal(rewardsNow(list, item, checks, [], day(11), on).earned.length, 1)
  const streaks = withFreeMiss(emptyStreaks(), true, day(1))
  assert.equal(rewardsEarned([list, streaks], checks, [], day(11)).length, 1)
  assert.equal(rewardsEarned([list], checks, [], day(11)).length, 0)
  const walk: TimeBlock = {
    id: 'walk',
    title: 'Walk',
    start: new Date(2026, 11, 1, 19).toISOString(),
    end: new Date(2026, 11, 1, 20).toISOString(),
    every: 'day',
    streak: true,
    rewards: [reward],
  }
  const walked = ticked([...from(1, 4), ...from(6, 11)], KEPT_BLOCKS, 'walk')
  assert.equal(rewardsEarned([streaks], walked, [walk], day(11)).length, 1)
  assert.equal(rewardsEarned([], walked, [walk], day(11)).length, 0)
  // One written down after the free miss of its month was used.
  const later = { ...item, rewards: [{ ...reward, at: 6, since: day(7) }] }
  const days = ticked([day(4), ...from(6, 9), ...from(11, 14)])
  // The 1st was free, so the ones on the 5th and 10th were not.
  assert.equal(rewardsNow(list, later, days, [], day(14), on).earned.length, 0)
})

test('however it is counted, a streak comes out the same', () => {
  let s = 11
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), s | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const start = '2026-10-20'
  for (let round = 0; round < 150; round++) {
    const often = 0.6 + rand() * 0.38
    const habit: ChecklistItem = {
      ...read,
      since: start,
      ...(rand() < 0.4 ? { days: [0, 2, 4] } : {}),
      ...(rand() < 0.3
        ? { pauses: [{ from: '2026-11-20', until: '2026-12-05' }] }
        : {}),
    }
    const list = { ...emptyHabits(), items: [habit] }
    const free: FreeMiss = [
      { since: '2026-11-01', until: rand() < 0.5 ? '2026-11-16' : undefined },
      ...(rand() < 0.5 ? [{ since: '2026-12-01' }] : []),
    ]
    let checks: DayChecks[] = []
    const days = Array.from({ length: 80 }, (_, i) =>
      dayKey(addDays(fromDayKey(start), i)),
    )
    for (const d of days) {
      if (rand() < often) checks = toggleCheck(checks, 'habits', d, 'read', 1)
      else if (rand() < 0.2) checks = setRestDay(checks, 'habits', d, true, 1)
    }
    // Counted the plainest way: day by day, noting the misses of each month.
    const isDue = (d: string) =>
      (!habit.days || [1, 3, 5].includes(fromDayKey(d).getDay())) &&
      !(habit.pauses && d >= '2026-11-20' && d < '2026-12-05')
    const plain = (last: string) => {
      const misses: Record<string, number> = {}
      const at: number[] = []
      let n = 0
      for (const d of days.filter((x) => x <= last)) {
        const record = checks.find((x) => x.day === d)
        const month = d.slice(0, 7)
        if (record?.done.length) n++
        else if (isDue(d) && !record?.rest && d < last) {
          misses[month] = (misses[month] ?? 0) + 1
          const covered = free.some(
            (x) => x.since <= d && (!x.until || d < x.until),
          )
          if (misses[month] > 1 || !covered) n = 0
        }
        at.push(n)
      }
      return at
    }
    for (const last of [days[25], days[47], days[79]]) {
      const all = plain(last)
      const said = `round ${round}, ${last}`
      const [stats] = listStats(list, checks, [], last, 7, last, free)
      assert.equal(stats.streak, all.at(-1), said)
      assert.equal(stats.best, Math.max(...all), said)
      assert.equal(
        runOn(list, habit, checks, [], last, last, free),
        all.at(-1),
        said,
      )
      const since = days[Math.floor(rand() * all.length)]
      assert.equal(
        bestSince(list, habit, checks, [], since, last, free),
        Math.max(...all.slice(days.indexOf(since))),
        `${said} since ${since}`,
      )
    }
  }
})
