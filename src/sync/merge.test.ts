import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CalendarData } from '../calendar/types.ts'
import {
  MAX_CHANGE_BYTES,
  applyIncoming,
  nextBatch,
  outgoingChanges,
  parseSyncReply,
  startedOver,
  waitingMark,
  type Change,
} from './merge.ts'

const data = (over: Partial<CalendarData> = {}): CalendarData => ({
  reminders: [],
  blocks: [],
  unsynced: [],
  deleted: [],
  checklists: [],
  checks: [],
  ...over,
})

const list = {
  id: 'every-day',
  title: 'Every day',
  kind: 'forever' as const,
  items: [{ id: 'read', title: 'Read', since: '2026-12-18' }],
  updatedAt: 5,
}
const ticks = (done: string[], updatedAt: number) => ({
  id: 'every-day@2026-12-18',
  checklist: 'every-day',
  day: '2026-12-18',
  done,
  updatedAt,
})

test('checklists and ticks go out with their kind', () => {
  const changes = outgoingChanges(
    data({
      checklists: [list],
      checks: [ticks(['read'], 6)],
      unsynced: ['every-day', 'every-day@2026-12-18'],
    }),
  )
  assert.deepEqual(
    changes.map((c) => [c.id, c.kind, c.updatedAt]),
    [
      ['every-day', 'checklist', 5],
      ['every-day@2026-12-18', 'checks', 6],
    ],
  )
})

test('newer ticks from another device replace the day, older ones do not', () => {
  const here = data({ checklists: [list], checks: [ticks(['read'], 6)] })
  const change = (done: string[], updatedAt: number): Change => ({
    id: 'every-day@2026-12-18',
    kind: 'checks',
    data: ticks(done, updatedAt),
    updatedAt,
    deleted: false,
  })
  assert.deepEqual(applyIncoming(here, [], [change([], 7)]).checks[0].done, [])
  assert.deepEqual(applyIncoming(here, [], [change([], 4)]).checks[0].done, [
    'read',
  ])
  // The rest of the data is kept as it was.
  assert.deepEqual(applyIncoming(here, [], [change([], 7)]).checklists, [list])
})

test('an unknown kind from a newer app is left alone', () => {
  const here = data({ checklists: [list] })
  const after = applyIncoming(
    here,
    [],
    [
      {
        id: 'x',
        kind: 'something' as never,
        data: null,
        updatedAt: 1,
        deleted: false,
      },
    ],
  )
  assert.deepEqual(after, here)
})

test('an incoming entry the app could not show is left out', () => {
  const tea = { id: 'tea', title: 'Tea', at: '2026-12-18T09:00:00.000Z' }
  const incoming: Change[] = [
    {
      id: 'tea',
      kind: 'reminder',
      data: { ...tea, days: 'mon' } as never,
      updatedAt: 9,
      deleted: false,
    },
    {
      id: 'every-day',
      kind: 'checklist',
      data: list,
      updatedAt: 9,
      deleted: false,
    },
  ]
  const next = applyIncoming(
    data({ reminders: [{ ...tea, updatedAt: 1 }] }),
    [],
    incoming,
  )
  assert.deepEqual(next.reminders, [{ ...tea, updatedAt: 1 }])
  assert.deepEqual(next.checklists, [{ ...list, updatedAt: 9 }])
})

test('a reply from the sync server is checked before it is used', () => {
  const change = {
    id: 'tea',
    kind: 'reminder',
    data: { title: 'Tea' },
    updatedAt: 1,
    deleted: false,
  }
  const gone = { ...change, data: null, deleted: true }
  const later = { ...change, kind: 'note' }
  assert.deepEqual(parseSyncReply({ seq: 4, changes: [change, gone, later] }), {
    seq: 4,
    changes: [change, gone, later],
    more: false,
  })
  // Another part waiting; anything but true means none, as from an older
  // server that sends everything at once.
  assert.equal(parseSyncReply({ seq: 4, changes: [], more: true })?.more, true)
  assert.equal(
    parseSyncReply({ seq: 4, changes: [], more: 'yes' })?.more,
    false,
  )
  const broken: unknown[] = [
    null,
    'text',
    [1, 2],
    {},
    { seq: '4', changes: [] },
    { seq: -1, changes: [] },
    { seq: 1.5, changes: [] },
    { seq: 4, changes: {} },
    { seq: 4, changes: [null] },
    { seq: 4, changes: [{ ...change, id: 5 }] },
    { seq: 4, changes: [{ ...change, updatedAt: 'now' }] },
    { seq: 4, changes: [{ ...change, updatedAt: NaN }] },
    { seq: 4, changes: [{ ...change, deleted: 'no' }] },
    { seq: 4, changes: [{ ...change, data: null }] },
  ]
  for (const body of broken) {
    assert.equal(parseSyncReply(body), null, JSON.stringify(body))
  }
})

test('a new device takes in years of entries in moments', () => {
  // Not back to 2011, when Samoa left out a day.
  const days = 5000
  const incoming: Change[] = Array.from({ length: days }, (_, d) => {
    const day = new Date(2026, 11, 20 - d).toLocaleDateString('sv')
    const id = `every-day@${day}`
    return {
      id,
      kind: 'checks',
      data: { id, checklist: 'every-day', day, done: ['read'] },
      updatedAt: 5,
      deleted: false,
    }
  })
  const started = performance.now()
  const here = applyIncoming(data(), [], incoming)
  const out = outgoingChanges({ ...here, unsynced: incoming.map((c) => c.id) })
  // Searching every list for each change took seconds for a few years.
  assert.ok(performance.now() - started < 100)
  assert.equal(here.checks.length, days)
  assert.equal(out.length, days)
})

/** A reminder change with a note of `note`. */
const noted = (i: number, note: string): Change => ({
  id: `r${i}`,
  kind: 'reminder',
  data: {
    id: `r${i}`,
    title: `R${i}`,
    at: '2026-12-21T09:00:00.000Z',
    description: note,
  },
  updatedAt: i,
  deleted: false,
})

/** Sends everything batch by batch, as syncs do, and checks each request. */
function sendAll(changes: Change[]) {
  const sent: string[] = []
  let left = changes
  let tooLarge: Change[] = []
  for (let round = 0; round < 10_000; round++) {
    const next = nextBatch(left)
    tooLarge = next.tooLarge
    if (next.batch.length === 0) break
    const body = JSON.stringify({ since: 123_456_789, changes: next.batch })
    assert.ok(new TextEncoder().encode(body).length <= 1024 * 1024)
    assert.ok(next.batch.length <= 1000)
    sent.push(...next.batch.map((c) => c.id))
    const gone = new Set(next.batch.map((c) => c.id))
    left = left.filter((c) => !gone.has(c.id))
  }
  return { sent, tooLarge: tooLarge.map((c) => c.id) }
}

test('long notes go in batches the server takes', () => {
  // 600 notes of 3000 characters were sent as one request of 1.6 MB, which
  // the server refused every time.
  const changes = Array.from({ length: 600 }, (_, i) =>
    noted(i, 'Notes. '.repeat(430)),
  )
  const { sent, tooLarge } = sendAll(changes)
  assert.deepEqual(
    sent,
    changes.map((c) => c.id),
  )
  assert.deepEqual(tooLarge, [])
})

test('batches are measured in bytes, not characters', () => {
  // Three bytes a character: counting characters would let 1.5 MB through.
  const changes = Array.from({ length: 300 }, (_, i) =>
    noted(i, '日記'.repeat(1500)),
  )
  const { sent } = sendAll(changes)
  assert.equal(sent.length, 300)
  assert.ok(nextBatch(changes).batch.length < 300)
})

test('many small changes go 500 at a time', () => {
  const changes = Array.from({ length: 1700 }, (_, i) => noted(i, ''))
  assert.equal(nextBatch(changes).batch.length, 500)
  assert.equal(sendAll(changes).sent.length, 1700)
  // Says when more are left, so the next batch can follow right away.
  assert.equal(nextBatch(changes).more, true)
  assert.equal(nextBatch(changes.slice(0, 500)).more, false)
  assert.equal(nextBatch([]).more, false)
})

test('a change too large to send stays behind, and the rest still go', () => {
  const huge = noted(1, 'x'.repeat(MAX_CHANGE_BYTES))
  const big = noted(2, 'y'.repeat(MAX_CHANGE_BYTES - 200))
  const small = [noted(3, 'a'), noted(4, 'b')]
  const { sent, tooLarge } = sendAll([huge, small[0], big, small[1]])
  assert.deepEqual(tooLarge, ['r1'])
  // The big one fits on its own, so it goes in a request of its own.
  assert.deepEqual(sent, ['r3', 'r2', 'r4'])
  assert.deepEqual(
    nextBatch([small[0], big]).batch.map((c) => c.id),
    ['r3'],
  )
  // One left behind for good isn't more to send, or syncs would never stop.
  assert.equal(nextBatch([huge, small[0]]).more, false)
})

test('a sync that changes nothing keeps the calendar as it was', () => {
  const tea = {
    id: 'tea',
    title: 'Tea',
    at: '2026-12-21T09:00:00Z',
    updatedAt: 4,
  }
  const here = data({ reminders: [tea], checklists: [list], unsynced: [] })
  // Nothing sent and nothing new: the same calendar, so nothing is redrawn,
  // worked out again or saved.
  assert.equal(applyIncoming(here, [], []), here)
  // An older version from the server changes nothing either.
  const older = {
    id: 'tea',
    kind: 'reminder' as const,
    data: { ...tea, title: 'Old' },
    updatedAt: 3,
    deleted: false,
  }
  assert.equal(applyIncoming(here, [], [older]), here)
  // New ticks leave the other lists as they were.
  const after = applyIncoming(
    here,
    [],
    [
      {
        id: ticks(['read'], 6).id,
        kind: 'checks',
        data: ticks(['read'], 6),
        updatedAt: 6,
        deleted: false,
      },
    ],
  )
  assert.equal(after.checks.length, 1)
  assert.equal(after.reminders, here.reminders)
  assert.equal(after.checklists, here.checklists)
  assert.equal(after.unsynced, here.unsynced)
})

test('a server that lost what it had is noticed', () => {
  const reply = (seq: number, server?: string) =>
    parseSyncReply({ seq, changes: [], server })!
  const known = { seq: 40, serverId: 'one' }
  assert.equal(startedOver(known, reply(40, 'one')), false)
  assert.equal(startedOver(known, reply(55, 'one')), false)
  // A new install, even once it has more changes than the old one had.
  assert.equal(startedOver(known, reply(3, 'two')), true)
  assert.equal(startedOver(known, reply(90, 'two')), true)
  // The same one, put back from an older copy.
  assert.equal(startedOver(known, reply(12, 'one')), true)
  // The first sync, and servers that don't say which they are.
  assert.equal(startedOver({ seq: 0 }, reply(0, 'one')), false)
  assert.equal(startedOver({ seq: 40 }, reply(41, 'one')), false)
  assert.equal(startedOver(known, reply(41)), false)
})

test('another edit of an entry already waiting is noticed', () => {
  const tea = (updatedAt: number) =>
    data({
      reminders: [
        { id: 'tea', title: 'Tea', at: '2026-12-24T09:00:00Z', updatedAt },
      ],
      unsynced: ['tea'],
    })
  assert.equal(waitingMark(data()), 0)
  assert.notEqual(waitingMark(tea(5)), 0)
  assert.notEqual(waitingMark(tea(5)), waitingMark(tea(6)))
  // An entry that can't be sent waits on without starting sync after sync.
  assert.equal(waitingMark(tea(5)), waitingMark(tea(5)))
})
