import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayKey } from '../calendar/dates.ts'
import { deviceZone, remindersHere } from '../calendar/timeZones.ts'
import type { Reminder } from '../calendar/types.ts'
import { emptyHabits, emptyLine } from '../checklists/checklist.ts'
import { paused, resumed, started, type Focus } from '../focus/focus.ts'
import {
  ACTION_TYPES,
  nativeScheduler,
  notificationId,
  pressedOnAndroid,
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
  focus: null,
  snooze: 15,
})

/** Keeps the last plan, as localStorage does. */
function memory(saved: string | null = null) {
  return { read: () => saved, write: (text: string) => void (saved = text) }
}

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
  return {
    api,
    titles: () => [...held.values()].map((n) => n.title).sort(),
    held: () => [...held.values()],
  }
}

test('quick changes leave Android with the plan for the latest data', async () => {
  for (let seed = 1; seed <= 200; seed++) {
    const android = fakeAndroid(seed)
    let current = calendar([reminder('tea', 1)])
    const run = nativeScheduler(
      android.api,
      () => current,
      memory(),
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

test('only the reminders of habits get a button, which Android was told of', async () => {
  const android = fakeAndroid(2)
  const since = '2026-12-01'
  const habits = {
    ...emptyHabits(),
    items: [
      { id: 'read', title: 'Read', since, reminders: ['23:00'] },
      {
        id: 'water',
        title: 'Water',
        since,
        reminders: ['23:00'],
        track: { as: 'glass' as const, goal: 8 },
      },
    ],
  }
  const run = nativeScheduler(
    android.api,
    () => ({
      ...calendar([reminder('tea', 1)]),
      lists: {
        checklists: [habits, { ...emptyLine(), remindAt: '23:00' }],
        checks: [],
      },
    }),
    memory(),
    () => now,
  )
  await run()
  const day = dayKey(new Date(now))
  const said = (title: string) => {
    const all = android.held().filter((n) => n.title === title)
    const first = all.sort((a, b) => +a.schedule.at - +b.schedule.at)[0]
    return [first.actionTypeId, first.extra]
  }
  const later = (key: string) => ({ snooze: { key, minutes: 15 } })
  assert.deepEqual(said('Read'), [
    'Done 15',
    { id: 'read', day, ...later(`habit:read@${day}#2300`) },
  ])
  assert.deepEqual(said('Water'), [
    'One more 15',
    { id: 'water', day, ...later(`habit:water@${day}#2300`) },
  ])
  const key = `tea@${now + 60 * 60_000}#0`
  assert.deepEqual(said('tea'), ['Alert 15', later(key)])
  // What a press on each of them means.
  const [, extra] = said('Read') as [string, Scheduled['extra']]
  assert.deepEqual(pressedOnAndroid('note', extra), {
    habit: { id: 'read', day },
  })
  assert.deepEqual(
    pressedOnAndroid('snooze', extra),
    later(`habit:read@${day}#2300`),
  )
  assert.deepEqual(pressedOnAndroid('tap', extra), { line: undefined })
  assert.deepEqual(pressedOnAndroid('tap', { line: day }), { line: day })
  // One without anything is only a tap, whatever Android calls it.
  assert.deepEqual(pressedOnAndroid('note', undefined), {})
  assert.deepEqual(pressedOnAndroid('snooze', undefined), { snooze: undefined })
  // The day whose line it opens, without a button.
  assert.deepEqual(said('One line about today'), [undefined, { line: day }])
  for (const [type, ...titles] of [
    ['Alert 15', 'Snooze 15 minutes'],
    ['Done 15', 'Done', 'Snooze 15 minutes'],
    ['One more 15', 'One more', 'Snooze 15 minutes'],
  ]) {
    const known = ACTION_TYPES.filter((x) => x.id === type)
    assert.equal(known.length, 1)
    assert.deepEqual(
      known[0].actions.map((x) => x.title),
      titles,
    )
    assert.ok(android.held().some((x) => x.actionTypeId === type))
  }
})

test('Android rings at the end of a stretch of focus and of its break', async () => {
  const android = fakeAndroid(3)
  const lengths = { work: 25, rest: 5 }
  let focus: Focus | null = started('a', lengths, 'Essay', now)
  let clock = now
  const scheduler = () =>
    nativeScheduler(
      android.api,
      () => ({ ...calendar([reminder('tea', 1)]), focus }),
      memory(),
      () => clock,
    )
  const run = scheduler()
  const held = () =>
    android
      .held()
      .filter((n) => n.title !== 'tea')
      .map((n) => [n.title, (+n.schedule.at - now) / 60_000])
      .sort()
  await run()
  assert.deepEqual(held(), [
    ['The break is over', 30],
    ['Time for a break', 25],
  ])
  assert.ok(android.titles().includes('tea'))
  // Paused it has none, and in the break only the end of that.
  clock = now + 10 * 60_000
  focus = paused(focus, clock)
  await run()
  assert.deepEqual(held(), [])
  clock = now + 20 * 60_000
  focus = resumed(focus, clock)
  await run()
  assert.deepEqual(held(), [
    ['The break is over', 40],
    ['Time for a break', 35],
  ])
  clock = now + 36 * 60_000
  await run()
  assert.deepEqual(held(), [['The break is over', 40]])
  // Also when nothing is remembered of what has rung.
  await scheduler()()
  assert.deepEqual(held(), [['The break is over', 40]])
  focus = null
  await run()
  assert.deepEqual(held(), [])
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
    memory(),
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

test('what rang before a trip west does not ring at that hour again', async () => {
  const before = deviceZone()
  try {
    const list = ['09:30', '12:30'].map((time) => ({
      id: time,
      title: time,
      at: `2026-12-23T${time}:00+01:00`,
      zone: 'Europe/Berlin',
    }))
    const android = fakeAndroid(3)
    let clock = Date.parse('2026-12-23T09:00:00+01:00')
    // The app may be closed on the way, so only what is saved carries over.
    const saved = memory()
    const openIn = async (zone: string) => {
      process.env.TZ = zone
      const here = { zone, keep: true, home: 'Europe/Berlin' }
      const run = nativeScheduler(
        android.api,
        () => calendar(remindersHere(list, here)),
        saved,
        () => clock,
      )
      await run()
    }
    await openIn('Europe/Berlin')
    assert.deepEqual(android.titles(), ['09:30', '12:30'])
    // 11:00 in Berlin, which is 5:00 in New York: 9:30 has rung.
    clock += 2 * 3_600_000
    await openIn('America/New_York')
    assert.deepEqual(android.titles(), ['12:30'])
    await openIn('America/New_York')
    assert.deepEqual(android.titles(), ['12:30'])
  } finally {
    // Taking TZ away wouldn't bring the zone back.
    process.env.TZ = before
  }
})
