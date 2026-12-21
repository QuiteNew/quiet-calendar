import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CalendarData } from '../calendar/types.ts'
import {
  applyIncoming,
  outgoingChanges,
  parseSyncReply,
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
  })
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
  const days = 6000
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
