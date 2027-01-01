import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  alertsFrom,
  alertsOnFrom,
  beforeDrafts,
  hasAlert,
  minutesAhead,
  onDrafts,
  type BeforeDraft,
} from './alertTimes.ts'

const typed = (...x: [string, BeforeDraft['unit']][]) =>
  alertsFrom(x.map(([count, unit]) => ({ count, unit })))

test('two alerts are kept with the one closest to the start first', () => {
  const both = { alertMinutesBefore: 60, alertEarlier: 1440 }
  assert.deepEqual(typed(['1', 'hour'], ['1', 'day']), both)
  assert.deepEqual(typed(['1', 'day'], ['1', 'hour']), both)
  // One alone is the first, whichever field it was typed in.
  const one = { alertMinutesBefore: 20, alertEarlier: undefined }
  assert.deepEqual(typed(['20', 'minute'], ['', 'day']), one)
  assert.deepEqual(typed([' ', 'minute'], ['20', 'minute']), one)
  // Twice the same is once, in other words too.
  assert.deepEqual(typed(['60', 'minute'], ['1', 'hour']), {
    alertMinutesBefore: 60,
    alertEarlier: undefined,
  })
  // As it starts counts as an alert, and nothing typed doesn't.
  assert.equal(typed(['0', 'day']).alertMinutesBefore, 0)
  assert.equal(typed(['', 'minute'], ['', 'day']).alertMinutesBefore, undefined)
  assert.equal(typed(['-5', 'minute']).alertMinutesBefore, 0)
})

test('the form starts out with them in the largest unit that fits', () => {
  const shown = (minutes: number) => {
    const [{ count, unit }] = beforeDrafts({ alertMinutesBefore: minutes })
    return `${count} ${unit}`
  }
  assert.equal(shown(0), '0 minute')
  assert.equal(shown(5), '5 minute')
  assert.equal(shown(60), '1 hour')
  assert.equal(shown(90), '90 minute')
  assert.equal(shown(1440), '1 day')
  assert.equal(shown(1500), '25 hour')
  assert.deepEqual(
    beforeDrafts({}).map((x) => x.count),
    ['', ''],
  )
  // Saved without a change, they stay as they were.
  for (const block of [
    { alertMinutesBefore: undefined, alertEarlier: undefined },
    { alertMinutesBefore: 0, alertEarlier: undefined },
    { alertMinutesBefore: 10, alertEarlier: 2880 },
  ]) {
    assert.deepEqual(alertsFrom(beforeDrafts(block)), block)
  }
})

test('an all-day block has two days and times the same way', () => {
  const day = { daysBefore: 0, time: '09:00' }
  const week = { daysBefore: 7, time: '18:30' }
  const both = { alertOn: day, alertOnEarlier: week }
  assert.deepEqual(alertsOnFrom(onDrafts(both)), both)
  assert.deepEqual(alertsOnFrom(onDrafts(both).reverse()), both)
  assert.deepEqual(alertsOnFrom(onDrafts({})), {
    alertOn: undefined,
    alertOnEarlier: undefined,
  })
  // On the same day, the later time is the closest.
  const noon = { daysBefore: 0, time: '12:00' }
  const two = { alertOn: day, alertOnEarlier: noon }
  assert.deepEqual(alertsOnFrom(onDrafts(two)), {
    alertOn: noon,
    alertOnEarlier: day,
  })
  assert.deepEqual(
    alertsOnFrom(onDrafts({ alertOn: day, alertOnEarlier: day })),
    { alertOn: day, alertOnEarlier: undefined },
  )
  assert.equal(minutesAhead(day), -540)
  assert.equal(minutesAhead({ daysBefore: 1, time: '18:00' }), 360)
})

test('a block alerts if it has any for the kind it is', () => {
  const block = { id: 'b', title: 'B', start: '', end: '' }
  assert.equal(hasAlert(block), false)
  assert.equal(hasAlert({ ...block, alertMinutesBefore: 0 }), true)
  const alertOn = { daysBefore: 0, time: '09:00' }
  assert.equal(hasAlert({ ...block, alertOn }), false)
  assert.equal(hasAlert({ ...block, alertOn, allDay: true }), true)
})
