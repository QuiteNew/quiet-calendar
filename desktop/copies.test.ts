import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { copiesIn, copyName, dayOf, isCopyDue, saveCopy } from './copies.ts'

function inFolder(check: (folder: string) => void) {
  const top = mkdtempSync(join(tmpdir(), 'qc-copies-'))
  try {
    // Not there yet, as on the first day.
    check(join(top, 'copies'))
  } finally {
    rmSync(top, { recursive: true })
  }
}
const read = (folder: string, day: string) =>
  readFileSync(join(folder, copyName(day)), 'utf8')

test('one copy a day, the first of it', () => {
  inFolder((folder) => {
    const morning = new Date(2026, 11, 31, 0, 0, 1)
    const night = new Date(2026, 11, 31, 23, 59, 59)
    assert.deepEqual(copiesIn(folder), [])
    assert.ok(isCopyDue(folder, morning))
    saveCopy(folder, 'as it was', morning)
    assert.ok(!isCopyDue(folder, night))
    saveCopy(folder, 'half of it gone', night)
    assert.equal(read(folder, '2026-12-31'), 'as it was')
    const next = new Date(2027, 0, 1, 0, 0, 0)
    assert.ok(isCopyDue(folder, next))
    saveCopy(folder, 'new year', next)
    assert.deepEqual(copiesIn(folder), ['2027-01-01', '2026-12-31'])
    assert.deepEqual(readdirSync(folder).length, 2)
  })
})

test('only the newest are kept, and nothing else is touched', () => {
  inFolder((folder) => {
    mkdirSync(folder)
    const others = [
      'quiet-calendar-2020-01-01 mine.json',
      'my-quiet-calendar-2020-01-01.json',
      'notes.txt',
    ]
    for (const name of others) writeFileSync(join(folder, name), 'x')
    // Every third day, as an app not opened daily.
    const days = Array.from(
      { length: 20 },
      (_, i) => new Date(2027, 1, 1 + i * 3, 9),
    )
    for (const day of days) saveCopy(folder, dayOf(day), day)
    const kept = days.map(dayOf).reverse().slice(0, 14)
    assert.deepEqual(copiesIn(folder), kept)
    for (const day of kept) assert.equal(read(folder, day), day)
    for (const name of others) assert.ok(existsSync(join(folder, name)), name)
  })
})

test('one cut short does not count, and is made again', () => {
  inFolder((folder) => {
    mkdirSync(folder)
    writeFileSync(join(folder, 'unfinished'), '{"app":"quiet-')
    const now = new Date(2027, 0, 5, 9)
    assert.ok(isCopyDue(folder, now))
    saveCopy(folder, 'whole', now)
    assert.equal(read(folder, '2027-01-05'), 'whole')
    assert.deepEqual(readdirSync(folder), [copyName('2027-01-05')])
  })
})

test('where it can not be saved it says so, and stays due', () => {
  inFolder((folder) => {
    // A file where the folder would go.
    writeFileSync(folder, 'x')
    const now = new Date(2027, 0, 5, 9)
    assert.throws(() => saveCopy(folder, 'x', now))
    assert.ok(isCopyDue(folder, now))
  })
})
