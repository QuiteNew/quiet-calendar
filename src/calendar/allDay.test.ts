import assert from 'node:assert/strict'
import { test } from 'node:test'
import { laterDays } from '../energy/lighter.ts'
import { alertsBetween } from '../notifications/schedule.ts'
import {
  alertOnLabel,
  daysLong,
  daysOfLabel,
  lastDayOf,
  wholeDays,
} from './allDay.ts'
import { addDays, dayKey, fromDayKey, startOfDay } from './dates.ts'
import { entryMeta, isAhead, itemsOn } from './day.ts'
import { onceOn } from './oneDay.ts'
import { blockTimes } from './recurrence.ts'
import { MAX_REPEATING_DAYS, isBlock } from './shape.ts'
import { blocksHere, deviceZone, momentIn, zoneFormat } from './timeZones.ts'
import type { TimeBlock } from './types.ts'

/** An all-day block from `first` to `last`, both included. */
function days(
  first: string,
  last = first,
  over: Partial<TimeBlock> = {},
): TimeBlock {
  const { start } = wholeDays(fromDayKey(first), 1)
  const { end } = wholeDays(fromDayKey(last), 1)
  return {
    id: 'trip',
    title: 'Trip',
    start: start.toISOString(),
    end: end.toISOString(),
    allDay: true,
    ...over,
  }
}
/** The first and last day of each time of `block` in the days given. */
const spans = (block: TimeBlock, first: string, last: string) =>
  blockTimes(block, fromDayKey(first), addDays(fromDayKey(last), 1)).map(
    (t) => [dayKey(t.start), dayKey(lastDayOf(t.end))],
  )

test('whole days are counted by date, whatever the clocks do', () => {
  // Every day of a year, so also the ones with 23 and 25 hours.
  for (let n = 0; n < 365; n++) {
    const first = addDays(fromDayKey('2026-01-01'), n)
    for (const long of [1, 2, 7, 30]) {
      const { start, end } = wholeDays(first, long)
      const block = { start: start.toISOString(), end: end.toISOString() }
      assert.equal(daysLong(block), long, `${long} from ${dayKey(first)}`)
      assert.equal(dayKey(lastDayOf(end)), dayKey(addDays(first, long - 1)))
    }
  }
})

test('a trip is on each of its days and says which it is', () => {
  const trip = days('2026-12-30', '2027-01-02')
  const on = (day: string) => itemsOn(fromDayKey(day), [], [trip])
  assert.deepEqual(on('2026-12-29'), [])
  assert.deepEqual(on('2027-01-03'), [])
  const nth = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'].map(
    (day) => {
      const [item, ...more] = on(day)
      assert.equal(more.length, 0)
      return item.kind === 'block' && item.nth
    },
  )
  assert.deepEqual(nth, [1, 2, 3, 4])
  assert.match(entryMeta(on('2027-01-01')[0]), /^Day 3 of 4, until /)
  // It goes on to the end of its last day.
  const [last] = on('2027-01-02')
  assert.equal(isAhead(last, new Date(2027, 0, 2, 23, 59)), true)
  assert.equal(isAhead(last, new Date(2027, 0, 3)), false)
})

test('one day says no more than its alert and note', () => {
  const meta = (over: Partial<TimeBlock>) =>
    entryMeta(
      itemsOn(
        fromDayKey('2026-12-24'),
        [],
        [days('2026-12-24', '2026-12-24', over)],
      )[0],
    )
  assert.equal(meta({}), '')
  assert.equal(meta({ description: ' Bring cake ' }), 'Bring cake')
  assert.match(
    meta({ alertOn: { daysBefore: 1, time: '18:00' }, description: 'Cake' }),
    /^Alert the day before at .*6.* · Cake$|^Alert the day before at 18:00 · Cake$/,
  )
  assert.match(meta({ effort: 'lot' }), /^Takes a lot/)
})

test('what is all day comes before everything with a time', () => {
  const night = {
    id: 'night',
    title: 'Night shift',
    start: new Date(2026, 11, 23, 22).toISOString(),
    end: new Date(2026, 11, 24, 6).toISOString(),
  }
  const items = itemsOn(
    fromDayKey('2026-12-24'),
    [{ id: 'r', title: 'New day', at: new Date(2026, 11, 24).toISOString() }],
    [night, days('2026-12-24')],
  )
  assert.deepEqual(
    items.map((x) => x.entry.id),
    ['trip', 'night', 'r'],
  )
})

test('whole days repeat as long as they are', () => {
  const holiday = days('2026-02-10', '2026-02-12', { every: 'year' })
  assert.deepEqual(spans(holiday, '2027-01-01', '2028-12-31'), [
    ['2027-02-10', '2027-02-12'],
    ['2028-02-10', '2028-02-12'],
  ])
  // Looked at from its last day on, it is still there.
  assert.deepEqual(spans(holiday, '2027-02-12', '2027-02-20'), [
    ['2027-02-10', '2027-02-12'],
  ])
  assert.deepEqual(spans(holiday, '2027-02-13', '2027-02-20'), [])
  // Every day of the year, each exactly once.
  const daily = days('2026-01-01', '2026-01-01', { every: 'day' })
  const all = spans(daily, '2026-01-01', '2026-12-31')
  assert.equal(all.length, 365)
  assert.ok(all.every(([first, last]) => first === last))
  assert.equal(new Set(all.map(([first]) => first)).size, 365)
})

test('one time of it can be changed by itself', () => {
  const holiday = days('2026-02-10', '2026-02-12', { every: 'year' })
  const once = onceOn(
    { kind: 'block', entry: holiday },
    fromDayKey('2027-02-10'),
  )
  assert.ok(once?.kind === 'block')
  assert.equal(once.entry.allDay, true)
  assert.equal(once.entry.every, undefined)
  assert.equal(daysLong(once.entry), 3)
  assert.equal(dayKey(new Date(once.entry.start)), '2027-02-10')
})

/** `day` at midnight in `zone`, as a device there saves it. */
const midnightIn = (zone: string, day: string) =>
  new Date(
    momentIn(zoneFormat(zone)!, Date.parse(`${day}T00:00:00Z`)),
  ).toISOString()

test('it is on the same dates in every time zone', () => {
  for (const zone of [
    'Pacific/Kiritimati',
    'Asia/Tokyo',
    'Europe/Berlin',
    'America/Los_Angeles',
    'Pacific/Pago_Pago',
  ]) {
    for (const keep of [true, false]) {
      for (const [first, after, last] of [
        ['2026-12-24', '2026-12-25', '2026-12-24'],
        // Over a change of the clocks in Europe and in America.
        ['2026-03-05', '2026-04-02', '2026-04-01'],
        ['2026-10-20', '2026-11-05', '2026-11-04'],
      ]) {
        const there: TimeBlock = {
          id: 'x',
          title: 'X',
          start: midnightIn(zone, first),
          end: midnightIn(zone, after),
          allDay: true,
          zone,
        }
        const clock = { zone: deviceZone(), keep, home: deviceZone() }
        const [seen] = blocksHere([there], clock)
        assert.deepEqual(
          spans(seen, '2026-01-01', '2026-12-31'),
          [[first, last]],
          `${zone}, ${keep}`,
        )
        // Its end is the start of a day here too, as the list goes by that.
        assert.equal(dayKey(lastDayOf(new Date(seen.end))), last)
        assert.equal(+startOfDay(new Date(seen.end)), Date.parse(seen.end))
      }
    }
  }
})

test('others still go along with the time zone when they should', () => {
  const start = '2026-06-14T23:00:00.000Z'
  const end = '2026-06-15T01:00:00.000Z'
  const list = [{ id: 'a', title: 'A', start, end, zone: 'Asia/Tokyo' }]
  const clock = { zone: deviceZone(), keep: false, home: deviceZone() }
  assert.equal(blocksHere(list, clock), list)
})

test('only what can be shown is let in', () => {
  const alertOn = { daysBefore: 1, time: '18:00' }
  assert.ok(isBlock(days('2026-12-24', '2026-12-28', { alertOn })))
  for (const bad of [
    { allDay: 'yes' },
    { alertOn: { daysBefore: -1, time: '18:00' } },
    { alertOn: { daysBefore: 1.5, time: '18:00' } },
    { alertOn: { daysBefore: 1, time: '24:00' } },
    { alertOn: { daysBefore: 1 } },
    { alertOn: '18:00' },
  ]) {
    assert.ok(!isBlock({ ...days('2026-12-24'), ...bad }), JSON.stringify(bad))
  }
  // Repeating ones up to a month, over the clocks changing in either way.
  for (let n = 0; n < 365; n++) {
    const first = addDays(fromDayKey('2026-01-01'), n)
    const until = (long: number) =>
      days(dayKey(first), dayKey(addDays(first, long - 1)), { every: 'year' })
    assert.ok(isBlock(until(1)), dayKey(first))
    assert.ok(isBlock(until(MAX_REPEATING_DAYS)), dayKey(first))
    assert.ok(!isBlock(until(MAX_REPEATING_DAYS + 1)), dayKey(first))
  }
  // Without repeating it can be as long as it likes.
  assert.ok(isBlock(days('2026-01-01', '2026-12-31')))
})

/** When `block` alerts in the days given, with what it says. */
const alerts = (block: TimeBlock, first: string, last: string) =>
  alertsBetween(
    [],
    [block],
    fromDayKey(first).getTime() - 1,
    addDays(fromDayKey(last), 1).getTime() - 1,
  ).map((x) => {
    const at = new Date(x.at)
    const clock = [at.getHours(), at.getMinutes()].join(':')
    return [dayKey(at), clock, x.body]
  })

test('an all-day block alerts at the time and day set for it', () => {
  const on = (daysBefore: number, time = '18:30', last = '2026-12-24') =>
    alerts(
      days('2026-12-24', last, { alertOn: { daysBefore, time } }),
      '2026-12-01',
      '2027-01-31',
    )
  assert.deepEqual(on(0, '00:00'), [['2026-12-24', '0:0', 'Today']])
  assert.deepEqual(on(0, '23:59'), [['2026-12-24', '23:59', 'Today']])
  assert.deepEqual(on(1), [['2026-12-23', '18:30', 'Tomorrow']])
  const [[day, , body]] = on(7)
  assert.equal(day, '2026-12-17')
  assert.match(body, /^In 7 days, .*24/)
  // Looked at up to that very moment and then from it on, it comes once.
  const at = new Date(2026, 11, 24, 9).getTime()
  const alertOn = { daysBefore: 0, time: '09:00' }
  const block = days('2026-12-24', '2026-12-24', { alertOn })
  assert.equal(alertsBetween([], [block], at - 60_000, at).length, 1)
  assert.equal(alertsBetween([], [block], at, at + 60_000).length, 0)
  // Once, at the start of a trip, not on each of its days.
  const trip = on(0, '09:00', '2026-12-28')
  assert.equal(trip.length, 1)
  assert.match(trip[0][2], /^Today, until .*28/)
})

test('nothing alerts without being asked to, or by the minutes before', () => {
  const block = days('2026-12-24', '2026-12-24', { alertMinutesBefore: 0 })
  assert.deepEqual(alerts(block, '2026-12-01', '2027-01-31'), [])
})

test('an alert comes once however often the time is looked at', () => {
  const block = days('2026-01-01', '2026-01-02', {
    every: 'month',
    alertOn: { daysBefore: 2, time: '07:15' },
  })
  const seen: string[] = []
  const step = 7 * 3_600_000 + 123
  const end = new Date(2027, 0, 1).getTime()
  for (let t = new Date(2026, 0, 1).getTime(); t < end; t += step) {
    for (const x of alertsBetween([], [block], t, Math.min(t + step, end))) {
      const at = new Date(x.at)
      seen.push(`${dayKey(at)} ${at.getHours()}:${at.getMinutes()}`)
    }
  }
  // Two days before the 1st of each month to come.
  const meant = Array.from({ length: 12 }, (_, m) =>
    dayKey(new Date(2026, m + 1, -1)),
  )
  assert.deepEqual(
    seen,
    meant.map((day) => `${day} 7:15`),
  )
})

test('labels say the days in words', () => {
  const at = (daysBefore: number) => alertOnLabel({ daysBefore, time: '09:00' })
  assert.match(at(0), /^on the day at 9:00/)
  assert.match(at(1), /^the day before at 9:00/)
  assert.match(at(3), /^3 days before at 9:00/)
  assert.match(at(7), /^a week before at 9:00/)
  const { start, end } = wholeDays(fromDayKey('2026-12-24'), 1)
  assert.ok(!daysOfLabel(start, end).includes(' to '))
  assert.match(daysOfLabel(start, addDays(end, 4)), /24.* to .*28/)
})

test('a holiday leaves the hours of its day free', () => {
  const now = new Date(2026, 11, 24, 8)
  const at = new Date(2026, 11, 24, 15)
  const end = new Date(2026, 11, 24, 16)
  const entry = {
    id: 'gym',
    title: 'Gym',
    start: at.toISOString(),
    end: end.toISOString(),
  }
  const others = Array.from({ length: 5 }, (_, i) => ({
    ...entry,
    id: `busy${i}`,
    start: addDays(at, i + 2).toISOString(),
    end: addDays(end, i + 2).toISOString(),
  }))
  const [move] = laterDays(
    [{ kind: 'block', entry, at, end }],
    now,
    [],
    [entry, ...others, days('2026-12-25', '2026-12-25', { effort: 'lot' })],
  )
  assert.equal(dayKey(move.at), '2026-12-25')
})
