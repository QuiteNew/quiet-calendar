import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Checklist, DayChecks } from '../calendar/types.ts'
import {
  emptyHabits,
  emptyLine,
  emptyStreaks,
} from '../checklists/checklist.ts'
import { focusAlerts } from '../focus/focusAlerts.ts'
import { notifications } from './missed.ts'
import { alertsBetween } from './schedule.ts'
import {
  SNOOZE_LENGTHS,
  canSnooze,
  entryOf,
  keepSnooze,
  laterTimes,
  readSnooze,
  savedSnooze,
  snoozeLabel,
} from './snooze.ts'

const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m)
/** Each later time as "This evening 22 18". */
const said = (now: Date) =>
  laterTimes(now).map(
    (x) =>
      `${x.label.split(' at ')[0]} ${x.at.getDate()} ${x.at.getHours()}:${x.at.getMinutes()}`,
  )

test('this evening is offered until an hour before it', () => {
  const both = ['This evening 22 18:0', 'Tomorrow 23 9:0']
  assert.deepEqual(said(at(22, 5)), both)
  assert.deepEqual(said(at(22, 16, 59)), both)
  assert.deepEqual(said(at(22, 17)), ['Tomorrow 23 9:0'])
  assert.deepEqual(said(at(22, 23, 59)), ['Tomorrow 23 9:0'])
})

test('after midnight the morning is that of the same day', () => {
  assert.deepEqual(said(at(23, 0)), ['This morning 23 9:0'])
  assert.deepEqual(said(at(23, 4, 59)), ['This morning 23 9:0'])
})

test('later times are to come and on the hour all year', () => {
  for (let h = 0; h < 366 * 24; h++) {
    const now = new Date(2026, 0, 1, h, 30)
    for (const { at } of laterTimes(now)) {
      assert.ok(at > now, String(now))
      assert.ok(at.getTime() - now.getTime() < 29 * 3_600_000, String(now))
      assert.ok([9, 18].includes(at.getHours()), String(now))
    }
  }
})

test('the length picked last is kept, and a broken one is ten minutes', () => {
  const kept = new Map<string, string>()
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  }
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
  })
  assert.equal(savedSnooze(), 10)
  for (const minutes of SNOOZE_LENGTHS) {
    keepSnooze(minutes)
    assert.equal(savedSnooze(), minutes)
  }
  for (const broken of ['', 'soon', '-5', '7', '1e9']) {
    kept.set([...kept.keys()][0], broken)
    assert.equal(savedSnooze(), 10, broken)
  }
})

/** One of every kind of alert there is on 22 December 2026. */
function everyKind() {
  // With an @ in its id, as entries from other calendars have.
  const reminders = [
    { id: 'tea@home.com', title: 'Tea', at: at(22, 9).toISOString() },
    {
      id: 'pills',
      title: 'Pills',
      description: 'With water',
      at: at(1, 8).toISOString(),
      days: [0, 1, 2, 3, 4, 5, 6] as (0 | 1 | 2 | 3 | 4 | 5 | 6)[],
      followUp: { everyMinutes: 5, times: 2 },
    },
  ]
  const blocks = [
    {
      id: 'gym',
      title: 'Gym',
      start: at(22, 10).toISOString(),
      end: at(22, 11).toISOString(),
      alertMinutesBefore: 10,
    },
    {
      id: 'trip@google.com',
      title: 'Trip',
      description: 'Pack',
      start: at(23, 0).toISOString(),
      end: at(26, 0).toISOString(),
      allDay: true,
      alertOn: { daysBefore: 1, time: '18:00' },
    },
  ]
  const since = '2026-12-01'
  const read = { id: 'read', title: 'Reading', since, reminders: ['20:00'] }
  const checklists: Checklist[] = [
    { ...emptyHabits(), items: [read], remindAt: '21:00' },
    { ...emptyStreaks(), remindAt: '21:30' },
    { ...emptyLine(), remindAt: '22:00' },
  ]
  const checks: DayChecks[] = [19, 20, 21].map((d) => ({
    id: `habits@2026-12-${d}`,
    checklist: 'habits',
    day: `2026-12-${d}`,
    done: ['read'],
  }))
  const [from, to] = [at(22, 0).getTime(), at(22, 23, 59).getTime()]
  const lists = { checklists, checks }
  const alerts = alertsBetween(reminders, blocks, from, to, lists)
  return { alerts, calendar: { reminders, blocks, checklists }, to }
}

test('what an alert was about is found by its key, as it is by now', () => {
  const { alerts, calendar } = everyKind()
  // Pills come three times; the streak and the line can't be put off.
  assert.equal(alerts.length, 10)
  for (const { key, title, entry, streaks, line } of alerts) {
    assert.equal(canSnooze(key), !streaks && !line, title)
    const found = entryOf(key, calendar)
    if (streaks || line) assert.equal(found, null)
    else
      assert.deepEqual(
        { description: undefined, ...found },
        {
          description: undefined,
          ...entry,
        },
      )
  }
  const tea = alerts.find((x) => x.title === 'Tea')!
  const renamed = [{ ...calendar.reminders[0], title: 'Green tea' }]
  assert.equal(
    entryOf(tea.key, { ...calendar, reminders: renamed })?.title,
    'Green tea',
  )
  for (const { key } of alerts) {
    const none = { reminders: [], blocks: [], checklists: [] }
    assert.equal(entryOf(key, none), null)
  }
})

test('the end of a focus and many missed at once are not put off', () => {
  const { alerts, calendar, to } = everyKind()
  const since = at(22, 9).getTime()
  const focus = {
    id: 'f',
    day: '2026-12-22',
    work: 25,
    rest: 5,
    done: 0,
    since,
  }
  assert.equal(focusAlerts(focus).length, 2)
  for (const { key } of focusAlerts(focus)) assert.ok(!canSnooze(key))
  const [missed] = notifications(alerts, to + 3_600_000)
  assert.match(missed.title, /^You missed \d+ alerts$/)
  for (const key of [missed.key, '', '@', 'tea', 'tea@']) {
    assert.equal(entryOf(key, calendar), null, key)
  }
})

test('only one of the lengths there are is taken from outside', () => {
  for (const minutes of SNOOZE_LENGTHS) {
    const note = { key: 'tea@1#0', minutes }
    assert.deepEqual(readSnooze({ ...note, more: 1 }), note)
  }
  for (const wrong of [
    undefined,
    null,
    'tea@1#0',
    {},
    { key: 'tea@1#0' },
    { minutes: 10 },
    { key: 5, minutes: 10 },
    { key: 'tea@1#0', minutes: 7 },
    { key: 'tea@1#0', minutes: '10' },
    { key: 'tea@1#0', minutes: NaN },
  ]) {
    assert.equal(readSnooze(wrong), null)
  }
  assert.equal(snoozeLabel(10), 'Snooze 10 minutes')
  assert.equal(snoozeLabel(60), 'Snooze 1 hour')
})
