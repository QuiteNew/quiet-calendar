import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importBackup, makeBackup, parseBackup, type Backup } from './backup.ts'
import type { CalendarData } from './types.ts'

const tea = {
  id: 'tea',
  title: 'Tea',
  at: '2026-12-15T09:00:00.000Z',
  updatedAt: 10,
}
const gym = {
  id: 'gym',
  title: 'Gym',
  start: '2026-12-15T17:00:00.000Z',
  end: '2026-12-15T18:00:00.000Z',
  updatedAt: 10,
}
const data = (over: Partial<CalendarData> = {}): CalendarData => ({
  reminders: [],
  blocks: [],
  unsynced: [],
  deleted: [],
  checklists: [],
  checks: [],
  ...over,
})
const backupOf = (over: Partial<CalendarData>) =>
  parseBackup(makeBackup(data(over))) as Backup

test('a backup reads back what was saved', () => {
  const backup = backupOf({ reminders: [tea], blocks: [gym] })
  assert.deepEqual(backup.reminders, [tea])
  assert.deepEqual(backup.blocks, [gym])
})

test('other files are refused with a message', () => {
  assert.equal(typeof parseBackup('not json'), 'string')
  assert.equal(typeof parseBackup('{"reminders":[]}'), 'string')
  const damaged = JSON.stringify({
    app: 'quiet-calendar',
    version: 1,
    reminders: [{ id: 'x' }],
    blocks: [],
  })
  assert.equal(typeof parseBackup(damaged), 'string')
})

test('missing entries are added, even ones deleted since', () => {
  const now = 99
  const result = importBackup(
    data({ deleted: [{ id: 'tea', kind: 'reminder', updatedAt: 50 }] }),
    backupOf({ reminders: [tea], blocks: [gym] }),
    now,
  )
  assert.equal(result.added, 2)
  assert.equal(result.data.reminders[0].updatedAt, now)
  assert.deepEqual(result.data.deleted, [])
  assert.deepEqual(result.data.unsynced, ['tea', 'gym'])
})

test('an entry is only replaced by a newer version', () => {
  const newer = { ...tea, title: 'Green tea', updatedAt: 20 }
  const kept = importBackup(
    data({ reminders: [newer] }),
    backupOf({ reminders: [tea] }),
  )
  assert.equal(kept.updated, 0)
  assert.equal(kept.data.reminders[0].title, 'Green tea')

  const replaced = importBackup(
    data({ reminders: [tea] }),
    backupOf({ reminders: [newer] }),
  )
  assert.equal(replaced.updated, 1)
  assert.equal(replaced.data.reminders[0].title, 'Green tea')
})
