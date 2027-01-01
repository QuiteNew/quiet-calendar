import assert from 'node:assert/strict'
import { test } from 'node:test'
import { wholeDays } from './allDay.ts'
import { escapeText, foldLine, makeIcs } from './ics.ts'
import type { CalendarData, TimeBlock } from './types.ts'

const empty: CalendarData = {
  reminders: [],
  blocks: [],
  unsynced: [],
  deleted: [],
  checklists: [],
  checks: [],
}

/** The file's lines with folded ones joined back together. */
const unfold = (ics: string) => ics.replace(/\r\n /g, '').split('\r\n')

test('text with commas, semicolons and new lines is escaped', () => {
  assert.equal(escapeText('a, b; c\\d\ne'), 'a\\, b\\; c\\\\d\\ne')
  // Every kind of line break, and control characters left out, tab kept.
  assert.equal(escapeText('1\r\n2\r3\n4'), '1\\n2\\n3\\n4')
  assert.equal(escapeText('a\u0000b\u0007c\td\u007f'), 'abc\td')
})

test('long lines are folded at 75 bytes without splitting a character', () => {
  const line = 'SUMMARY:' + 'é'.repeat(60)
  const folded = foldLine(line)
  const bytes = (s: string) => new TextEncoder().encode(s).length
  for (const part of folded.split('\r\n')) assert.ok(bytes(part) <= 75)
  assert.equal(folded.replace(/\r\n /g, ''), line)
  assert.equal(foldLine('SUMMARY:short'), 'SUMMARY:short')
})

test('a time block becomes an event with its note and alert', () => {
  const ics = makeIcs(
    {
      ...empty,
      blocks: [
        {
          id: 'b1',
          title: 'Deep work',
          description: 'Sync docs, part 2',
          start: '2026-12-18T08:00:00.000Z',
          end: '2026-12-18T10:30:00.000Z',
          alertMinutesBefore: 5,
        },
      ],
    },
    new Date('2026-12-18T07:00:00.000Z'),
  )
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'))
  const lines = unfold(ics)
  for (const line of [
    'BEGIN:VEVENT',
    'UID:b1@quiet-calendar',
    'DTSTAMP:20261218T070000Z',
    'DTSTART:20261218T080000Z',
    'DTEND:20261218T103000Z',
    'SUMMARY:Deep work',
    'DESCRIPTION:Sync docs\\, part 2',
    'TRIGGER:-PT5M',
  ]) {
    assert.ok(lines.includes(line), line)
  }
})

test('an all-day block becomes an event of days without times', () => {
  const { start, end } = wholeDays(new Date(2026, 11, 24), 3)
  const trip = {
    id: 'trip',
    title: 'Trip',
    start: start.toISOString(),
    end: end.toISOString(),
    allDay: true,
  }
  const lines = (over: Partial<TimeBlock> = {}) =>
    makeIcs(
      { ...empty, blocks: [{ ...trip, ...over }] },
      new Date('2026-12-18T10:00:00Z'),
    ).split('\r\n')
  const once = lines()
  assert.ok(once.includes('DTSTART;VALUE=DATE:20261224'))
  // The day after the last one.
  assert.ok(once.includes('DTEND;VALUE=DATE:20261227'))
  assert.ok(!once.includes('BEGIN:VALARM'))
  const yearly = lines({
    every: 'year',
    until: '2030-12-31',
    skipped: ['2027-12-24', '2028-12-24'],
    alertOn: { daysBefore: 1, time: '18:00' },
  })
  assert.ok(yearly.includes('DTSTART;VALUE=DATE:20261224'))
  assert.ok(yearly.includes('DTEND;VALUE=DATE:20261227'))
  assert.ok(
    yearly.includes(
      'RRULE:FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=24;UNTIL=20301231',
    ),
  )
  assert.ok(yearly.includes('EXDATE;VALUE=DATE:20271224,20281224'))
  assert.ok(yearly.includes('TRIGGER:-PT360M'))
  const morning = lines({ alertOn: { daysBefore: 0, time: '09:30' } })
  assert.ok(morning.includes('TRIGGER:PT570M'))
  const both = lines({
    alertOn: { daysBefore: 0, time: '09:30' },
    alertOnEarlier: { daysBefore: 7, time: '00:00' },
  })
  assert.deepEqual(
    both.filter((x) => x.startsWith('TRIGGER')),
    ['TRIGGER:PT570M', 'TRIGGER:-PT10080M'],
  )
})

test('a repeating reminder becomes a weekly event without its skipped days', () => {
  // Wednesday 16 December at 8:00 local time, on Mondays and Thursdays.
  const at = new Date(2026, 11, 16, 8, 0)
  const lines = unfold(
    makeIcs({
      ...empty,
      reminders: [
        {
          id: 'r1',
          title: 'Pilates',
          at: at.toISOString(),
          days: [0, 3],
          followUp: { everyMinutes: 10, times: 2 },
          skipped: ['2026-12-21', '2026-12-24'],
        },
      ],
    }),
  )
  assert.ok(lines.includes('DTSTART:20261217T080000'))
  assert.ok(lines.includes('RRULE:FREQ=WEEKLY;BYDAY=MO,TH'))
  assert.ok(lines.includes('EXDATE:20261221T080000,20261224T080000'))
  assert.deepEqual(
    lines.filter((l) => l.startsWith('TRIGGER:')),
    ['TRIGGER:PT0M', 'TRIGGER:PT10M', 'TRIGGER:PT20M'],
  )
})

test('a repeating block keeps its length and skipped days', () => {
  // Tuesdays and Thursdays 7:00 to 8:30 local time, from Tuesday 15 December.
  const lines = unfold(
    makeIcs({
      ...empty,
      blocks: [
        {
          id: 'gym',
          title: 'Gym',
          start: new Date(2026, 11, 15, 7).toISOString(),
          end: new Date(2026, 11, 15, 8, 30).toISOString(),
          days: [1, 3],
          skipped: ['2026-12-24'],
        },
      ],
    }),
  )
  for (const line of [
    'DTSTART:20261215T070000',
    'DTEND:20261215T083000',
    'RRULE:FREQ=WEEKLY;BYDAY=TU,TH',
    'EXDATE:20261224T070000',
  ]) {
    assert.ok(lines.includes(line), line)
  }
})

test('a repeating block first on a day the clocks change ends after it starts', (t) => {
  // The night the clocks go back in most of Europe, just before they do.
  const start = new Date(2026, 9, 25, 2, 59)
  const end = new Date(start.getTime() + 15 * 60_000)
  if (end.getHours() === 3) return t.skip('no change of the clocks here then')
  const block = {
    id: 'b',
    title: 'Backup',
    start: start.toISOString(),
    end: end.toISOString(),
    days: [6] as 6[],
  }
  const lines = unfold(makeIcs({ ...empty, blocks: [block] }))
  assert.ok(lines.includes('DTSTART:20261025T025900'))
  assert.ok(lines.includes('DTEND:20261025T031400'))
})

test('entries every month or year get a rule by their date', () => {
  const rule = (
    every: 'month' | 'year',
    month: number,
    date: number,
    by?: 'weekday' | 'last',
  ) => {
    const at = new Date(2028, month, date, 9).toISOString()
    const lines = unfold(
      makeIcs({
        ...empty,
        reminders: [{ id: 'r', title: 'R', at, every, by }],
      }),
    )
    return lines.find((x) => x.startsWith('RRULE:'))
  }
  assert.equal(rule('month', 0, 5), 'RRULE:FREQ=MONTHLY;BYMONTHDAY=5')
  // Without this other calendars would leave out the shorter months.
  assert.equal(
    rule('month', 0, 30),
    'RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1',
  )
  assert.equal(
    rule('year', 11, 24),
    'RRULE:FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=24',
  )
  // January 3, 2028 is a Monday, November 24 a Friday.
  assert.equal(rule('month', 0, 3, 'weekday'), 'RRULE:FREQ=MONTHLY;BYDAY=1MO')
  assert.equal(
    rule('year', 10, 24, 'last'),
    'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=-1FR',
  )
  assert.equal(
    rule('year', 1, 29),
    'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1',
  )
})

test('every few weeks start on the first day they are on', () => {
  // Mondays, every other week, set on Tuesday January 5: from the 18th.
  const lines = unfold(
    makeIcs({
      ...empty,
      reminders: [
        {
          id: 'r',
          title: 'Bins',
          at: new Date(2027, 0, 5, 9).toISOString(),
          days: [0],
          interval: 2,
          skipped: ['2027-01-18'],
        },
      ],
    }),
  )
  assert.ok(lines.includes('DTSTART:20270118T090000'), lines.join())
  assert.ok(lines.includes('RRULE:FREQ=WEEKLY;INTERVAL=2;WKST=MO;BYDAY=MO'))
})

test('every few days is a daily rule', () => {
  const at = new Date(2027, 0, 5, 9).toISOString()
  const plants = { id: 'r', title: 'P', at, every: 'day' as const, interval: 3 }
  const lines = unfold(makeIcs({ ...empty, reminders: [plants] }))
  assert.ok(lines.includes('DTSTART:20270105T090000'))
  assert.ok(lines.includes('RRULE:FREQ=DAILY;INTERVAL=3'), lines.join())
})
