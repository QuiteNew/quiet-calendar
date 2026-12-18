import assert from 'node:assert/strict'
import { test } from 'node:test'
import { escapeText, foldLine, makeIcs } from './ics.ts'
import type { CalendarData } from './types.ts'

const empty: CalendarData = {
  reminders: [],
  blocks: [],
  unsynced: [],
  deleted: [],
}

/** The file's lines with folded ones joined back together. */
const unfold = (ics: string) => ics.replace(/\r\n /g, '').split('\r\n')

test('text with commas, semicolons and new lines is escaped', () => {
  assert.equal(escapeText('a, b; c\\d\ne'), 'a\\, b\\; c\\\\d\\ne')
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
