import assert from 'node:assert/strict'
import { test } from 'node:test'
import { paused, resumed, started, type Focus } from './focus.ts'
import { focusAlerts, focusAlertsBetween, stillHolds } from './focusAlerts.ts'

const T = new Date(2026, 11, 30, 10).getTime()
const MIN = 60_000
const usual = started('a', { work: 25, rest: 5 }, 'Deep work', T)
const ends = (focus: Focus) =>
  focusAlerts(focus).map((x) => [x.title, (x.at - T) / MIN])

test('it says when the stretch and when the break is over', () => {
  assert.deepEqual(ends(usual), [
    ['Time for a break', 25],
    ['The break is over', 30],
  ])
  const [work, rest] = focusAlerts(usual)
  assert.match(work.body, /^25 minutes on Deep work done\. .* until 10:30/)
  assert.equal(rest.body, 'Ready to focus again?')
  const alone = started('b', { work: 60, rest: 0 }, undefined, T)
  assert.deepEqual(ends(alone), [['Time is up', 60]])
  assert.equal(focusAlerts(alone)[0].body, '1 hour of focus done.')
  assert.deepEqual(focusAlerts(null), [])
})

test('a pause moves both, and there are none while it lasts', () => {
  const stopped = paused(usual, T + 10 * MIN)
  assert.deepEqual(ends(stopped), [])
  const on = resumed(stopped, T + 60 * MIN)
  assert.deepEqual(ends(on), [
    ['Time for a break', 75],
    ['The break is over', 80],
  ])
  // Still the same ones, so none rings twice, but not those of another.
  const keys = (x: Focus) => focusAlerts(x).map((a) => a.key)
  assert.deepEqual(keys(on), keys(usual))
  assert.equal(
    new Set([...keys(usual), ...keys({ ...usual, id: 'b' })]).size,
    4,
  )
})

test('each comes once, and not long after', () => {
  const between = (from: number, to: number, focus: Focus | null = usual) =>
    focusAlertsBetween(focus, T + from * MIN, T + to * MIN).map((x) => x.title)
  assert.deepEqual(between(0, 24.9), [])
  assert.deepEqual(between(24.9, 25), ['Time for a break'])
  assert.deepEqual(between(25, 25.1), [])
  assert.deepEqual(between(29.9, 30), ['The break is over'])
  // The app was closed: only what holds now, and nothing hours later.
  assert.deepEqual(between(20, 28), ['Time for a break'])
  assert.deepEqual(between(20, 32), ['The break is over'])
  assert.deepEqual(between(20, 90), [])
  assert.deepEqual(between(24.9, 25, null), [])
})

test('an alert goes once something else holds', () => {
  const [work, rest] = focusAlerts(usual)
  const holds = (alert = work, minutes = 26, focus: Focus | null = usual) =>
    stillHolds(alert, focus, T + minutes * MIN)
  assert.ok(holds())
  assert.ok(!holds(work, 30))
  assert.ok(holds(rest, 300))
  // Stopped, or started again.
  assert.ok(!holds(work, 26, null))
  assert.ok(!holds(rest, 40, { ...usual, id: 'b', since: T + 39 * MIN }))
  const tea = {
    key: 'tea',
    title: 'Tea',
    body: '',
    at: T,
    entry: { title: '' },
  }
  assert.ok(holds(tea, 26, null))
})
