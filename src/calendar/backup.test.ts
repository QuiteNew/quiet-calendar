import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  PARTS,
  importBackup,
  makeBackup,
  parseBackup,
  type Backup,
  type Part,
} from './backup.ts'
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

test('checklists and their ticks come back from a backup', () => {
  const list = {
    id: 'every-day',
    title: 'Every day',
    kind: 'forever' as const,
    items: [{ id: 'read', title: 'Read', since: '2026-12-18' }],
    updatedAt: 10,
  }
  const ticks = {
    id: 'every-day@2026-12-18',
    checklist: 'every-day',
    day: '2026-12-18',
    done: ['read'],
    updatedAt: 10,
  }
  const backup = backupOf({ checklists: [list], checks: [ticks] })
  const result = importBackup(data(), backup, 99)
  assert.deepEqual(result.data.checklists, [{ ...list, updatedAt: 99 }])
  assert.deepEqual(result.data.checks, [{ ...ticks, updatedAt: 99 }])
  // The checklist is counted as one, a day's ticks aren't counted.
  assert.equal(result.addedLists, 1)
  assert.equal(result.added, 0)
})

test('a backup from before checklists still imports', () => {
  const old = JSON.stringify({
    app: 'quiet-calendar',
    version: 1,
    exportedAt: '2026-12-15T10:00:00.000Z',
    reminders: [tea],
    blocks: [],
  })
  const backup = parseBackup(old) as Backup
  assert.equal(typeof backup, 'object')
  const result = importBackup(data(), backup, 99)
  assert.equal(result.data.reminders.length, 1)
  assert.deepEqual(result.data.checklists, [])
})

test('a backup with an entry the app could not show is refused', () => {
  const backup = (over: object) =>
    JSON.stringify({
      app: 'quiet-calendar',
      version: 1,
      reminders: [],
      blocks: [],
      ...over,
    })
  assert.equal(
    typeof parseBackup(backup({ reminders: [{ ...tea, days: 'mon' }] })),
    'string',
  )
  assert.equal(
    typeof parseBackup(backup({ blocks: [{ ...gym, end: gym.start }] })),
    'string',
  )
  assert.equal(
    typeof parseBackup(
      backup({
        checklists: [
          { id: 'x', title: 'X', kind: 'forever', items: [], remindAt: 9 },
        ],
      }),
    ),
    'string',
  )
  assert.equal(
    typeof parseBackup(backup({ reminders: [tea], blocks: [gym] })),
    'object',
  )
})

const list = {
  id: 'every-day',
  title: 'Every day',
  kind: 'forever' as const,
  items: [{ id: 'read', title: 'Read', since: '2026-12-18' }],
  updatedAt: 10,
}
const ticks = {
  id: 'every-day@2026-12-18',
  checklist: 'every-day',
  day: '2026-12-18',
  done: ['read'],
  rest: true,
  updatedAt: 10,
}
const everything = data({
  reminders: [tea],
  blocks: [gym],
  checklists: [list],
  checks: [ticks],
})
const settings = {
  palette: 'plum',
  theme: 'dark',
  weekStart: 'sunday',
  serverUrl: 'https://calendar.example.com',
}

test('a backup holds only the parts chosen', () => {
  const only = (parts: Part[]) =>
    parseBackup(makeBackup(everything, parts, settings)) as Backup
  const reminders = only(['reminders'])
  assert.deepEqual(reminders.parts, ['reminders'])
  assert.deepEqual(reminders.reminders, [tea])
  assert.equal(reminders.blocks, undefined)
  assert.equal(reminders.settings, undefined)

  const habits = only(['habits'])
  assert.deepEqual(habits.checklists, [list])
  assert.deepEqual(habits.checks, [ticks])
  assert.equal(habits.reminders, undefined)

  const all = only([...PARTS])
  assert.deepEqual(all.parts, [...PARTS])
  assert.deepEqual(all.settings, settings)
  assert.deepEqual(all.blocks, [gym])
})

test('settings in a backup never carry the sync token', () => {
  const text = makeBackup(everything, ['settings'], settings)
  assert.ok(!/token/i.test(text))
  assert.deepEqual((parseBackup(text) as Backup).settings, settings)
})

test('importing brings in only the parts chosen', () => {
  const backup = parseBackup(makeBackup(everything)) as Backup
  const some = importBackup(data(), backup, 99, ['blocks', 'habits'])
  assert.deepEqual(some.data.reminders, [])
  assert.equal(some.data.blocks.length, 1)
  assert.equal(some.data.checklists.length, 1)
  assert.equal(some.data.checks[0].rest, true)
})

test('a backup that lists a part it lacks, or newer than this app, is refused', () => {
  const file = (over: object) =>
    JSON.stringify({ app: 'quiet-calendar', version: 2, parts: [], ...over })
  assert.equal(typeof parseBackup(file({ parts: ['reminders'] })), 'string')
  assert.equal(
    typeof parseBackup(file({ parts: ['habits'], checklists: [] })),
    'string',
  )
  assert.equal(typeof parseBackup(file({ parts: ['settings'] })), 'string')
  assert.equal(
    typeof parseBackup(file({ parts: ['settings'], settings: { theme: 5 } })),
    'string',
  )
  assert.equal(typeof parseBackup(file({ parts: 'reminders' })), 'string')
  assert.equal(typeof parseBackup(file({ version: 3 })), 'string')
  // A part a newer version adds is left out, the rest still reads.
  const newer = parseBackup(file({ parts: ['notes', 'blocks'], blocks: [gym] }))
  assert.deepEqual((newer as Backup).parts, ['blocks'])
})

test('a backup from before parts reads as the whole calendar', () => {
  const old = JSON.stringify({
    app: 'quiet-calendar',
    version: 1,
    exportedAt: '2026-12-19T10:00:00.000Z',
    reminders: [tea],
    blocks: [gym],
    checklists: [list],
    checks: [ticks],
  })
  const backup = parseBackup(old) as Backup
  assert.deepEqual(backup.parts, ['reminders', 'blocks', 'habits'])
  const result = importBackup(data(), backup, 99)
  assert.equal(result.added, 2)
  assert.equal(result.addedLists, 1)
})
