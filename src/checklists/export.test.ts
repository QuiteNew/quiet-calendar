import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checklistSheets } from './export.ts'
import { columnName, crc32, excelDay, makeXlsx, sheetNames } from './xlsx.ts'

test('a daily list has the days down the side and 1 or 0 for each item', () => {
  const list = {
    id: 'every-day',
    title: 'Every day',
    kind: 'forever' as const,
    items: [
      { id: 'read', title: 'Read', since: '2026-12-16' },
      { id: 'walk', title: 'Walk', since: '2026-12-17' },
    ],
  }
  const checks = [
    {
      id: 'every-day@2026-12-16',
      checklist: 'every-day',
      day: '2026-12-16',
      done: ['read'],
    },
    {
      id: 'every-day@2026-12-17',
      checklist: 'every-day',
      day: '2026-12-17',
      done: ['walk'],
    },
  ]
  const [summary, sheet] = checklistSheets([list], checks, [], '2026-12-18')
  // The summary comes first: done, counted, share, streak and best streak.
  assert.equal(summary.name, 'Summary')
  assert.deepEqual(summary.rows.slice(1), [
    [
      { text: 'Every day' },
      { text: 'Read' },
      { number: 1 },
      { number: 2 },
      { number: 0.5, percent: true },
      { number: 0 },
      { number: 1 },
    ],
    [
      { text: 'Every day' },
      { text: 'Walk' },
      { number: 1 },
      { number: 1 },
      { number: 1, percent: true },
      { number: 1 },
      { number: 1 },
    ],
  ])
  assert.deepEqual(sheet.rows, [
    [
      { text: 'Date', bold: true },
      { text: 'Read', bold: true },
      { text: 'Walk', bold: true },
    ],
    // Walk wasn't on the list yet on the 16th.
    [{ day: '2026-12-16' }, { number: 1, fill: 'green' }, null],
    [
      { day: '2026-12-17' },
      { number: 0, fill: 'red' },
      { number: 1, fill: 'green' },
    ],
    // Today isn't over, so what isn't done yet stays empty.
    [{ day: '2026-12-18' }, null, null],
  ])
})

test('a goal lists its steps and the day each was done', () => {
  const goal = {
    id: 'g',
    title: 'Driving test',
    kind: 'goal' as const,
    from: '2026-12-10',
    to: '2026-12-31',
    items: [
      { id: 'a', title: 'Book it', since: '2026-12-10', doneOn: '2026-12-12' },
      { id: 'b', title: 'Lessons', since: '2026-12-10' },
    ],
  }
  const [sheet] = checklistSheets([goal], [], [], '2026-12-18')
  assert.deepEqual(sheet.rows.slice(1), [
    [{ text: 'Book it' }, { number: 1, fill: 'green' }, { day: '2026-12-12' }],
    [{ text: 'Lessons' }, { number: 0, fill: 'red' }, null],
  ])
})

test('the workbook parts are what Excel expects', () => {
  assert.equal(columnName(0), 'A')
  assert.equal(columnName(25), 'Z')
  assert.equal(columnName(26), 'AA')
  assert.equal(excelDay('2026-12-18'), 46374)
  assert.equal(crc32(new TextEncoder().encode('hello')), 0x3610a686)
  assert.deepEqual(sheetNames(['A/B', 'a/b', 'x'.repeat(40)]), [
    'A B',
    'a b (2)',
    'x'.repeat(31),
  ])
  const file = makeXlsx([{ name: 'Every day', rows: [[{ text: 'Date' }]] }])
  // A zip file starts with "PK".
  assert.deepEqual([...file.slice(0, 2)], [0x50, 0x4b])
})

test('sheet names Excel would refuse are made into ones it takes', () => {
  assert.deepEqual(
    sheetNames([
      "'Quoted'",
      'History',
      "''",
      '   ',
      // An emoji takes two units of the 31, and isn't cut in half.
      'B'.repeat(30) + '\u{1F600}',
      'C'.repeat(27) + "'''D",
    ]),
    [
      'Quoted',
      'History (2)',
      'Checklist',
      'Checklist (2)',
      'B'.repeat(30),
      'C'.repeat(27) + "'''D",
    ],
  )
})

test('text XML cannot hold is left out of the workbook', () => {
  const odd = 'Read \u0001 \ufffe \ud83d & <write>'
  const file = makeXlsx([{ name: odd, rows: [[{ text: odd }]] }])
  // The parts are stored uncompressed, so their text can be read as is.
  const text = new TextDecoder().decode(file)
  const part = (from: string, to: string) =>
    text.slice(text.indexOf(from), text.indexOf(to) + to.length)
  const xml =
    part('<workbook', '</workbook>') + part('<worksheet', '</worksheet>')
  assert.equal(xml.match(/Read {4}&amp; &lt;write&gt;/g)?.length, 2)
  for (const c of ['\u0001', '\ufffe', '\ufffd']) {
    assert.ok(!xml.includes(c), `U+${c.charCodeAt(0).toString(16)}`)
  }
})
