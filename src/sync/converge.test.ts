import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openStore } from '../../server/store.ts'
import type { CalendarData, Reminder } from '../calendar/types.ts'
import { setRestDay, toggleCheck } from '../checklists/checklist.ts'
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

/** Everything a device holds, in a form two devices can be compared by. */
const contents = (d: CalendarData) =>
  JSON.stringify(
    [...d.reminders, ...d.checks]
      .map((x) => JSON.stringify(x, Object.keys(x).sort()))
      .sort(),
  )

test('devices that edit, delete and tick at once end up the same', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const rand = random(seed)
    const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)]
    const store = openStore(':memory:')
    const devices: Device[] = [0, 1, 2].map(() => ({
      data: empty(),
      seq: 0,
      // Clocks up to a minute apart, as on phones that haven't set the time.
      skew: Math.floor(rand() * 120_000) - 60_000,
    }))
    let now = 1_000_000
    let made = 0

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
      dev.data = applyIncoming(dev.data, sent, reply.changes)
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
        dev.data = {
          ...d,
          checks: toggleCheck(d.checks, 'every-day', day, item, at),
          unsynced: unsynced(d, `every-day@${day}`),
        }
      } else if (r < 0.6) {
        const day = pick(['2026-12-18', '2026-12-19'])
        dev.data = {
          ...d,
          checks: setRestDay(d.checks, 'every-day', day, rand() < 0.5, at),
          unsynced: unsynced(d, `every-day@${day}`),
        }
      } else if (r < 0.8) {
        receive(dev)
        send(dev, pick([1, 2, 500]))
      } else {
        receive(dev)
      }
    }

    // Everyone syncs until nothing is left to send, then once more for what
    // the others sent last.
    for (let round = 0; round < 3; round++) {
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
        .filter((x) => x.kind === 'reminder' || x.kind === 'checks')
        .map(({ data }) =>
          JSON.stringify(data, Object.keys(data as object).sort()),
        )
        .sort(),
    )
    for (const [i, dev] of devices.entries()) {
      assert.equal(contents(dev.data), server, `seed ${seed}, device ${i}`)
      assert.deepEqual(dev.data.unsynced, [], `seed ${seed}, device ${i}`)
    }
  }
})
