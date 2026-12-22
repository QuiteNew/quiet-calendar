import assert from 'node:assert/strict'
import { test } from 'node:test'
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
