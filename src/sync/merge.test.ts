import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CalendarData } from '../calendar/types.ts'
import { applyIncoming, outgoingChanges, type Change } from './merge.ts'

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
