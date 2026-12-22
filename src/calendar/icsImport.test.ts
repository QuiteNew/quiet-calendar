import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importBackup } from './backup.ts'
import { decodeIcs } from './ics.ts'
import { idFor, readIcs, type IcsFile } from './icsImport.ts'

const NOW = new Date('2026-12-22T14:00:00Z')

const file = (...events: string[]) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Someone//Else//EN',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n')

/** An event with an id and a title unless `lines` say otherwise. */
const event = (...lines: string[]) =>
  [
    'BEGIN:VEVENT',
    'DTSTAMP:20261201T000000Z',
    ...(lines.some((l) => l.startsWith('UID')) ? [] : ['UID:one@example.com']),
    ...(lines.some((l) => l.startsWith('SUMMARY')) ? [] : ['SUMMARY:Dentist']),
    ...lines,
    'END:VEVENT',
  ].join('\r\n')

function read(text: string): IcsFile {
  const result = readIcs(text, NOW)
  assert.notEqual(typeof result, 'string', String(result))
  return result as IcsFile
}
const block = (text: string) => read(text).backup.blocks![0]

test('an event becomes a time block with its place, note and alert', () => {
  const made = block(
    file(
      event(
        'DTSTART:20261224T090000Z',
        'DTEND:20261224T103000Z',
        'SUMMARY:Dentist\\, check-up',
        'LOCATION:Main Street 5',
        'DESCRIPTION:Bring the card.\\nSecond floor and a long line that is fol',
        ' ded here.',
        'LAST-MODIFIED:20261210T080000Z',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'TRIGGER:-PT1H',
        'END:VALARM',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'TRIGGER:-PT10M',
        'END:VALARM',
      ),
    ),
  )
  assert.deepEqual(made, {
    id: idFor('one@example.com'),
    title: 'Dentist, check-up',
    description:
      'Main Street 5\nBring the card.\nSecond floor and a long line that is folded here.',
    start: '2026-12-24T09:00:00.000Z',
    end: '2026-12-24T10:30:00.000Z',
    alertMinutesBefore: 10,
    updatedAt: Date.parse('2026-12-10T08:00:00Z'),
  })
})

test('times are read in their own time zone, on both sides of a change', () => {
  const at = (zone: string, time: string) =>
    block(file(event(`DTSTART;TZID=${zone}:${time}`, 'DURATION:PT1H30M')))
  const summer = at('America/New_York', '20260701T090000')
  assert.equal(summer.start, '2026-07-01T13:00:00.000Z')
  assert.equal(summer.end, '2026-07-01T14:30:00.000Z')
  assert.equal(
    at('America/New_York', '20261224T090000').start,
    '2026-12-24T14:00:00.000Z',
  )
  // The clocks go forward at 2:00 on this day.
  assert.equal(
    at('America/New_York', '20260308T013000').start,
    '2026-03-08T06:30:00.000Z',
  )
  assert.equal(
    at('America/New_York', '20260308T033000').start,
    '2026-03-08T07:30:00.000Z',
  )
  assert.equal(
    at('/mozilla.org/20050126_1/Asia/Kathmandu', '20260701T120000').start,
    '2026-07-01T06:15:00.000Z',
  )
  // No zone means the time on this device's clock.
  assert.equal(
    block(file(event('DTSTART:20261224T090000', 'DURATION:PT1H'))).start,
    new Date(2026, 11, 24, 9).toISOString(),
  )
})

test("a zone only the file knows follows the file's rules", () => {
  // As Outlook writes it.
  const zone = [
    'BEGIN:VTIMEZONE',
    'TZID:W. Europe Standard Time',
    'BEGIN:STANDARD',
    'DTSTART:16010101T030000',
    'TZOFFSETFROM:+0200',
    'TZOFFSETTO:+0100',
    'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10',
    'END:STANDARD',
    'BEGIN:DAYLIGHT',
    'DTSTART:16010101T020000',
    'TZOFFSETFROM:+0100',
    'TZOFFSETTO:+0200',
    'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3',
    'END:DAYLIGHT',
    'END:VTIMEZONE',
  ].join('\r\n')
  const at = (time: string) =>
    block(
      file(
        zone,
        event(
          `DTSTART;TZID=W. Europe Standard Time:${time}`,
          `DTEND;TZID="W. Europe Standard Time":${time.slice(0, 9)}230000`,
        ),
      ),
    ).start
  assert.equal(at('20261224T090000'), '2026-12-24T08:00:00.000Z')
  assert.equal(at('20260701T090000'), '2026-07-01T07:00:00.000Z')
})

test('events without a length and for whole days become reminders', () => {
  const { backup, allDay } = read(
    file(
      event('UID:a', 'DTSTART:20261224T090000Z'),
      event(
        'UID:b',
        'DTSTART;VALUE=DATE:20261225',
        'DTEND;VALUE=DATE:20261227',
      ),
    ),
  )
  assert.equal(allDay, 1)
  assert.equal(read(file(event('DTSTART:20261225'))).allDay, 1)
  assert.equal(backup.blocks!.length, 0)
  assert.deepEqual(backup.parts, ['reminders'])
  assert.deepEqual(
    backup.reminders!.map((r) => r.at),
    ['2026-12-24T09:00:00.000Z', new Date(2026, 11, 25, 9).toISOString()],
  )
})

test('a damaged event is counted and the others still come in', () => {
  const good = event('UID:good', 'DTSTART:20261224T090000Z')
  const { backup, unread, repeating } = read(
    file(
      event('UID:1', 'DTSTART:2026'),
      event(
        'UID:2',
        'this is no line of a calendar',
        'DTSTART:20261224T090000Z',
      ),
      event('UID:3'),
      event('UID:4', 'DTSTART:99991399T999999Z'),
      event('UID:7', 'DTSTART:20260230T090000Z'),
      event('UID:5', 'DTSTART:20261224T090000Z', 'STATUS:CANCELLED'),
      event('UID:6', 'DTSTART:20261224T090000Z', 'RRULE:FREQ=WEEKLY'),
      good,
    ),
  )
  assert.equal(backup.reminders!.length, 1)
  assert.equal(repeating, 1)
  assert.equal(unread, 5)
})

test('files without events say so', () => {
  for (const text of ['', 'hello', '{"app":"quiet-calendar"}', file()]) {
    assert.equal(typeof readIcs(text, NOW), 'string')
  }
})

test('text written as HTML is read as text, and old encodings too', () => {
  const made = block(
    file(
      event(
        'DTSTART:20261224T090000Z',
        'DTEND:20261224T100000Z',
        'SUMMARY:',
        'DESCRIPTION:<p>Agenda &amp\\; notes</p><ul><li>One</li><li>Two</li></ul>',
      ),
    ),
  )
  assert.equal(made.title, 'Untitled')
  assert.equal(made.description, 'Agenda & notes\nOne\nTwo')
  const latin = Uint8Array.from('Caf\u00e9', (c) => c.charCodeAt(0))
  assert.equal(decodeIcs(latin), 'Caf\u00e9')
  assert.equal(
    decodeIcs(new TextEncoder().encode('Caf\u00e9 日')),
    'Caf\u00e9 日',
  )
})

test('the same file again adds nothing, and a later version updates', () => {
  const empty = {
    reminders: [],
    blocks: [],
    unsynced: [],
    deleted: [],
    checklists: [],
    checks: [],
  }
  const version = (title: string, changed: string) =>
    read(
      file(
        event(
          `SUMMARY:${title}`,
          'DTSTART:20261224T090000Z',
          'DTEND:20261224T100000Z',
          `LAST-MODIFIED:${changed}`,
        ),
      ),
    ).backup
  const at = Date.parse('2026-12-15T00:00:00Z')
  const first = version('Dentist', '20261210T080000Z')
  const once = importBackup(empty, first, at)
  assert.equal(once.added, 1)
  const again = importBackup(once.data, first, at + 1000)
  assert.deepEqual([again.added, again.updated], [0, 0])
  const later = version('Dentist, moved', '20261216T080000Z')
  const updated = importBackup(once.data, later, at + 2000)
  assert.deepEqual([updated.added, updated.updated], [0, 1])
  assert.equal(updated.data.blocks[0].title, 'Dentist, moved')
})
