import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Checklist, DayChecks } from '../src/calendar/types.ts'
import {
  emptyHabits,
  emptyLine,
  emptyStreaks,
} from '../src/checklists/checklist.ts'
import { setLine } from '../src/daily/dayLine.ts'
import { deviceZone } from '../src/calendar/timeZones.ts'
import type { Alert } from '../src/notifications/schedule.ts'
import { pushDueAlerts } from './alerts.ts'
import type { PushSubscriptionData } from './push.ts'
import { openStore } from './store.ts'

const at = Date.parse('2026-12-15T09:00:00Z')
const minute = 60_000

function setUp() {
  const store = openStore(':memory:')
  store.apply([
    {
      id: 'tea',
      kind: 'reminder',
      data: { id: 'tea', title: 'Tea', at: new Date(at).toISOString() },
      updatedAt: 1,
      deleted: false,
    },
  ])
  store.addSubscription({
    endpoint: 'https://push.example.com/a',
    p256dh: 'k',
    auth: 'a',
  })
  const sent: Alert[] = []
  const deliver = async (_s: PushSubscriptionData, alert: Alert) => {
    sent.push(alert)
    return true
  }
  return { store, sent, deliver }
}

test('an alert that came due since the last check is pushed once', async () => {
  const { store, sent, deliver } = setUp()
  await pushDueAlerts(store, at - minute, deliver)
  assert.equal(sent.length, 0)
  await pushDueAlerts(store, at + minute, deliver)
  await pushDueAlerts(store, at + 2 * minute, deliver)
  assert.deepEqual(
    sent.map((a) => a.title),
    ['Tea'],
  )
})

test('a deleted entry is not pushed', async () => {
  const { store, sent, deliver } = setUp()
  await pushDueAlerts(store, at - minute, deliver)
  store.apply([
    { id: 'tea', kind: 'reminder', data: null, updatedAt: 2, deleted: true },
  ])
  await pushDueAlerts(store, at + minute, deliver)
  assert.equal(sent.length, 0)
})

test('a browser that unsubscribed is forgotten', async () => {
  const { store } = setUp()
  await pushDueAlerts(store, at - minute, async () => true)
  await pushDueAlerts(store, at + minute, async () => false)
  assert.deepEqual(store.subscriptions(), [])
})

test('a damaged entry kept from before does not stop the others', async () => {
  const { store, sent, deliver } = setUp()
  store.apply([
    {
      id: 'broken',
      kind: 'reminder',
      data: {
        id: 'broken',
        title: 'Broken',
        at: new Date(at).toISOString(),
        days: [0, 1, 2, 3, 4, 5, 6],
        skipped: 5,
      },
      updatedAt: 1,
      deleted: false,
    },
  ])
  await pushDueAlerts(store, at - minute, deliver)
  await pushDueAlerts(store, at + minute, deliver)
  assert.deepEqual(
    sent.map((a) => a.title),
    ['Tea'],
  )
})

test('a server back after a day pushes the missed alerts as one', async () => {
  const { store, sent, deliver } = setUp()
  await pushDueAlerts(store, at - minute, deliver)
  store.apply(
    ['Gym', 'Bank', 'Post'].map((title, i) => ({
      id: title,
      kind: 'reminder' as const,
      data: {
        id: title,
        title,
        at: new Date(at + (i + 1) * 60 * minute).toISOString(),
        followUp: { everyMinutes: 5, times: 3 },
      },
      updatedAt: 1,
      deleted: false,
    })),
  )
  await pushDueAlerts(store, at + 10 * 60 * minute, deliver)
  assert.deepEqual(
    sent.map((a) => [a.title, a.body]),
    [['You missed 4 alerts', 'Tea, Gym, Bank, Post']],
  )
})

test('each browser gets its alerts by the clock of its device', async () => {
  const store = openStore(':memory:')
  const zone = deviceZone()
  const hour = 60 * minute
  store.apply(
    [
      ['Tea', '10:30', undefined],
      ['Lunch', '12:30', undefined],
      ['Pill', '08:00', [0, 1, 2, 3, 4, 5, 6]],
    ].map(([title, time, days]) => ({
      id: String(title),
      kind: 'reminder' as const,
      data: {
        id: title,
        title,
        at: `2026-12-23T${time}:00+01:00`,
        zone: 'Europe/Berlin',
        ...(days ? { days } : {}),
      },
      updatedAt: 1,
      deleted: false,
    })),
  )
  const browser = (name: string, zone: string, keep = true) =>
    store.addSubscription({
      endpoint: `https://push.example.com/${name}`,
      p256dh: 'k',
      auth: 'a',
      clock: { zone, keep, home: 'Europe/Berlin' },
    })
  const got: string[] = []
  const lookAt = async (time: string) => {
    got.length = 0
    await pushDueAlerts(store, Date.parse(time), async (s, alert) => {
      got.push(`${s.endpoint.split('/').at(-1)}: ${alert.title}`)
      return true
    })
    return [...got].sort()
  }
  browser('home', 'Europe/Berlin')
  browser('tokyo', 'Asia/Tokyo')
  browser('moving', 'Asia/Tokyo', false)
  await lookAt('2026-12-22T23:59:00+09:00')
  // 8:00 in Tokyo is midnight in Berlin.
  assert.deepEqual(await lookAt('2026-12-23T08:00:05+09:00'), ['tokyo: Pill'])
  assert.deepEqual(await lookAt('2026-12-23T08:00:05+01:00'), [
    'home: Pill',
    'moving: Pill',
    'tokyo: Lunch',
    'tokyo: Tea',
  ])
  assert.deepEqual(await lookAt('2026-12-23T11:00:00+01:00'), [
    'home: Tea',
    'moving: Tea',
  ])
  // The one from home lands in New York at 5:00: tea was had already.
  browser('home', 'America/New_York')
  assert.deepEqual(await lookAt('2026-12-23T11:00:00-05:00'), ['moving: Lunch'])
  assert.deepEqual(await lookAt('2026-12-23T12:31:00-05:00'), ['home: Lunch'])
  // And at once in Tokyo, where it is the next morning.
  browser('home', 'Asia/Tokyo')
  const next = await lookAt(
    new Date(Date.parse('2026-12-23T12:31:00-05:00') + 6 * hour).toISOString(),
  )
  assert.deepEqual(next, ['home: Pill', 'tokyo: Pill'])
  assert.equal(deviceZone(), zone)
})

test('a warning about a streak is pushed that day and not after it', async () => {
  const { store, sent, deliver } = setUp()
  const entry = (
    kind: 'checklist' | 'checks',
    data: Checklist | DayChecks,
  ) => ({
    id: data.id,
    kind,
    data,
    updatedAt: 1,
    deleted: false,
  })
  const evening = new Date(2026, 11, 22, 20).getTime()
  const changes = [
    entry('checklist', {
      ...emptyHabits(),
      items: [{ id: 'read', title: 'Reading', since: '2026-12-01' }],
    }),
    entry('checklist', { ...emptyStreaks(), remindAt: '20:00' }),
    ...['2026-12-20', '2026-12-21'].map((day) =>
      entry('checks', {
        id: `habits@${day}`,
        checklist: 'habits',
        day,
        done: ['read'],
      }),
    ),
  ]
  store.apply(changes)
  await pushDueAlerts(store, evening - minute, deliver)
  await pushDueAlerts(store, evening + minute, deliver)
  await pushDueAlerts(store, evening + 2 * minute, deliver)
  assert.deepEqual(
    sent.map((a) => a.body),
    ['Reading: 2 in a row, and still to do today'],
  )
  // The same, on a server that was off until the next morning.
  const late = setUp()
  late.store.apply(changes)
  await pushDueAlerts(late.store, evening - minute, late.deliver)
  await pushDueAlerts(late.store, evening + 10 * 60 * minute, late.deliver)
  assert.deepEqual(late.sent, [])
})

test('the reminder of the line is pushed while there is none', async () => {
  const evening = new Date(2026, 11, 22, 21).getTime()
  const list = { ...emptyLine(), remindAt: '21:00' }
  const kept = (kind: 'checklist' | 'checks', data: Checklist | DayChecks) => ({
    id: data.id,
    kind,
    data,
    updatedAt: 1,
    deleted: false,
  })
  const pushed = async (written: string, now = evening + minute) => {
    const { store, sent, deliver } = setUp()
    const [line] = setLine([], '2026-12-22', written, 1)
    store.apply([kept('checklist', list), kept('checks', line)])
    await pushDueAlerts(store, evening - minute, deliver)
    await pushDueAlerts(store, now, deliver)
    await pushDueAlerts(store, now + minute, deliver)
    return sent.map((a) => a.title)
  }
  assert.deepEqual(await pushed(''), ['One line about today'])
  assert.deepEqual(await pushed('Snow at last.'), [])
  // On a server that was off until the next morning.
  assert.deepEqual(await pushed('', evening + 10 * 60 * minute), [])
})
