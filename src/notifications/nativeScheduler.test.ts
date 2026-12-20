import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Reminder } from '../calendar/types.ts'
import {
  nativeScheduler,
  notificationId,
  type Calendar,
  type NotificationApi,
  type Scheduled,
} from './nativeScheduler.ts'

const now = Date.parse('2026-12-15T08:00:00Z')
const reminder = (id: string, hours: number): Reminder => ({
  id,
  title: id,
  at: new Date(now + hours * 60 * 60_000).toISOString(),
})
const calendar = (reminders: Reminder[]): Calendar => ({
  reminders,
  blocks: [],
  lists: { checklists: [], checks: [] },
})

/** Android's store of scheduled notifications, answering after a delay. */
function fakeAndroid(seed: number) {
  const held = new Map<number, Scheduled>()
  let s = seed
  const later = () => {
    s = (s * 1103515245 + 12345) % 2147483648
    return new Promise((resolve) => setTimeout(resolve, s % 5))
  }
  const api: NotificationApi = {
    async checkPermissions() {
      await later()
      return { display: 'granted' }
    },
    async getPending() {
      await later()
      return { notifications: [...held.keys()].map((id) => ({ id })) }
    },
    async cancel({ notifications }) {
      await later()
      for (const n of notifications) held.delete(n.id)
    },
    async schedule({ notifications }) {
      await later()
      for (const n of notifications) held.set(n.id, n)
    },
  }
  return { api, titles: () => [...held.values()].map((n) => n.title).sort() }
}

test('quick changes leave Android with the plan for the latest data', async () => {
  for (let seed = 1; seed <= 200; seed++) {
    const android = fakeAndroid(seed)
    let current = calendar([reminder('tea', 1)])
    const run = nativeScheduler(
      android.api,
      () => current,
      () => now,
    )
    const runs = [run()]
    // Edits and the app coming back to the front while a run is out.
    for (const [step, list] of [
      [1, [reminder('tea', 1), reminder('gym', 2)]],
      [2, [reminder('gym', 2)]],
      [3, [reminder('gym', 2), reminder('read', 3)]],
    ] as const) {
      await new Promise((resolve) => setTimeout(resolve, (seed * step) % 4))
      current = calendar([...list])
      runs.push(run())
    }
    await Promise.all(runs)
    assert.deepEqual(android.titles(), ['gym', 'read'], `seed ${seed}`)
  }
})

test('a failed run does not stop the next one', async () => {
  const android = fakeAndroid(1)
  let fail = true
  const api = {
    ...android.api,
    async getPending() {
      if (fail) {
        fail = false
        throw new Error('Android said no')
      }
      return android.api.getPending()
    },
  }
  const run = nativeScheduler(
    api,
    () => calendar([reminder('tea', 1)]),
    () => now,
  )
  const error = console.error
  console.error = () => {}
  await run()
  console.error = error
  await run()
  assert.deepEqual(android.titles(), ['tea'])
})

test('notification ids are whole numbers Android accepts', () => {
  for (const key of ['', 'tea@1#0', 'block:x@5', 'x'.repeat(500)]) {
    const id = notificationId(key)
    assert.ok(Number.isInteger(id) && id >= 0 && id <= 0x7fffffff, key)
  }
})
