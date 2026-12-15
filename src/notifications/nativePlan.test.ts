import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DAY_MS } from '../calendar/dates.ts'
import type { Reminder } from '../calendar/types.ts'
import {
  LOOK_AHEAD_MS,
  MAX_SCHEDULED,
  planNativeSchedule,
} from './nativePlan.ts'

const now = Date.parse('2026-12-15T08:00:00Z')
const reminder = (over: Partial<Reminder>): Reminder => ({
  id: 'r',
  title: 'Tea',
  at: new Date(now + 60 * 60_000).toISOString(),
  ...over,
})

test('a one-off reminder is scheduled with no reminder to open the app', () => {
  const plan = planNativeSchedule([reminder({})], [], now)
  assert.equal(plan.alerts.length, 1)
  assert.equal(plan.nudgeAt, null)
})

test('a repeating reminder gets a month of alerts and a nudge a day before the end', () => {
  const plan = planNativeSchedule(
    [reminder({ days: [0, 1, 2, 3, 4, 5, 6] })],
    [],
    now,
  )
  assert.ok(plan.alerts.length >= 29 && plan.alerts.length <= 31)
  assert.equal(plan.nudgeAt, now + LOOK_AHEAD_MS - DAY_MS)
})

test('a one-off beyond the month also gets a nudge', () => {
  const later = reminder({ at: new Date(now + 40 * DAY_MS).toISOString() })
  const plan = planNativeSchedule([later], [], now)
  assert.equal(plan.alerts.length, 0)
  assert.equal(plan.nudgeAt, now + LOOK_AHEAD_MS - DAY_MS)
})

test('when the limit is reached, the nudge comes before the last scheduled alert', () => {
  // Every day, sent again every 10 minutes nine times: 10 alerts a day.
  const busy = reminder({
    days: [0, 1, 2, 3, 4, 5, 6],
    followUp: { everyMinutes: 10, times: 9 },
  })
  const plan = planNativeSchedule([busy], [], now)
  assert.equal(plan.alerts.length, MAX_SCHEDULED - 1)
  assert.equal(plan.nudgeAt, plan.alerts.at(-1)!.at - DAY_MS)
})
