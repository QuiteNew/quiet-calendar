import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openStore } from '../../server/store.ts'
import type {
  CalendarData,
  Checklist,
  DayChecks,
  Reminder,
} from '../calendar/types.ts'
import {
  emptyHabits,
  setAmount,
  setRestDay,
  setText,
  textOn,
  toggleCheck,
  toggleGoalItem,
} from '../checklists/checklist.ts'
import { changedList } from '../checklists/mergeLists.ts'
import { stampAfter } from '../calendar/stamp.ts'
import { applyIncoming, outgoingChanges, type Change } from './merge.ts'

/** A small random number generator with a seed, so a failure can be rerun. */
function random(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Device {
  data: CalendarData
  seq: number
  /** A sync whose reply hasn't come back yet. */
  waiting?: { sent: Change[]; reply: { seq: number; changes: Change[] } }
  /** How far this device's clock is off, in ms. */
  skew: number
  /** Runs the app from before ticks were put together. */
  old: boolean
}

const empty = (): CalendarData => ({
  reminders: [],
  blocks: [],
  unsynced: [],
  deleted: [],
  checklists: [],
  checks: [],
})

const unsynced = (d: CalendarData, id: string) =>
  d.unsynced.includes(id) ? d.unsynced : [...d.unsynced, id]

/**
 * An entry as it is shown, in a form to compare. When each item was ticked
 * is left out: devices may know that of different items.
 */
const shown = (entry: object) => {
  const x = { ...(entry as DayChecks) }
  delete x.times
  if (x.done) x.done = [...x.done].sort()
  const amounts = Object.entries(x.amounts ?? {}).sort()
  const texts = Object.entries(x.texts ?? {}).sort()
  return JSON.stringify([
    amounts,
    texts,
    Object.entries(x)
      .filter(([key]) => key !== 'amounts' && key !== 'texts')
      .sort(([a], [b]) => a.localeCompare(b)),
  ])
}

/** A checklist in a form to compare, its items in their order. */
const shownList = (list: Checklist) =>
  JSON.stringify([
    list.id,
    list.title,
    list.updatedAt,
    list.items.map((x) => [x.id, x.title, x.since, x.doneOn ?? '']),
  ])

/** Everything a device holds, in a form two devices can be compared by. */
const contents = (d: CalendarData) =>
  JSON.stringify(
    [
      ...[...d.reminders, ...d.checks].map(shown),
      ...d.checklists.map(shownList),
    ].sort(),
  )

/** What a `habit`'s name or a `step`'s tick is, empty when it isn't there. */
const habitState = (d: CalendarData, key: string) => {
  const [what, id] = key.split(' ')
  const item = d.checklists[0]?.items.find((x) => x.id === id)
  return (what === 'step' ? item?.doneOn : item?.title) ?? ''
}

/** What the app from before ticks were put together makes of a reply. */
const applyAsBefore = (d: CalendarData, sent: Change[], all: Change[]) => {
  const mine = new Map(
    [...d.checks, ...d.checklists].map((x) => [x.id, x.updatedAt ?? 0]),
  )
  const kept = all.filter(
    (c) => c.kind === 'reminder' || (mine.get(c.id) ?? 0) <= c.updatedAt,
  )
  const ids = new Set(kept.map((c) => c.id))
  const checks = d.checks.filter((x) => !ids.has(x.id))
  const checklists = d.checklists.filter((x) => !ids.has(x.id))
  // What was edited since it was sent stays to be sent, as it did.
  return applyIncoming({ ...d, checks, checklists }, sent, kept)
}

/** Days three devices change at once, some of them with the older app. */
function run(seeds: number, oldDevices: number) {
  for (let seed = 1; seed <= seeds; seed++) {
    const rand = random(seed)
    const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)]
    const store = openStore(':memory:')
    const devices: Device[] = [0, 1, 2].map((i) => ({
      old: i < oldDevices,
      data: empty(),
      seq: 0,
      // Clocks up to a minute apart, as on phones that haven't set the time.
      skew: Math.floor(rand() * 120_000) - 60_000,
    }))
    let now = 1_000_000
    let made = 0
    // The last change to each item on each day, going by its stamp, worked
    // out apart from the records.
    const last = new Map<string, { at: number; states: string[] }>()
    const takenOff = new Set<string>()
    const stateOf = (c: DayChecks | undefined, item: string) =>
      item === 'rest'
        ? String(!!c?.rest)
        : `${!!c?.done.includes(item)} ${c?.amounts?.[item] ?? 0} ${c?.texts?.[item] ?? ''}`
    const note = (dev: Device, id: string, item: string) => {
      const record = dev.data.checks.find((x) => x.id === id)!
      const key = `${id} ${item}`
      const known = last.get(key)
      const at = record.updatedAt!
      const state = stateOf(record, item)
      if (!known || at > known.at) last.set(key, { at, states: [state] })
      else if (at === known.at) known.states.push(state)
    }
    const edited = (dev: Device, before: CalendarData) => {
      if (!dev.old) return
      // The older app keeps the times it was sent as they were.
      dev.data = {
        ...dev.data,
        checks: dev.data.checks.map((x) => {
          const old = before.checks.find((y) => y.id === x.id)
          return old === x ? x : { ...x, times: old?.times }
        }),
      }
    }

    // Sends what a device has, the server takes it at once, and the reply
    // comes back now or later, while the device keeps changing things.
    const send = (dev: Device, batch: number) => {
      const sent = outgoingChanges(dev.data).slice(0, batch)
      store.apply(sent)
      // The server gives back entries as it got them, from merge.ts.
      const reply = store.changesSince(dev.seq) as {
        seq: number
        changes: Change[]
      }
      dev.waiting = { sent, reply }
    }
    const receive = (dev: Device) => {
      if (!dev.waiting) return
      const { sent, reply } = dev.waiting
      dev.data = dev.old
        ? applyAsBefore(dev.data, sent, reply.changes)
        : applyIncoming(dev.data, sent, reply.changes, now + dev.skew)
      dev.seq = reply.seq
      dev.waiting = undefined
    }

    for (let step = 0; step < 250; step++) {
      now += Math.floor(rand() * 3000)
      const dev = pick(devices)
      const at = now + dev.skew
      const d = dev.data
      const r = rand()
      if (r < 0.15) {
        const id = `r${seed}-${made++}`
        const reminder: Reminder = {
          id,
          title: 'New',
          at: '2026-12-20T09:00:00.000Z',
          updatedAt: at,
        }
        dev.data = {
          ...d,
          reminders: [...d.reminders, reminder],
          unsynced: unsynced(d, id),
        }
      } else if (r < 0.3 && d.reminders.length > 0) {
        const old = pick(d.reminders)
        dev.data = {
          ...d,
          reminders: d.reminders.map((x) =>
            x.id === old.id
              ? { ...x, title: `Edit ${step}`, updatedAt: at }
              : x,
          ),
          unsynced: unsynced(d, old.id),
        }
      } else if (r < 0.38 && d.reminders.length > 0) {
        const old = pick(d.reminders)
        dev.data = {
          ...d,
          reminders: d.reminders.filter((x) => x.id !== old.id),
          deleted: [
            ...d.deleted.filter((x) => x.id !== old.id),
            { id: old.id, kind: 'reminder', updatedAt: at },
          ],
          unsynced: unsynced(d, old.id),
        }
      } else if (r < 0.55) {
        // The same few days on the same list, so devices tick the same record.
        const day = pick(['2026-12-18', '2026-12-19', '2026-12-20'])
        const item = pick(['read', 'walk', 'tea'])
        // Something written down for it, or taken away. The older app can't.
        if (!dev.old && rand() < 0.4) {
          const text = rand() < 0.3 ? '' : `Text ${pick([1, 2, 3])}`
          if (text === textOn(d.checks, 'every-day', day, item)) continue
          dev.data = {
            ...d,
            checks: setText(d.checks, 'every-day', day, item, text, at),
            unsynced: unsynced(d, `every-day@${day}`),
          }
          note(dev, `every-day@${day}`, item)
          continue
        }
        dev.data = {
          ...d,
          checks: toggleCheck(d.checks, 'every-day', day, item, at),
          unsynced: unsynced(d, `every-day@${day}`),
        }
        edited(dev, d)
        note(dev, `every-day@${day}`, item)
      } else if (r < 0.6) {
        const day = pick(['2026-12-18', '2026-12-19'])
        dev.data = {
          ...d,
          checks: setRestDay(d.checks, 'every-day', day, rand() < 0.5, at),
          unsynced: unsynced(d, `every-day@${day}`),
        }
        edited(dev, d)
        const before = d.checks.find((x) => x.id === `every-day@${day}`)
        const after = dev.data.checks.find((x) => x.id === `every-day@${day}`)
        // Set to what it already was, nothing changed.
        if (!!before?.rest !== !!after?.rest) {
          note(dev, `every-day@${day}`, 'rest')
        }
      } else if (r < 0.65) {
        // Something about the habits: one added, renamed, ticked as a step
        // of a goal is, taken off, or all of them turned round.
        const old = d.checklists[0]
        const list = old ?? emptyHabits()
        const what = pick(['add', 'add', 'name', 'done', 'off', 'turn'])
        const item = list.items.length > 0 ? pick(list.items) : undefined
        if (what !== 'add' && !item) continue
        const id = what === 'add' ? `h${seed}-${made++}` : item!.id
        const next: Checklist =
          what === 'add'
            ? {
                ...list,
                items: [...list.items, { id, title: id, since: '2026-12-01' }],
              }
            : what === 'name'
              ? {
                  ...list,
                  items: list.items.map((x) =>
                    x.id === id ? { ...x, title: `Edit ${step}` } : x,
                  ),
                }
              : what === 'done'
                ? toggleGoalItem(list, id, '2026-12-20')
                : what === 'off'
                  ? { ...list, items: list.items.filter((x) => x.id !== id) }
                  : { ...list, items: [...list.items].reverse() }
        const stamp = stampAfter([old?.updatedAt], at)
        dev.data = {
          ...d,
          checklists: [
            dev.old
              ? { ...next, updatedAt: stamp }
              : changedList(old, next, stamp),
          ],
          unsynced: unsynced(d, 'habits'),
        }
        if (what === 'turn') continue
        // Changed elsewhere it can come back, on a device that never heard
        // of the tick it had.
        if (what === 'off') takenOff.add(id)
        const key = `${what === 'done' ? 'step' : 'habit'} ${id}`
        const state = habitState(dev.data, key)
        const known = last.get(key)
        if (!known || stamp > known.at) {
          last.set(key, { at: stamp, states: [state] })
        } else if (stamp === known.at) known.states.push(state)
      } else if (r < 0.72) {
        // A glass more or less of a counted habit.
        const id = pick(['water', 'pages'])
        const habit = {
          id,
          title: id,
          since: '2026-12-01',
          track: { as: 'glass' as const, goal: 4 },
        }
        const record = d.checks.find((x) => x.id === 'habits@2026-12-20')
        const amount = record?.amounts?.[id] ?? 0
        const next = amount === 0 || rand() < 0.7 ? amount + 1 : amount - 1
        if (next > 4) continue
        dev.data = {
          ...d,
          checks: setAmount(d.checks, habit, '2026-12-20', next, at),
          unsynced: unsynced(d, 'habits@2026-12-20'),
        }
        edited(dev, d)
        note(dev, 'habits@2026-12-20', id)
      } else if (r < 0.85) {
        receive(dev)
        send(dev, pick([1, 2, 500]))
      } else {
        receive(dev)
      }
    }

    // Everyone syncs until nothing is left to send, then once more for what
    // the others sent last.
    for (let round = 0; round < 5; round++) {
      for (const dev of devices) {
        receive(dev)
        for (let tries = 0; dev.data.unsynced.length > 0; tries++) {
          assert.ok(
            tries < 5,
            `seed ${seed}: stuck with ${JSON.stringify(dev.data.unsynced)} ${JSON.stringify(outgoingChanges(dev.data))}`,
          )
          send(dev, 500)
          receive(dev)
        }
        send(dev, 500)
        receive(dev)
      }
    }

    const server = JSON.stringify(
      store
        .currentEntries()
        .map(({ kind, data }) =>
          kind === 'checklist'
            ? shownList(data as Checklist)
            : shown(data as object),
        )
        .sort(),
    )
    for (const [i, dev] of devices.entries()) {
      assert.equal(contents(dev.data), server, `seed ${seed}, device ${i}`)
      assert.deepEqual(dev.data.unsynced, [], `seed ${seed}, device ${i}`)
    }
    // And no tick is lost: each item is as its last change left it.
    if (oldDevices > 0) continue
    for (const [key, { states }] of last) {
      const [id, item] = key.split(' ')
      if (id === 'habit' || id === 'step') {
        const state = habitState(devices[0].data, key)
        if (id === 'step' && takenOff.has(item)) continue
        assert.ok(
          states.includes(state),
          `seed ${seed}, ${key}: ${state}, not ${states.join(' or ')}`,
        )
        continue
      }
      const record = devices[0].data.checks.find((x) => x.id === id)
      const state = stateOf(record, item)
      assert.ok(
        states.includes(state),
        `seed ${seed}, ${key}: ${state}, not ${states.join(' or ')}`,
      )
    }
  }
}

test('devices that edit, delete and tick at once end up the same', () => {
  run(200, 0)
})

test('they do too while some still have the app from before', () => {
  run(100, 1)
  run(100, 2)
})
