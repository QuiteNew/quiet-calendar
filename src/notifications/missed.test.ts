import assert from 'node:assert/strict'
import { test } from 'node:test'
import { notifications, withoutRepeats } from './missed.ts'
import { alertsBetween } from './schedule.ts'

const day = (h: number, m = 0) => new Date(2026, 11, 22, h, m)
const reminder = (title: string, h: number, again = 0) => ({
  id: title,
  title,
  at: day(h).toISOString(),
  ...(again > 0 ? { followUp: { everyMinutes: 10, times: again } } : {}),
})
const titles = (alerts: { title: string }[]) => alerts.map((a) => a.title)

test('alerts on time are shown as they come, sent again or not', () => {
  const tea = [reminder('Tea', 9, 2)]
  for (const [m, title] of [
    [0, 'Tea'],
    [10, 'Tea (again)'],
    [20, 'Tea (again)'],
  ] as const) {
    const now = day(9, m).getTime() + 5000
    const due = alertsBetween(tea, [], now - 10_000, now)
    assert.deepEqual(titles(notifications(due, now)), [title])
  }
})

test('a reminder missed with all its follow-ups shows once a day', () => {
  const from = day(0).getTime()
  const tea = { ...reminder('Tea', 9, 5), days: [0, 1, 2, 3, 4, 5, 6] as const }
  const due = alertsBetween(
    [{ ...tea, days: [...tea.days] }],
    [],
    from,
    from + 2 * 24 * 3_600_000,
  )
  assert.equal(due.length, 12)
  assert.deepEqual(titles(withoutRepeats(due)), ['Tea', 'Tea'])
})

test('many missed alerts make one notification, and new ones their own', () => {
  const now = day(18).getTime() + 5000
  const list = ['Tea', 'Gym', 'Bank', 'Post', 'Call'].map((t, i) =>
    reminder(t, 9 + i, 3),
  )
  const from = day(0).getTime()
  const few = alertsBetween(list.slice(0, 3), [], from, now)
  assert.deepEqual(titles(notifications(few, now)), ['Tea', 'Gym', 'Bank'])

  const all = [...list, reminder('Dinner', 18)]
  const [summary, ...rest] = notifications(
    alertsBetween(all, [], from, now),
    now,
  )
  assert.equal(summary.title, 'You missed 5 alerts')
  assert.equal(summary.body, 'Tea, Gym, Bank, Post and 1 more')
  assert.deepEqual(titles(rest), ['Dinner'])
})
