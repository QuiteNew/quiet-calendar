import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TimeBlock, Weekday } from '../calendar/types.ts'
import { setEnergy } from '../energy/energy.ts'
import { noteFocused } from '../focus/log.ts'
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

test('counted habits export how much was done and their average', () => {
  const water = {
    id: 'w',
    title: 'Water',
    since: '2026-12-20',
    track: { as: 'glass' as const, goal: 10, unit: 'glasses' },
  }
  const habits = {
    id: 'habits',
    title: 'Habits',
    kind: 'forever' as const,
    items: [water, { id: 'v', title: 'Vitamins', since: '2026-12-20' }],
  }
  const day = (d: number, amount: number, done: string[], rest?: boolean) => ({
    id: `habits@2026-12-${d}`,
    checklist: 'habits',
    day: `2026-12-${d}`,
    done,
    ...(amount > 0 ? { amounts: { w: amount } } : {}),
    ...(rest ? { rest } : {}),
  })
  const checks = [
    // Done on the 20th, when the goal was still 8.
    day(20, 8, ['w', 'v']),
    day(21, 5, ['v']),
    day(23, 3, [], true),
    day(24, 4, []),
  ]
  const every = { ...habits, id: 'every-day', title: 'Every day' }
  const [summary, sheet, next] = checklistSheets(
    [{ ...every, items: [habits.items[1]] }, habits],
    checks,
    [],
    '2026-12-24',
  )
  assert.deepEqual([sheet.name, next.name], ['Habits', 'Every day'])
  assert.deepEqual(sheet.rows, [
    [
      { text: 'Date', bold: true },
      { text: 'Water (glasses, goal 10)', bold: true },
      { text: 'Vitamins', bold: true },
    ],
    [
      { day: '2026-12-20' },
      { number: 8, fill: 'green' },
      { number: 1, fill: 'green' },
    ],
    [
      { day: '2026-12-21' },
      { number: 5, fill: 'red' },
      { number: 1, fill: 'green' },
    ],
    [
      { day: '2026-12-22' },
      { number: 0, fill: 'red' },
      { number: 0, fill: 'red' },
    ],
    // A day off, and today: what was done, neither reached nor missed.
    [{ day: '2026-12-23' }, { number: 3 }, null],
    [{ day: '2026-12-24' }, { number: 4 }, null],
  ])
  assert.deepEqual(summary.rows[0].slice(-2), [
    { text: 'Average a day', bold: true },
    { text: 'Goal', bold: true },
  ])
  // 8, 5 and 0 over the three days that count.
  assert.deepEqual(summary.rows[1].slice(2), [
    { number: 1 },
    { number: 3 },
    { number: 1 / 3, percent: true },
    { number: 0 },
    { number: 1 },
    { number: 4.3 },
    { text: '10 glasses' },
  ])
  assert.equal(summary.rows[2].length, 7)
})

test('a habit has empty cells on the weekdays it is not for', () => {
  const habits = {
    id: 'habits',
    title: 'Habits',
    kind: 'forever' as const,
    // Monday the 21st and Wednesday the 23rd, but not the Tuesday between.
    items: [{ id: 'gym', title: 'Gym', since: '2026-12-21', days: [0, 2] }],
  }
  const checks = [
    {
      id: 'habits@2026-12-21',
      checklist: 'habits',
      day: '2026-12-21',
      done: ['gym'],
    },
  ]
  const [, sheet] = checklistSheets([habits], checks, [], '2026-12-24')
  assert.deepEqual(
    sheet.rows.slice(1).map((row) => row[1]),
    [{ number: 1, fill: 'green' }, null, { number: 0, fill: 'red' }, null],
  )
})

test("the day's energy is a sheet of its own", () => {
  let checks = setEnergy([], '2026-12-16', 60, 1)
  checks = setEnergy(checks, '2026-12-18', 15, 2)
  // Not over yet, so not in it.
  checks = setEnergy(checks, '2026-12-20', 90, 3)
  const [sheet, ...others] = checklistSheets([], checks, [], '2026-12-18')
  assert.equal(others.length, 0)
  assert.equal(sheet.name, 'Energy')
  assert.deepEqual(sheet.rows.slice(1), [
    [{ day: '2026-12-16' }, { number: 0.6, percent: true }],
    [{ day: '2026-12-17' }, null],
    [{ day: '2026-12-18' }, { number: 0.15, percent: true }],
  ])
  assert.deepEqual(checklistSheets([], checks, [], '2026-12-10'), [])
})

test('the minutes focused are a sheet of their own', () => {
  let checks = noteFocused([], '2026-12-16', 'a', 25, 1)
  checks = noteFocused(checks, '2026-12-16', 'b', 12, 2)
  checks = noteFocused(checks, '2026-12-18', 'c', 50, 3)
  // From another device where it is tomorrow already.
  checks = noteFocused(checks, '2026-12-19', 'd', 5, 4)
  const [sheet, ...others] = checklistSheets([], checks, [], '2026-12-18')
  assert.equal(others.length, 0)
  assert.equal(sheet.name, 'Focus')
  assert.deepEqual(sheet.rows.slice(1), [
    [{ day: '2026-12-16' }, { number: 37 }],
    [{ day: '2026-12-17' }, { number: 0 }],
    [{ day: '2026-12-18' }, { number: 50 }],
  ])
  assert.deepEqual(checklistSheets([], checks, [], '2026-12-10'), [])
  const both = setEnergy(checks, '2026-12-18', 40, 5)
  assert.deepEqual(
    checklistSheets([], both, [], '2026-12-18').map((x) => x.name),
    ['Energy', 'Focus'],
  )
})

test('time blocks that keep a streak are one sheet, and in the summary', () => {
  const at = (day: number, hour: number) =>
    new Date(2026, 11, day, hour).toISOString()
  // Mondays, Wednesdays and Fridays from the 14th, and Wednesdays.
  const gym = {
    id: 'gym',
    title: 'Gym',
    start: at(14, 18),
    end: at(14, 19),
    days: [0, 2, 4] as Weekday[],
    skipped: ['2026-12-16'],
    streak: true,
  }
  const call = { ...gym, id: 'call', title: 'Call home', start: at(16, 20) }
  const blocks: TimeBlock[] = [
    gym,
    { ...call, end: at(16, 21), days: [2], skipped: undefined },
    // Still to start, and one without a streak.
    { ...gym, id: 'later', start: at(28, 18), end: at(28, 19) },
    { ...gym, id: 'plain', streak: undefined },
  ]
  const checks = [
    { id: 'a', checklist: 'kept-blocks', day: '2026-12-14', done: ['gym'] },
    { id: 'b', checklist: 'kept-blocks', day: '2026-12-16', done: ['call'] },
  ].map((x) => ({ ...x, id: `${x.checklist}@${x.day}` }))
  const sheets = checklistSheets([], checks, blocks, '2026-12-21')
  assert.deepEqual(
    sheets.map((x) => x.name),
    ['Summary', 'Time blocks'],
  )
  const yes = { number: 1, fill: 'green' }
  const no = { number: 0, fill: 'red' }
  assert.deepEqual(sheets[1].rows, [
    ['Date', 'Call home', 'Gym'].map((text) => ({ text, bold: true })),
    [{ day: '2026-12-14' }, null, yes],
    [{ day: '2026-12-16' }, yes, null],
    [{ day: '2026-12-18' }, null, no],
    // Today, and not done yet.
    [{ day: '2026-12-21' }, null, null],
  ])
  assert.deepEqual(
    sheets[0].rows.slice(1),
    [
      ['Time blocks', 'Call home', 1, 1, 1, 1, 1],
      ['Time blocks', 'Gym', 1, 2, 0.5, 0, 1],
    ].map(([list, item, done, counted, share, streak, best]) => [
      { text: list },
      { text: item },
      { number: done },
      { number: counted },
      { number: share, percent: true },
      { number: streak },
      { number: best },
    ]),
  )
  assert.deepEqual(checklistSheets([], checks, blocks, '2026-12-13'), [])
})
