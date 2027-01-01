import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyIncoming } from '../sync/merge.ts'
import { lastDayOf, wholeDays } from './allDay.ts'
import { importBackup, replaceFromBackup } from './backup.ts'
import { dayKey } from './dates.ts'
import { decodeIcs, makeIcs } from './ics.ts'
import { deviceZone } from './timeZones.ts'
import { idFor, readIcs, type IcsFile } from './icsImport.ts'
import { isBlock } from './shape.ts'
import type { TimeBlock } from './types.ts'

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
    alertEarlier: 60,
    updatedAt: Date.parse('2026-12-10T08:00:00Z'),
    zone: deviceZone(),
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

test('events without a length become reminders', () => {
  const { backup } = read(file(event('UID:a', 'DTSTART:20261224T090000Z')))
  assert.equal(backup.blocks!.length, 0)
  assert.deepEqual(backup.parts, ['reminders'])
  assert.deepEqual(
    backup.reminders!.map((r) => r.at),
    ['2026-12-24T09:00:00.000Z'],
  )
})

/** The first and last day of an all-day block, and when it alerts. */
const daysOf = (b: TimeBlock) => [
  dayKey(new Date(b.start)),
  dayKey(lastDayOf(new Date(b.end))),
  b.alertOn && `${b.alertOn.daysBefore} ${b.alertOn.time}`,
]

test('events for whole days are all day, up to their last day', () => {
  const one = (...lines: string[]) => {
    const made = block(file(event(...lines)))
    assert.equal(made.allDay, true)
    assert.equal(made.alertMinutesBefore, undefined)
    return daysOf(made)
  }
  // The end is the day after the last one.
  const trip = ['DTSTART;VALUE=DATE:20261225', 'DTEND;VALUE=DATE:20261228']
  assert.deepEqual(one(...trip), ['2026-12-25', '2026-12-27', undefined])
  // Over the clocks changing in most places, and by its length.
  assert.deepEqual(
    one('DTSTART;VALUE=DATE:20260301', 'DTEND;VALUE=DATE:20261201'),
    ['2026-03-01', '2026-11-30', undefined],
  )
  assert.deepEqual(one('DTSTART;VALUE=DATE:20260327', 'DURATION:P4D'), [
    '2026-03-27',
    '2026-03-30',
    undefined,
  ])
  // No end, one on the same day, and a day that doesn't say it is one.
  const single = ['2026-12-25', '2026-12-25', undefined]
  assert.deepEqual(one('DTSTART;VALUE=DATE:20261225'), single)
  assert.deepEqual(
    one('DTSTART;VALUE=DATE:20261225', 'DTEND;VALUE=DATE:20261225'),
    single,
  )
  assert.deepEqual(one('DTSTART:20261225'), single)
})

test('the alarm of a whole day is a day and a time', () => {
  const alarms = (...triggers: string[]) => {
    const { backup, silent } = read(
      file(
        event(
          'DTSTART;VALUE=DATE:20261225',
          ...triggers.flatMap((x) => [
            'BEGIN:VALARM',
            'ACTION:DISPLAY',
            `TRIGGER${x}`,
            'END:VALARM',
          ]),
        ),
      ),
    )
    const alert = daysOf(backup.blocks![0])[2]
    assert.equal(silent, alert ? 0 : 1, triggers.join())
    const earlier = backup.blocks![0].alertOnEarlier
    return earlier ? `${alert}, ${earlier.daysBefore} ${earlier.time}` : alert
  }
  // As Google and Apple write them.
  assert.equal(alarms(':-P0DT15H30M0S'), '1 08:30')
  assert.equal(alarms(':PT9H'), '0 09:00')
  assert.equal(alarms(':-PT15H'), '1 09:00')
  assert.equal(alarms(':-P1W'), '7 00:00')
  assert.equal(alarms(':PT0S'), '0 00:00')
  assert.equal(alarms(':-PT1M'), '1 23:59')
  // The latest two of several, and none that is a moment or too far off.
  assert.equal(alarms(':-P2D', ':-PT6H'), '1 18:00, 2 00:00')
  assert.equal(alarms(':-P7D', ':-P2D', ':-PT6H'), '1 18:00, 2 00:00')
  assert.equal(alarms(':-P90D', ':-PT6H', ':-PT6H'), '1 18:00')
  assert.equal(alarms(), undefined)
  assert.equal(alarms(';VALUE=DATE-TIME:19760401T005545Z'), undefined)
  assert.equal(alarms(':-P90D'), undefined)
  assert.equal(alarms(':P1D'), undefined)
})

test('whole days too long to repeat here come in one by one', () => {
  const lines = ['DTSTART;VALUE=DATE:20260105', 'RRULE:FREQ=YEARLY']
  const some = read(file(event(...lines, 'DURATION:P31D')))
  assert.deepEqual([some.oneByOne, some.backup.blocks!.length], [0, 1])
  assert.equal(some.backup.blocks![0].every, 'year')
  const more = read(file(event(...lines, 'DURATION:P32D')))
  assert.equal(more.oneByOne, 1)
  assert.deepEqual(more.backup.blocks!.map(daysOf), [
    ['2026-01-05', '2026-02-05', undefined],
    ['2027-01-05', '2027-02-05', undefined],
    ['2028-01-05', '2028-02-05', undefined],
  ])
})

test('a whole day brought in as a reminder before becomes a block', () => {
  const { backup } = read(
    file(
      event('DTSTART;VALUE=DATE:20260412', 'RRULE:FREQ=YEARLY', 'UID:b'),
      event('DTSTART;VALUE=DATE:20261225', 'UID:c'),
    ),
  )
  const was = {
    id: idFor('b'),
    title: 'Dentist',
    at: at(2026, 4, 12, 9).toISOString(),
    every: 'year' as const,
    colour: 'blue',
    skipped: ['2027-04-12'],
    updatedAt: 1000,
  }
  const other = { ...was, id: 'mine' }
  const here = {
    reminders: [was, other],
    blocks: [],
    unsynced: [],
    deleted: [],
    checklists: [],
    checks: [],
  }
  const { data, added, updated, skipped } = importBackup(here, backup, 2000)
  assert.deepEqual([added, updated, skipped], [1, 1, 0])
  assert.deepEqual(data.reminders, [other])
  const [now] = data.blocks
  assert.deepEqual(daysOf(now), ['2026-04-12', '2026-04-12', '0 09:00'])
  assert.deepEqual(
    [now.id, now.allDay, now.every, now.colour, now.skipped, now.updatedAt],
    [was.id, true, 'year', 'blue', ['2027-04-12'], 2000],
  )
  assert.ok(isBlock(now))
  assert.deepEqual(data.unsynced.sort(), data.blocks.map((x) => x.id).sort())

  // Another device that still has the reminder gets the block instead.
  const synced = applyIncoming(here, [], [
    { id: now.id, kind: 'block', updatedAt: 2000, data: now, deleted: false },
  ] as Parameters<typeof applyIncoming>[2])
  assert.deepEqual(synced.reminders, [other])
  assert.deepEqual(synced.blocks.map(daysOf), [daysOf(now)])

  // Once more changes nothing, and so does leaving the blocks out.
  const again = importBackup(data, backup, 3000)
  assert.deepEqual([again.added, again.updated, again.skipped], [0, 0, 0])
  assert.deepEqual(importBackup(here, backup, 2000, ['reminders']).data, here)

  // Replacing the time blocks alone leaves no reminder with the same id.
  const replaced = replaceFromBackup(here, backup, ['blocks'], 2000)
  assert.equal(replaced.skipped, 0)
  assert.deepEqual(replaced.data.reminders, [other])
  assert.equal(replaced.data.blocks.length, 2)
})

test('a damaged event is counted and the others still come in', () => {
  const good = event('UID:good', 'DTSTART:20261224T090000Z')
  const { backup, unread } = read(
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
      good,
    ),
  )
  assert.equal(backup.reminders!.length, 1)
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

const at = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h)

test('a weekly event repeats here too, without the days taken out', () => {
  // Monday December 7, 18:00, on Mondays and Thursdays.
  const { backup, oneByOne } = read(
    file(
      event(
        'UID:gym',
        'SUMMARY:Gym',
        'DTSTART:20261207T180000',
        'DTEND:20261207T190000',
        'RRULE:FREQ=WEEKLY;WKST=MO;BYDAY=TH,MO',
        'EXDATE:20261210T180000,20261217T180000',
        'EXDATE;VALUE=DATE:20261224',
      ),
      // One moved to another hour, and one called off.
      event(
        'UID:gym',
        'SUMMARY:Gym, later',
        'RECURRENCE-ID:20261221T180000',
        'DTSTART:20261221T200000',
        'DTEND:20261221T210000',
      ),
      event(
        'UID:gym',
        'RECURRENCE-ID:20261228T180000',
        'DTSTART:20261228T180000',
        'STATUS:CANCELLED',
      ),
      event('UID:pill', 'DTSTART:20261207T080000', 'RRULE:FREQ=DAILY'),
    ),
  )
  assert.equal(oneByOne, 0)
  const [moved, gym] = [...backup.blocks!].sort((a) => (a.days ? 1 : -1))
  assert.deepEqual(gym.days, [0, 3])
  assert.equal(gym.start, at(2026, 12, 7, 18).toISOString())
  assert.deepEqual(gym.skipped, [
    '2026-12-10',
    '2026-12-17',
    '2026-12-21',
    '2026-12-24',
    '2026-12-28',
  ])
  assert.equal(backup.blocks!.length, 2)
  assert.deepEqual(
    [moved.title, moved.start],
    ['Gym, later', at(2026, 12, 21, 20).toISOString()],
  )
  assert.deepEqual(backup.reminders![0].days, [0, 1, 2, 3, 4, 5, 6])
})

test('a weekly event from far away falls on the days it has here', () => {
  // Monday 9:00 in Auckland is Sunday evening in Europe and America.
  const [r] = read(
    file(
      event(
        'DTSTART;TZID=Pacific/Auckland:20261207T090000',
        'RRULE:FREQ=WEEKLY;BYDAY=MO',
        'EXDATE;TZID=Pacific/Auckland:20261214T090000',
      ),
    ),
  ).backup.reminders!
  const first = new Date('2026-12-06T20:00:00Z')
  assert.equal(r.at, first.toISOString())
  assert.deepEqual(r.days, [(first.getDay() + 6) % 7])
  const second = new Date('2026-12-13T20:00:00Z')
  assert.deepEqual(r.skipped, [second.toLocaleDateString('sv')])
})

test('monthly and yearly events repeat here too, by their date', () => {
  const one = (...lines: string[]) => {
    const { backup, oneByOne } = read(file(event(...lines)))
    assert.equal(oneByOne, 0, lines.join(' '))
    const all = [...(backup.reminders ?? []), ...(backup.blocks ?? [])]
    assert.equal(all.length, 1)
    const [x] = all
    return [x.every, 'at' in x ? x.at : x.start, x.skipped]
  }
  // The same day said in different ways.
  for (const rule of [
    'FREQ=YEARLY',
    'FREQ=YEARLY;BYMONTH=4;BYMONTHDAY=12',
    'FREQ=MONTHLY;INTERVAL=1;BYMONTH=4;BYMONTHDAY=12',
  ]) {
    const [every, start] = one('DTSTART;VALUE=DATE:20260412', `RRULE:${rule}`)
    assert.equal(start, at(2026, 4, 12).toISOString())
    assert.equal(every, 'year')
  }
  // A birthday from before the calendar begins starts where it does.
  assert.deepEqual(one('DTSTART;VALUE=DATE:19500412', 'RRULE:FREQ=YEARLY'), [
    'year',
    at(1970, 4, 12).toISOString(),
    undefined,
  ])
  // On a leap day it starts on the first one, not on the 28th before it.
  assert.deepEqual(
    one(
      'DTSTART;VALUE=DATE:19520229',
      'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1',
    ),
    ['year', at(1972, 2, 29).toISOString(), undefined],
  )
  assert.deepEqual(
    one(
      'DTSTART:20260105T180000',
      'DTEND:20260105T190000',
      'RRULE:FREQ=MONTHLY;BYMONTHDAY=5',
      'EXDATE:20260305T180000',
    ),
    ['month', at(2026, 1, 5, 18).toISOString(), ['2026-03-05']],
  )
  // The last day of every month is on the 31st, or the last of a shorter one.
  assert.deepEqual(
    one('DTSTART;VALUE=DATE:20260131', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'),
    ['month', at(2026, 1, 31).toISOString(), undefined],
  )
})

test('events that repeat in other ways come in one by one', () => {
  const starts = (...lines: string[]) => {
    const { backup, oneByOne } = read(file(event(...lines)))
    assert.equal(oneByOne, 1)
    return [
      ...backup.reminders!.map((r) => r.at),
      ...backup.blocks!.map((b) => b.start),
    ]
  }
  // The last working day, from last year's to the one in two years.
  const working = starts(
    'DTSTART;VALUE=DATE:20200131',
    'RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1',
  )
  assert.equal(working.length, 36)
  assert.equal(working[0], at(2025, 12, 31).toISOString())
  // Two days a month, a fifth Friday, which not every month has, and weeks
  // from Sunday, so that Sunday and the Wednesday after it go together.
  for (const [start, rule, count] of [
    ['20260112', 'FREQ=MONTHLY;BYDAY=2MO,4MO', 71],
    ['20260130', 'FREQ=MONTHLY;BYDAY=5FR', 12],
    ['20260104', 'FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=SU,WE', 156],
    ['20260105', 'FREQ=DAILY;INTERVAL=2;BYDAY=MO', 78],
    ['20260105', 'FREQ=WEEKLY;INTERVAL=100', 2],
  ] as const) {
    const all = starts(`DTSTART;VALUE=DATE:${start}`, `RRULE:${rule}`)
    assert.equal(all.length, count, rule)
  }
  // A 31st that leaves out the shorter months.
  assert.equal(
    starts('DTSTART;VALUE=DATE:20250131', 'RRULE:FREQ=MONTHLY').length,
    21,
  )
  // One with an end too far off to look for, one first held on another day than the
  // rule means, and the last of February, which looks like the 28th until 2028.
  for (const [start, rule, dates] of [
    ['20260412', 'FREQ=YEARLY;COUNT=200', ['2026-04-12', '2027-04-12']],
    [
      '20260105',
      'FREQ=YEARLY;BYMONTH=4;BYMONTHDAY=5',
      ['2026-01-05', '2026-04-05'],
    ],
    [
      '20260105',
      'FREQ=WEEKLY;BYDAY=TU;COUNT=2',
      ['2026-01-05', '2026-01-06', '2026-01-13'],
    ],
    [
      '20260228',
      'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1',
      ['2026-02-28', '2027-02-28', '2028-02-29'],
    ],
  ] as const) {
    assert.deepEqual(
      starts(`DTSTART;VALUE=DATE:${start}`, `RRULE:${rule}`)
        .map((x) => dayKey(new Date(x)))
        .slice(0, dates.length),
      dates,
    )
  }
  const course = [
    'DTSTART;TZID=Europe/Berlin:20261201T100000',
    'DTEND;TZID=Europe/Berlin:20261201T113000',
  ]
  const three = [1, 8, 15].map(
    (d) => `2026-12-${String(d).padStart(2, '0')}T09:00:00.000Z`,
  )
  assert.deepEqual(
    starts(
      ...course,
      'RDATE;TZID=Europe/Berlin:20261208T100000,20261215T100000',
    ),
    three,
  )
})

test('events every few weeks or on the first Monday repeat here too', () => {
  const one = (start: string, rule: string) => {
    const { backup, oneByOne } = read(
      file(event(`DTSTART;VALUE=DATE:${start}`, `RRULE:${rule}`)),
    )
    assert.equal(oneByOne, 0, rule)
    const [x] = backup.blocks!
    const { days, every, by, interval, until } = x
    const said = { days, every, by, interval, until }
    return [dayKey(new Date(x.start)), JSON.parse(JSON.stringify(said))]
  }
  for (const [start, rule, repeat] of [
    // Thursday first, then the Monday of the second week after.
    [
      '20270107',
      'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH',
      { days: [0, 3], interval: 2 },
    ],
    ['20270104', 'FREQ=WEEKLY;INTERVAL=3;WKST=SU', { days: [0], interval: 3 }],
    ['20270104', 'FREQ=DAILY;INTERVAL=3', { every: 'day', interval: 3 }],
    [
      '20270104',
      'FREQ=DAILY;INTERVAL=3;COUNT=3',
      { every: 'day', interval: 3, until: '2027-01-10' },
    ],
    ['20270104', 'FREQ=MONTHLY;INTERVAL=3', { every: 'month', interval: 3 }],
    ['20270104', 'FREQ=YEARLY;INTERVAL=10', { every: 'year', interval: 10 }],
    ['20270104', 'FREQ=MONTHLY;BYDAY=1MO', { every: 'month', by: 'weekday' }],
    [
      '20270104',
      'FREQ=MONTHLY;BYDAY=MO;BYSETPOS=1',
      { every: 'month', by: 'weekday' },
    ],
    ['20270129', 'FREQ=MONTHLY;BYDAY=-1FR', { every: 'month', by: 'last' }],
    [
      '20270122',
      'FREQ=MONTHLY;INTERVAL=2;BYDAY=4FR',
      { every: 'month', by: 'weekday', interval: 2 },
    ],
    // The fourth Thursday of November, which is the last one in most years.
    [
      '20291122',
      'FREQ=YEARLY;BYMONTH=11;BYDAY=4TH',
      { every: 'year', by: 'weekday' },
    ],
    [
      '20301128',
      'FREQ=YEARLY;BYMONTH=11;BYDAY=-1TH',
      { every: 'year', by: 'last' },
    ],
  ] as const) {
    const day = `${start.slice(0, 4)}-${start.slice(4, 6)}-${start.slice(6)}`
    assert.deepEqual(one(start, rule), [day, repeat], rule)
  }
  // From before the calendar begins, it is in the same years as ever.
  assert.deepEqual(one('19650412', 'FREQ=YEARLY;INTERVAL=10'), [
    '1975-04-12',
    { every: 'year', interval: 10 },
  ])
})

test('events with an end repeat up to their last day', () => {
  const one = (...lines: string[]) => {
    const { backup, oneByOne } = read(file(event(...lines)))
    assert.equal(oneByOne, 0, lines.join(' '))
    const all = [...(backup.reminders ?? []), ...(backup.blocks ?? [])]
    assert.equal(all.length, 1)
    const days = all[0].days?.length
    return [days, all[0].every, all[0].until, all[0].skipped]
  }
  const course = [
    'DTSTART;TZID=Europe/Berlin:20261201T100000',
    'DTEND;TZID=Europe/Berlin:20261201T113000',
  ]
  // The day it is here, as it is another one far enough to the east or west.
  const here = (day: string) => dayKey(new Date(`${day}T09:00:00Z`))
  // Up to and with a day, written as a moment in UTC or as a day alone.
  for (const until of ['20261215T225959Z', '20261215T090000Z']) {
    const rule = `RRULE:FREQ=WEEKLY;UNTIL=${until};BYDAY=TU`
    assert.deepEqual(one(...course, rule), [
      1,
      undefined,
      here('2026-12-15'),
      undefined,
    ])
  }
  // Years ahead, where only its last times are looked at.
  assert.deepEqual(
    one(...course, 'RRULE:FREQ=WEEKLY;UNTIL=20351231T090000Z')[2],
    here('2035-12-25'),
  )
  // The end is before that day's time, so the last one is a week earlier.
  assert.deepEqual(
    one(...course, 'RRULE:FREQ=WEEKLY;UNTIL=20261215T085900Z')[2],
    here('2026-12-08'),
  )
  assert.deepEqual(
    one(
      ...course,
      'RRULE:FREQ=WEEKLY;COUNT=5',
      'EXDATE:20261222T090000Z',
      'EXDATE;TZID=Europe/Berlin:20261229T100000',
    ),
    [
      1,
      undefined,
      here('2026-12-29'),
      [here('2026-12-22'), here('2026-12-29')],
    ],
  )
  const day = 'DTSTART;VALUE=DATE:20260412'
  for (const [rule, days, every, until] of [
    ['FREQ=DAILY;UNTIL=20260420', 7, undefined, '2026-04-20'],
    ['FREQ=DAILY;COUNT=3', 3, undefined, '2026-04-14'],
    ['FREQ=YEARLY;COUNT=40', undefined, 'year', '2065-04-12'],
    ['FREQ=YEARLY;UNTIL=20260601', undefined, 'year', '2026-06-01'],
    ['FREQ=MONTHLY;UNTIL=20270101', undefined, 'month', '2027-01-01'],
    ['FREQ=MONTHLY;UNTIL=20990101', undefined, 'month', '2099-01-01'],
  ] as const) {
    assert.deepEqual(one(day, `RRULE:${rule}`), [days, every, until, undefined])
  }
})

test('one time of a series changed later replaces the one brought in', () => {
  const master = event(
    'UID:m',
    'DTSTART:20261201T090000Z',
    'RRULE:FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=1,15;COUNT=3',
  )
  const before = read(file(master)).backup.reminders!
  const after = read(
    file(
      master,
      event(
        'UID:m',
        'RECURRENCE-ID:20270201T090000Z',
        'DTSTART:20270202T100000Z',
      ),
    ),
  ).backup.reminders!
  assert.deepEqual(
    before.map((r) => r.id).sort(),
    after.map((r) => r.id).sort(),
  )
  const id = before.find((r) => r.at.startsWith('2027'))!.id
  assert.equal(after.find((r) => r.id === id)!.at, '2027-02-02T10:00:00.000Z')
})

test('rules by the hour, and a file whose events are long over', () => {
  const hourly = event('DTSTART:20261201T090000Z', 'RRULE:FREQ=HOURLY')
  assert.match(String(readIcs(file(hourly), NOW)), /could be read/)
  const over = event(
    'DTSTART:20101201T090000Z',
    'RRULE:FREQ=MONTHLY;BYDAY=1WE,3WE;COUNT=5',
  )
  assert.match(String(readIcs(file(over), NOW)), /more than a year ago/)
})

/** All-day blocks of every kind, as one starts on each day of a year. */
const allDayOnes = Array.from({ length: 365 }, (_, i) => {
  const { start, end } = wholeDays(at(2026, 1, 1 + i), 1 + (i % 9))
  return {
    id: `day${i}`,
    title: 'Away',
    start: start.toISOString(),
    end: end.toISOString(),
    allDay: true,
    ...(i % 3 === 0 && {
      every: 'year' as const,
      skipped: [dayKey(at(2027, 1, 1 + i))],
      until: '2031-12-31',
    }),
    ...(i % 2 === 0 && {
      alertOn: { daysBefore: i % 29, time: i % 4 === 0 ? '00:00' : '18:05' },
    }),
    ...(i % 2 === 0 &&
      i % 29 < 28 && {
        alertOnEarlier: { daysBefore: (i % 29) + 1, time: '12:10' },
      }),
    updatedAt: 9,
  }
})

test('a calendar exported from here comes back as it was, not twice', () => {
  const here = {
    reminders: [
      {
        id: 'tea',
        title: 'Tea; with, Ana',
        description: 'Line one\n<b>two</b>',
        at: at(2026, 12, 23, 16).toISOString(),
        followUp: { everyMinutes: 5, times: 3 },
        updatedAt: 9,
      },
      {
        id: 'plants',
        title: 'Plants',
        at: at(2026, 12, 21, 8).toISOString(),
        days: [0, 3] as (0 | 3)[],
        skipped: ['2026-12-24'],
        updatedAt: 9,
      },
      {
        id: 'rent',
        title: 'Rent',
        at: at(2026, 12, 31, 9).toISOString(),
        every: 'month' as const,
        until: '2027-06-10',
        skipped: ['2027-02-28'],
        updatedAt: 9,
      },
      {
        id: 'first',
        title: 'Pay',
        at: at(2026, 12, 1, 9).toISOString(),
        every: 'month' as const,
        updatedAt: 9,
      },
      {
        id: 'club',
        title: 'Club',
        at: at(2026, 12, 7, 19).toISOString(),
        every: 'month' as const,
        by: 'weekday' as const,
        interval: 2,
        updatedAt: 9,
      },
      {
        id: 'water',
        title: 'Water',
        at: at(2026, 12, 7, 19).toISOString(),
        every: 'day' as const,
        interval: 3,
        until: '2027-03-01',
        updatedAt: 9,
      },
      {
        id: 'leap',
        title: 'Leap day',
        at: at(2024, 2, 29, 9).toISOString(),
        every: 'year' as const,
        updatedAt: 9,
      },
    ],
    blocks: [
      {
        id: 'review',
        title: 'Review',
        start: at(2026, 1, 30, 23).toISOString(),
        end: at(2026, 1, 31, 1).toISOString(),
        every: 'month' as const,
        updatedAt: 9,
      },
      {
        id: 'gym',
        title: 'Gym',
        start: at(2026, 12, 22, 23).toISOString(),
        end: at(2026, 12, 23, 1).toISOString(),
        days: [1] as 1[],
        until: '2027-03-04',
        alertMinutesBefore: 0,
        alertEarlier: 2880,
        updatedAt: 9,
      },
      ...allDayOnes,
    ],
    unsynced: [],
    deleted: [],
    checklists: [],
    checks: [],
  }
  const { backup } = read(makeIcs(here, NOW))
  const again = importBackup(here, backup, 50)
  assert.deepEqual([again.added, again.updated], [0, 0])
  assert.equal(again.data.reminders.length, 7)

  const none = { ...here, reminders: [], blocks: [] }
  const back = importBackup(none, backup, 50).data
  const plain = (x: unknown) => JSON.parse(JSON.stringify(x))
  const stamped = (list: object[]) =>
    list.map((x) => ({ ...x, updatedAt: 50, zone: deviceZone() }))
  // Those that repeat are read after the others.
  const byId = (list: { id: string }[]) =>
    list.toSorted((a, b) => (a.id < b.id ? -1 : 1))
  assert.deepEqual(plain(back.reminders), stamped(here.reminders))
  assert.deepEqual(plain(byId(back.blocks)), stamped(byId(here.blocks)))
})

test('a weekly time missing on its first day keeps its hour after it', (t) => {
  // In most of Europe there is no 2:30 on this Sunday.
  if (at(2026, 3, 29, 2).getHours() === 2) return t.skip('it exists here')
  const [r] = read(file(event('DTSTART:20260329T023000', 'RRULE:FREQ=WEEKLY')))
    .backup.reminders!
  assert.equal(r.at, new Date(2026, 3, 5, 2, 30).toISOString())
})
