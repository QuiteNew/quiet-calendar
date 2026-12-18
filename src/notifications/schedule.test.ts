import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alertsBetween } from './schedule.ts'

test('a repeating block alerts before each of its days', () => {
  // Mondays and Wednesdays 7:00 to 8:00 local time, from Monday 14 December.
  const gym = {
    id: 'gym',
    title: 'Gym',
    start: new Date(2026, 11, 14, 7).toISOString(),
    end: new Date(2026, 11, 14, 8).toISOString(),
    days: [0, 2] as (0 | 2)[],
    alertMinutesBefore: 10,
  }
  const from = new Date(2026, 11, 13).getTime()
  const to = new Date(2026, 11, 21, 6, 50).getTime()
  const alerts = alertsBetween([], [gym], from, to)
  assert.deepEqual(
    alerts.map((a) => [new Date(a.at).getDate(), new Date(a.at).getHours()]),
    [
      [14, 6],
      [16, 6],
      [21, 6],
    ],
  )
  assert.equal(new Date(alerts[0].at).getMinutes(), 50)
  assert.equal(new Set(alerts.map((a) => a.key)).size, 3)
})
