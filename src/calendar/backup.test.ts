import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  PARTS,
  importBackup,
  makeBackup,
  parseBackup,
  replaceFromBackup,
  type Backup,
  type Part,
} from './backup.ts'
import { openStore } from '../../server/store.ts'
import { outgoingChanges } from '../sync/merge.ts'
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
  weekNumbers: 'on',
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

test('replacing a part makes it what the file holds and leaves the rest', () => {
  const walk = { ...tea, id: 'walk', title: 'Walk' }
  const fromFile = { ...tea, title: 'Green tea', updatedAt: 5 }
  const backup = parseBackup(
    makeBackup(data({ reminders: [fromFile] }), ['reminders']),
  ) as Backup
  const result = replaceFromBackup(
    data({
      reminders: [tea, walk],
      blocks: [gym],
      deleted: [{ id: 'old', kind: 'block', updatedAt: 3 }],
    }),
    backup,
    ['reminders', 'blocks'],
    99,
  )
  assert.deepEqual(result.data.reminders, [{ ...fromFile, updatedAt: 99 }])
  // Blocks weren't in the file, so they stay even though they were chosen.
  assert.deepEqual(result.data.blocks, [gym])
  assert.deepEqual(result.data.deleted, [
    { id: 'old', kind: 'block', updatedAt: 3 },
    { id: 'walk', kind: 'reminder', updatedAt: 99 },
  ])
  assert.deepEqual(result.data.unsynced.sort(), ['tea', 'walk'])
  assert.equal(result.removed, 1)
  assert.equal(result.brought, 1)
  // Tea here differs from the file's Green tea; its change time doesn't count.
  assert.equal(result.changed, 1)
  const same = replaceFromBackup(
    data({ reminders: [{ ...fromFile, updatedAt: 1 }] }),
    backup,
    ['reminders'],
  )
  assert.equal(same.changed, 0)
})

test('replacing checklists takes their ticks and days off with them', () => {
  const other = { ...list, id: 'gym-list', title: 'Gym' }
  const otherTicks = {
    ...ticks,
    id: 'gym-list@2026-12-18',
    checklist: 'gym-list',
  }
  const backup = parseBackup(
    makeBackup(data({ checklists: [list], checks: [] }), ['habits']),
  ) as Backup
  const result = replaceFromBackup(
    data({ checklists: [list, other], checks: [ticks, otherTicks] }),
    backup,
    ['habits'],
    99,
  )
  assert.deepEqual(
    result.data.checklists.map((x) => x.id),
    ['every-day'],
  )
  assert.deepEqual(result.data.checks, [])
  assert.deepEqual(result.data.deleted.map((x) => `${x.kind}:${x.id}`).sort(), [
    'checklist:gym-list',
    'checks:every-day@2026-12-18',
    'checks:gym-list@2026-12-18',
  ])
  assert.equal(result.removed, 1)
})

test('an entry deleted here and in the file comes back when replacing', () => {
  const backup = parseBackup(
    makeBackup(data({ reminders: [tea] }), ['reminders']),
  ) as Backup
  const result = replaceFromBackup(
    data({ deleted: [{ id: 'tea', kind: 'reminder', updatedAt: 50 }] }),
    backup,
    ['reminders'],
    99,
  )
  assert.deepEqual(result.data.deleted, [])
  assert.deepEqual(result.data.reminders, [{ ...tea, updatedAt: 99 }])
})

test('after a replace and a sync, the server holds what the file held', () => {
  const store = openStore(':memory:')
  const walk = { ...tea, id: 'walk', title: 'Walk', updatedAt: 40 }
  // Another device synced its versions earlier, some newer than the file's.
  store.apply(
    [tea, walk].map((r) => ({
      id: r.id,
      kind: 'reminder' as const,
      data: { ...r, updatedAt: 40 },
      updatedAt: 40,
      deleted: false,
    })),
  )
  const backup = parseBackup(
    makeBackup(data({ reminders: [{ ...tea, title: 'Old tea' }] }), [
      'reminders',
    ]),
  ) as Backup
  const here = replaceFromBackup(
    data({ reminders: [walk, { ...tea, updatedAt: 40 }] }),
    backup,
    ['reminders'],
    99,
  ).data
  store.apply(outgoingChanges(here))
  assert.deepEqual(
    store.currentEntries().map((e) => (e.data as { title: string }).title),
    ['Old tea'],
  )
})

test('a backup that uses an id twice is refused', () => {
  const file = (over: object) =>
    JSON.stringify({
      app: 'quiet-calendar',
      version: 2,
      parts: ['reminders', 'blocks'],
      reminders: [],
      blocks: [],
      ...over,
    })
  assert.equal(
    typeof parseBackup(file({ reminders: [tea, { ...tea, title: 'Two' }] })),
    'string',
  )
  assert.equal(
    typeof parseBackup(
      file({ reminders: [tea], blocks: [{ ...gym, id: 'tea' }] }),
    ),
    'string',
  )
})

test('an entry whose id is taken here by another kind is skipped', () => {
  const clash = { ...gym, id: 'tea' }
  const backup = parseBackup(
    makeBackup(data({ blocks: [clash, { ...gym, id: 'run' }] }), ['blocks']),
  ) as Backup
  const here = data({ reminders: [tea] })
  const added = importBackup(here, backup, 99)
  assert.deepEqual(
    added.data.blocks.map((x) => x.id),
    ['run'],
  )
  assert.equal(added.skipped, 1)
  const replaced = replaceFromBackup(here, backup, ['blocks'], 99)
  assert.deepEqual(
    replaced.data.blocks.map((x) => x.id),
    ['run'],
  )
  assert.equal(replaced.skipped, 1)
  assert.deepEqual(replaced.data.reminders, [tea])
  // When reminders are replaced too, their ids are free for the file's.
  const both = parseBackup(
    makeBackup(data({ reminders: [], blocks: [clash] }), [
      'reminders',
      'blocks',
    ]),
  ) as Backup
  const swapped = replaceFromBackup(here, both, ['reminders', 'blocks'], 99)
  assert.equal(swapped.skipped, 0)
  assert.deepEqual(
    swapped.data.blocks.map((x) => x.id),
    ['tea'],
  )
})

test('a backup of years of entries imports in moments', () => {
  const days = 10 * 365
  const dayOf = (d: number) =>
    new Date(2026, 11, 20 - d).toLocaleDateString('sv')
  const big = data({
    reminders: Array.from({ length: 1500 }, (_, i) => ({
      ...tea,
      id: `r${i}`,
    })),
    blocks: Array.from({ length: 3000 }, (_, i) => ({ ...gym, id: `b${i}` })),
    checklists: [list],
    checks: Array.from({ length: days }, (_, d) => ({
      ...ticks,
      id: `every-day@${dayOf(d)}`,
      day: dayOf(d),
    })),
  })
  const backup = parseBackup(makeBackup(big)) as Backup
  const started = performance.now()
  const result = importBackup(data(), backup, 99)
  // Searching for each entry among the others took about 170 ms here, and
  // grew with the square of the entries: almost three seconds for ten years
  // of everything. Looked up by id it takes a few.
  assert.ok(performance.now() - started < 100)
  assert.equal(result.added, 4500)
  assert.equal(result.data.checks.length, days)
})

test('a file brought in goes after versions a clock ahead stamped here', () => {
  const ahead = 5000
  // Tea was deleted here by a clock ahead; gym was changed by one.
  const here = data({
    blocks: [{ ...gym, title: 'Gym here', updatedAt: ahead }],
    deleted: [{ id: 'tea', kind: 'reminder', updatedAt: ahead }],
  })
  const file = backupOf({ reminders: [tea], blocks: [gym] })
  const added = importBackup(here, file, 100).data
  assert.equal(added.reminders[0].updatedAt, ahead + 1)
  const replaced = replaceFromBackup(here, file, PARTS, 100).data
  assert.equal(replaced.reminders[0].updatedAt, ahead + 1)
  assert.equal(replaced.blocks[0].title, 'Gym')
  assert.equal(replaced.blocks[0].updatedAt, ahead + 1)
  // And taking one away goes after its version here.
  const emptied = replaceFromBackup(here, backupOf({}), PARTS, 100).data
  assert.deepEqual(
    emptied.deleted.map((x) => [x.id, x.updatedAt]),
    [
      ['tea', ahead],
      ['gym', ahead + 1],
    ],
  )
})
