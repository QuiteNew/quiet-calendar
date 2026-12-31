import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import { isChecklist } from '../calendar/shape.ts'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types.ts'
import { entryOf } from '../notifications/snooze.ts'
import { alertsBetween } from '../notifications/schedule.ts'
import { setRestDay, toggleCheck } from './checklist.ts'

const bags: Checklist = {
  id: 'bags',
  title: 'Bags',
  kind: 'block',
  block: 'trip',
  remindAt: '20:30',
  remindBefore: true,
  items: [
    { id: 'socks', title: 'Socks', since: '2027-01-01' },
    { id: 'map', title: 'Map', since: '2027-01-01' },
  ],
}
/** Friday to Monday, over the end of the month. */
const trip: TimeBlock = {
  id: 'trip',
  title: 'Trip',
  start: fromDayKey('2027-01-29').toISOString(),
  end: addDays(fromDayKey('2027-02-01'), 1).toISOString(),
  allDay: true,
}
const from = fromDayKey('2027-01-20').getTime()
const to = fromDayKey('2027-02-20').getTime()
const said = (
  list: Checklist,
  block: TimeBlock | null,
  checks: DayChecks[] = [],
) =>
  alertsBetween([], block ? [block] : [], from, to, {
    checklists: [list],
    checks,
  }).map((a) => {
    const at = new Date(a.at)
    return [`${dayKey(at)} ${at.getHours()}:${at.getMinutes()}`, a.body, a.key]
  })

test('a list can remind the evening before its trip, and only then', () => {
  assert.ok(isChecklist(bags))
  assert.ok(!isChecklist({ ...bags, remindBefore: 'yes' }))
  const first = '2027-01-29'
  assert.deepEqual(said(bags, trip), [
    [
      '2027-01-28 20:30',
      '2 things to tick for tomorrow',
      'checklist:bags@2027-01-28',
    ],
  ])
  // What is ticked ahead for the trip counts by then.
  let checks = toggleCheck([], 'bags', first, 'socks', 1)
  assert.deepEqual(
    said(bags, trip, checks).map((x) => x[1]),
    ['1 of 2 still to tick for tomorrow'],
  )
  assert.deepEqual(
    said(bags, trip, setRestDay(checks, 'bags', first, true)),
    [],
  )
  checks = toggleCheck(checks, 'bags', first, 'map', 1)
  assert.deepEqual(said(bags, trip, checks), [])
  // On the day it is as ever: on each day of the trip.
  assert.equal(said({ ...bags, remindBefore: false }, trip).length, 4)
})

test('it reminds before each time of a repeating block', () => {
  const gym: TimeBlock = {
    id: 'trip',
    title: 'Gym',
    start: new Date(2027, 0, 25, 7).toISOString(),
    end: new Date(2027, 0, 25, 8).toISOString(),
    days: [0, 1],
    until: '2027-02-02',
    skipped: ['2027-02-01'],
  }
  assert.deepEqual(
    said(bags, gym).map((x) => x[0]),
    ['2027-01-24 20:30', '2027-01-25 20:30', '2027-02-01 20:30'],
  )
})

test('without its time block it is a list like any other', () => {
  const days = Math.round((to - from) / 86_400_000)
  assert.equal(said(bags, null).length, days)
  const daily = { ...bags, kind: 'forever' as const, block: undefined }
  assert.match(said(daily, trip)[0][1], /to tick today$/)
})

test('the alert of the evening before can be snoozed', () => {
  const [[, , key]] = said(bags, trip)
  const calendar = { reminders: [], blocks: [trip], checklists: [bags] }
  assert.equal(entryOf(key, calendar)?.title, 'Bags')
})

test('it asks for what is on the list by the day of the trip', () => {
  const [socks, map] = bags.items
  // Added on the first day of the trip, looked at ahead, and one taken off it.
  const items = [
    { ...socks, since: '2027-01-29' },
    { ...map, until: '2027-01-29' },
  ]
  assert.deepEqual(
    said({ ...bags, items }, trip).map((x) => x[1]),
    ['1 thing to tick for tomorrow'],
  )
  assert.deepEqual(said({ ...bags, items: [items[1]] }, trip), [])
})
