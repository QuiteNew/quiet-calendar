import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lastDayOf } from './allDay.ts'
import { dayKey } from './dates.ts'
import { describe } from './describe.ts'
import { parseQuickEntry } from './quickAdd.ts'
import { parseLines } from './quickLines.ts'
import { repeatDays } from './recurrence.ts'

// Wednesday 16 December 2026, 10:00 local time.
const NOW = new Date(2026, 11, 16, 10, 0)

/** The title and the first and last day of an all-day line, or what it is. */
function days(text: string, now = NOW) {
  const entry = parseQuickEntry(text, now, () => true)
  if (entry?.kind !== 'block' || !entry.allDay) return entry?.kind ?? null
  assert.equal(
    entry.start.getTime(),
    new Date(entry.start).setHours(0, 0, 0, 0),
  )
  const [first, last] = [entry.start, lastDayOf(entry.end)].map(dayKey)
  return first === last
    ? `${entry.title}: ${first}`
    : `${entry.title}: ${first} to ${last}`
}

test('all day says that something is, wherever it stands', () => {
  for (const line of [
    'holiday dec 24 all day',
    'all day holiday dec 24',
    'Holiday all-day on dec 24',
    'holiday, all day, 24.12.',
    'holiday on the 24th all day',
    'holiday 2026-12-24 ALL DAY',
  ]) {
    assert.equal(days(line), 'Holiday: 2026-12-24', line)
  }
  assert.equal(days('conference all day'), 'Conference: 2026-12-16')
  assert.equal(days('conference tomorrow all day'), 'Conference: 2026-12-17')
  // Late in the evening it is still today.
  const late = new Date(2026, 11, 16, 23, 58)
  assert.equal(days('conference all day', late), 'Conference: 2026-12-16')
})

test('from one day to another is a trip', () => {
  for (const [line, said] of [
    ['trip fri to mon', 'Trip: 2026-12-18 to 2026-12-21'],
    ['trip from fri until mon', 'Trip: 2026-12-18 to 2026-12-21'],
    ['Trip fri - mon', 'Trip: 2026-12-18 to 2026-12-21'],
    ['trip fri-mon', 'Trip: 2026-12-18 to 2026-12-21'],
    ['trip fri–mon all day', 'Trip: 2026-12-18 to 2026-12-21'],
    ['trip tomorrow to sunday', 'Trip: 2026-12-17 to 2026-12-20'],
    ['ski dec 28 - jan 3', 'Ski: 2026-12-28 to 2027-01-03'],
    ['ski dec 28 2026 to jan 3 2027', 'Ski: 2026-12-28 to 2027-01-03'],
    ['ski 28 dec till 3 jan', 'Ski: 2026-12-28 to 2027-01-03'],
    ['ski from 28.12. to 3.1.', 'Ski: 2026-12-28 to 2027-01-03'],
    ['ski 28.12.-3.1.', 'Ski: 2026-12-28 to 2027-01-03'],
    ['ski 28/12 - 3/1', 'Ski: 2026-12-28 to 2027-01-03'],
    ['ski dec 24-28', 'Ski: 2026-12-24 to 2026-12-28'],
    ['ski 24-28 dec', 'Ski: 2026-12-24 to 2026-12-28'],
    ['ski 24th-28th december', 'Ski: 2026-12-24 to 2026-12-28'],
    ['ski dec 24–28 in Austria', 'Ski in Austria: 2026-12-24 to 2026-12-28'],
    ['ski jan 9-11 2028', 'Ski: 2028-01-09 to 2028-01-11'],
    ['ski 9-11 jan 2028', 'Ski: 2028-01-09 to 2028-01-11'],
    ['ski jan 5 to 8', 'Ski: 2027-01-05 to 2027-01-08'],
    ['ski 5 to 8 jan', 'Ski: 2027-01-05 to 2027-01-08'],
    ['ski jan 5th until 8th, Austria', 'Ski Austria: 2027-01-05 to 2027-01-08'],
    ['ski from the 5th to the 8th', 'Ski: 2027-01-05 to 2027-01-08'],
    // The end is looked for from the start on, not from today.
    ['trip next fri to thu', 'Trip: 2026-12-18 to 2026-12-24'],
    ['exams jun 7 to feb 2', 'Exams: 2027-06-07 to 2028-02-02'],
  ]) {
    assert.equal(days(line), said, line)
  }
})

test('a number of days goes on from the day named', () => {
  assert.equal(
    days('camping fri for 3 days'),
    'Camping: 2026-12-18 to 2026-12-20',
  )
  assert.equal(
    days('camping for three days from fri'),
    'Camping: 2026-12-18 to 2026-12-20',
  )
  assert.equal(
    days('camping fri for a week'),
    'Camping: 2026-12-18 to 2026-12-24',
  )
  assert.equal(
    days('camping dec 18 for 2 weeks'),
    'Camping: 2026-12-18 to 2026-12-31',
  )
  assert.equal(days('camping fri for 1 day'), 'Camping: 2026-12-18')
  // Without a day it may be part of what it is.
  assert.equal(days('rest for 3 days'), null)
  assert.equal(days('camping fri for 0 days'), null)
})

test('one with a time is no whole day', () => {
  for (const [line, kind] of [
    ['meeting jan 9 9-11', 'block'],
    ['meeting 9-11 jan 9', 'block'],
    ['meeting fri 9-11', 'block'],
    ['score 3-2', 'block'],
    ['meeting jan 5 to 8pm', 'block'],
    ['meeting 9 to 11 jan 5', 'block'],
    ['dinner jan 5 from 5 to 8', 'block'],
    ['shift fri 22:00 to 6:00', 'block'],
    ['open house fri to sun 4pm', 'reminder'],
    ['all day buffet fri 7pm', 'reminder'],
    ['call in 20 minutes', 'reminder'],
    ['call in 20 minutes all day', 'reminder'],
    ['pills every day 9am until fri', 'reminder'],
    ['course every mon from jan 4 to jun 28 9am', 'reminder'],
  ] as const) {
    assert.equal(days(line), kind, line)
  }
  // "To" between other words is left alone.
  for (const line of [
    'talk to sam',
    'talk to sam fri',
    'carry on to fri',
    'move takes a lot - fri',
    'budget every year to fri',
    'go to mon',
    'walk to the shop',
    'holiday',
    'all day',
    'all day fri',
    'fri to mon',
    'to',
    '-',
    'pages 24-28',
    'feb 28-30',
  ]) {
    assert.equal(days(line), null, line)
  }
})

test('whole days repeat, with the last day of all of it', () => {
  const read = (text: string) => {
    const x = parseQuickEntry(text, NOW)
    assert.ok(x?.kind === 'block' && x.allDay, text)
    const { title, every, days, until, by } = x
    return [
      `${title}: ${dayKey(x.start)} to ${dayKey(lastDayOf(x.end))}`,
      JSON.parse(JSON.stringify({ every, days, until, by })),
    ]
  }
  assert.deepEqual(read("Ana's birthday apr 12 every year all day"), [
    "Ana's birthday: 2027-04-12 to 2027-04-12",
    { every: 'year' },
  ])
  assert.deepEqual(read('ski week feb 10 to feb 14 every year'), [
    'Ski week: 2027-02-10 to 2027-02-14',
    { every: 'year' },
  ])
  assert.deepEqual(read('day off every fri all day until june'), [
    'Day off: 2026-12-16 to 2026-12-16',
    { days: [4], until: '2027-06-30' },
  ])
  assert.deepEqual(read('fair every first sat of the month all day'), [
    'Fair: 2027-01-02 to 2027-01-02',
    { every: 'month', by: 'weekday' },
  ])
  // These say the last day of the whole, and need a time like before.
  for (const line of [
    'course every mon from jan 4 to jun 28',
    'rent every month from jan 5 until jun 5',
    'rent every month from jan 5 until jan 20',
    'pills every day until friday',
    'gym every mon for 3 weeks from jan 4',
  ]) {
    assert.equal(parseQuickEntry(line, NOW), null, line)
  }
})

test('the rest of the line counts as well', () => {
  const x = parseQuickEntry('exam week jan 11-15 countdown takes a lot', NOW)
  assert.ok(x?.kind === 'block')
  assert.deepEqual(
    [x.title, x.countdown, x.effort, dayKey(x.start)],
    ['Exam week', true, 'lot', '2027-01-11'],
  )
})

test('what was understood is said in words', () => {
  // The year is only said once it isn't the one it is now.
  const say = (text: string) =>
    describe(parseQuickEntry(text, NOW)!).replace(/,? 202\d/g, '')
  assert.match(
    say('holiday dec 24 all day'),
    /^All day on Thu, (Dec 24|24 Dec)$/,
  )
  assert.match(
    say('trip fri to mon'),
    /^All day from Fri, (Dec 18|18 Dec) to Mon, (Dec 21|21 Dec)$/,
  )
  assert.match(
    say('ski week feb 10 to feb 14 every year'),
    /^All day every year on (Feb 10|10 Feb) for 5 days$/,
  )
  assert.match(
    say('rest every sun all day until june'),
    /^All day every Sun.*, until (Jun 30|30 Jun)/,
  )
})

test('in several lines, only those with neither get the time', () => {
  const lines = parseLines(
    'trip fri to mon\nholiday dec 24 all day\nbuy flowers fri\ndentist tue 4pm',
    '09:00',
    NOW,
  )
  assert.deepEqual(
    lines.map(({ entry: x }) => x?.kind === 'block' && !!x.allDay),
    [true, true, false, false],
  )
})

test('no line of such words breaks or gives a wrong stretch', () => {
  const words =
    'trip all day fri mon dec 24 24-28 jan 9-11 to - until for 3 days week every year 9am the 5th from today 28.12. all-day 2027 x fri-mon'.split(
      ' ',
    )
  // The same ones each time it runs.
  let seed = 7
  const random = (n: number) => {
    seed = (seed * 48271) % 2147483647
    return seed % n
  }
  let whole = 0
  for (let k = 0; k < 6000; k++) {
    const line = Array.from(
      { length: 1 + random(8) },
      () => words[random(words.length)],
    ).join(' ')
    const x = parseQuickEntry(line, NOW)
    if (x?.kind !== 'block' || !x.allDay) continue
    whole++
    assert.ok(x.title, line)
    assert.ok(x.end > x.start, line)
    assert.ok(x.start >= new Date(2026, 11, 16), line)
    assert.equal(x.end.getHours() + x.start.getHours(), 0, line)
    assert.ok(!('at' in x), line)
    if (x.every === 'year') {
      const [first] = repeatDays(x, x.start, x.start, x.end)
      assert.equal(first && dayKey(first), dayKey(x.start), line)
    }
  }
  assert.ok(whole > 500, String(whole))
})
