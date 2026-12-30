import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayKey } from './dates.ts'
import { parseQuickEntry, type QuickEntry } from './quickAdd.ts'

// Wednesday 16 December 2026, 10:00 local time.
const NOW = new Date(2026, 11, 16, 10, 0)
const on = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m)

const parse = (text: string) => parseQuickEntry(text, NOW)

test('a weekday and a time make a one-off reminder', () => {
  assert.deepEqual(parse('dentist tue 4pm'), {
    kind: 'reminder',
    title: 'Dentist',
    at: on(22, 16),
  })
  assert.deepEqual(parse('Call Ana on Friday at 18:30'), {
    kind: 'reminder',
    title: 'Call Ana',
    at: on(18, 18, 30),
  })
})

test('today means today and next pushes a week ahead', () => {
  assert.deepEqual(parse('dentist wed 4pm')?.kind, 'reminder')
  assert.deepEqual((parse('dentist wed 4pm') as { at: Date }).at, on(16, 16))
  assert.deepEqual(
    (parse('dentist next wed 4pm') as { at: Date }).at,
    on(23, 16),
  )
})

test('a time alone is the next one to come', () => {
  assert.deepEqual((parse('stretch 4 pm') as { at: Date }).at, on(16, 16))
  assert.deepEqual((parse('stretch 9:30') as { at: Date }).at, on(17, 9, 30))
})

test('every with weekdays makes a repeating reminder', () => {
  assert.deepEqual(parse('pilates every mon wed 8am'), {
    kind: 'reminder',
    title: 'Pilates',
    at: on(16, 8),
    days: [0, 2],
  })
  assert.deepEqual(
    (parse('water plants every mon and thu 7pm') as { days: number[] }).days,
    [0, 3],
  )
  assert.deepEqual(
    (parse('stand up weekdays 9:15') as { days: number[] }).days,
    [0, 1, 2, 3, 4],
  )
  assert.deepEqual(
    (parse('vitamins every day 8am') as { days: number[] }).days,
    [0, 1, 2, 3, 4, 5, 6],
  )
})

test('every with a range of times makes a repeating time block', () => {
  assert.deepEqual(parse('gym every tue thu 7-8pm'), {
    kind: 'block',
    title: 'Gym',
    start: on(16, 19),
    end: on(16, 20),
    days: [1, 3],
  })
})

test('a range of times makes a time block', () => {
  assert.deepEqual(parse('deep work tomorrow 9-11'), {
    kind: 'block',
    title: 'Deep work',
    start: on(17, 9),
    end: on(17, 11),
  } satisfies QuickEntry)
  assert.deepEqual(parse('gym fri 7-8pm'), {
    kind: 'block',
    title: 'Gym',
    start: on(18, 19),
    end: on(18, 20),
  })
  assert.deepEqual(parse('workshop dec 21 2pm to 4'), {
    kind: 'block',
    title: 'Workshop',
    start: on(21, 14),
    end: on(21, 16),
  })
  assert.deepEqual(parse('focus 10-2 tomorrow'), {
    kind: 'block',
    title: 'Focus',
    start: on(17, 10),
    end: on(17, 14),
  })
})

test('dates by month roll over into next year once past', () => {
  assert.deepEqual((parse('party 31 dec 8pm') as { at: Date }).at, on(31, 20))
  assert.deepEqual(
    (parse('rent jan 1 9am') as { at: Date }).at,
    new Date(2027, 0, 1, 9),
  )
  assert.deepEqual(
    (parse('rent december 1 9am') as { at: Date }).at,
    new Date(2027, 11, 1, 9),
  )
})

test('in some minutes or hours counts from now', () => {
  assert.deepEqual(parse('tea in 20 min'), {
    kind: 'reminder',
    title: 'Tea',
    at: on(16, 10, 20),
  })
  assert.deepEqual(
    (parse('in 2 hours check oven') as { at: Date }).at,
    on(16, 12),
  )
})

test('numbers that are not times stay in the title', () => {
  assert.equal(parse('read 20 pages 9pm')?.title, 'Read 20 pages')
  assert.equal(parse('buy 2 tickets for may 3 at 5pm')?.title, 'Buy 2 tickets')
})

test('no time or no title gives nothing', () => {
  assert.equal(parse(''), null)
  assert.equal(parse('dentist'), null)
  assert.equal(parse('dentist tuesday'), null)
  assert.equal(parse('tomorrow 4pm'), null)
})

test('tonight puts a time without am or pm in the evening', () => {
  const block = (text: string) => {
    const e = parse(text) as { start: Date; end: Date }
    return [e.start, e.end]
  }
  assert.deepEqual(block('dinner tonight 7-8'), [on(16, 19), on(16, 20)])
  assert.deepEqual(block('party tonight 11-1'), [on(16, 23), on(17, 1)])
  assert.deepEqual(
    (parse('call tonight at 8:15') as { at: Date }).at,
    on(16, 20, 15),
  )
  // Written out, a time stays as it is.
  assert.deepEqual(block('swim tonight 7-8am'), [on(16, 7), on(16, 8)])
  assert.deepEqual((parse('film tonight 19:00') as { at: Date }).at, on(16, 19))
})

test('today with a time already over means later today', () => {
  // At 10:00, "today 7" can only be this evening, but "today 9-11" is
  // still going and "today 9am" is written out.
  assert.deepEqual(
    (parse('dinner today 7:30') as { at: Date }).at,
    on(16, 19, 30),
  )
  assert.deepEqual(
    (parse('work today 9-11') as { start: Date }).start,
    on(16, 9),
  )
  assert.deepEqual((parse('call today 9am') as { at: Date }).at, on(16, 9))
  assert.deepEqual(
    (parse('lunch today 12:30') as { at: Date }).at,
    on(16, 12, 30),
  )
})

test('days counted from today and days of the month', () => {
  const at = (text: string) => {
    const entry = parse(text)
    assert.equal(entry?.title, 'Tea', text)
    return (entry as { at: Date }).at
  }
  assert.deepEqual(at('tea in 3 days 4pm'), on(19, 16))
  assert.deepEqual(at('tea in two weeks 4pm'), on(30, 16))
  assert.deepEqual(at('tea in a week 4pm'), on(23, 16))
  assert.deepEqual(at('tea next week 4pm'), on(23, 16))
  assert.deepEqual(at('tea next month 4pm'), new Date(2027, 0, 16, 16))
  assert.deepEqual(at('tea day after tomorrow 4pm'), on(18, 16))
  assert.deepEqual(at('tea the day after tomorrow at 4pm'), on(18, 16))
  assert.deepEqual(at('tea this friday 4pm'), on(18, 16))
  assert.deepEqual(at('tea on the 20th 4pm'), on(20, 16))
  // The 5th has been this month.
  assert.deepEqual(at('tea on the 5th 4pm'), new Date(2027, 0, 5, 16))
  // A month after January 31 is the last of February, and then the 31st
  // comes round in March.
  const january = new Date(2027, 0, 31, 10)
  const from = (text: string) =>
    (parseQuickEntry(text, january) as { at: Date }).at
  assert.deepEqual(from('tea in 1 month 4pm'), new Date(2027, 1, 28, 16))
  assert.deepEqual(from('tea on the 30th 4pm'), new Date(2027, 2, 30, 16))
})

test('written dates, with a year or in the order of the device', () => {
  const at = (text: string, dayFirst: boolean) => {
    const entry = parseQuickEntry(text, NOW, () => dayFirst)
    assert.equal(entry?.title, 'Tea', text)
    return (entry as { at: Date }).at
  }
  for (const text of ['24.12.', '24.12.2026', '2026-12-24', '24th dec']) {
    assert.deepEqual(at(`tea ${text} 16:00`, false), on(24, 16), text)
  }
  assert.deepEqual(at('tea dec 24 2027 4pm', true), new Date(2027, 11, 24, 16))
  assert.deepEqual(at('tea 24 dec 2027 4pm', true), new Date(2027, 11, 24, 16))
  assert.deepEqual(at('tea 5/3 4pm', true), new Date(2027, 2, 5, 16))
  assert.deepEqual(at('tea 5/3 4pm', false), new Date(2027, 4, 3, 16))
  // Only one order fits, whatever the device does.
  assert.deepEqual(at('tea 24/12 4pm', false), on(24, 16))
  assert.deepEqual(at('tea 12/24 4pm', true), on(24, 16))
})

test('what only looks like a date stays in the title', () => {
  for (const [text, title] of [
    ['cut 1/2 kg butter 4pm', 'Cut 1/2 kg butter'],
    ['support 24/7 4pm', 'Support 24/7'],
    ['tea feb 30 4pm', 'Tea feb 30'],
    ['tea 2026-02-30 4pm', 'Tea 2026-02-30'],
    ['read the news 4pm', 'Read the news'],
    ['one day in paris 4pm', 'One day in paris'],
    ['call in 999999 months 4pm', 'Call in 999999 months'],
  ]) {
    const entry = parse(text)
    assert.equal(entry?.title, title)
    assert.deepEqual((entry as { at: Date }).at, on(16, 16), text)
  }
})

test('the same time twice is a reminder, not a whole day', () => {
  assert.deepEqual(parse('tea 4pm-4pm'), {
    kind: 'reminder',
    title: 'Tea',
    at: on(16, 16),
  })
  assert.equal(parse('tea 9-9')?.kind, 'block')
})

test('how long from now, in words or short', () => {
  for (const [text, minutes] of [
    ['an hour', 60],
    ['half an hour', 30],
    ['an hour and a half', 90],
    ['1.5 hours', 90],
    ['1h 30m', 90],
    ['1h30', 90],
    ['2 hours 15 minutes', 135],
    ['45m', 45],
    ['45min', 45],
  ] as const) {
    assert.deepEqual(
      parse(`call in ${text}`),
      {
        kind: 'reminder',
        title: 'Call',
        at: new Date(NOW.getTime() + minutes * 60_000),
      },
      text,
    )
  }
})

test('a time with how long it takes makes a time block', () => {
  const block = (start: Date, end: Date, title = 'Gym') => ({
    kind: 'block',
    title,
    start,
    end,
  })
  assert.deepEqual(
    parse('gym 7pm for 90 min'),
    block(on(16, 19), on(16, 20, 30)),
  )
  assert.deepEqual(
    parse('gym for an hour tomorrow 7am'),
    block(on(17, 7), on(17, 8)),
  )
  assert.deepEqual(parse('gym 10pm for 8 hours'), block(on(16, 22), on(17, 6)))
  // An end past noon the next day isn't taken for the same afternoon.
  assert.deepEqual(parse('gym 11am for 14 hours'), block(on(16, 11), on(17, 1)))
  assert.deepEqual(
    parse('gym in 30 min for half an hour'),
    block(on(16, 10, 30), on(16, 11)),
  )
  assert.deepEqual(
    (parse('gym every mon 7am for 1h') as { days: number[] }).days,
    [0],
  )
  // Lengths that aren't, or that go with the title.
  for (const [text, title] of [
    ['swim for 500m 6pm', 'Swim for 500m'],
    ['trip 6pm for 2 days', 'Trip for 2 days'],
    ['gift 6pm for a friend', 'Gift for a friend'],
    ['table for two 6pm', 'Table for two'],
    ['trip for 30 hours 6pm', 'Trip for 30 hours'],
  ]) {
    assert.deepEqual(parse(text), { kind: 'reminder', title, at: on(16, 18) })
  }
})

test('noon, midnight and hours with to between them', () => {
  assert.deepEqual((parse('lunch at noon') as { at: Date }).at, on(16, 12))
  assert.deepEqual((parse('sleep at midnight') as { at: Date }).at, on(17, 0))
  // Where Friday ends, not where it starts.
  assert.deepEqual(
    (parse('cake friday midnight') as { at: Date }).at,
    on(19, 0),
  )
  assert.deepEqual(parse('party friday 8pm until midnight'), {
    kind: 'block',
    title: 'Party',
    start: on(18, 20),
    end: on(19, 0),
  })
  for (const text of ['work friday 9 to 5', 'work from 9 to 5 friday']) {
    assert.deepEqual(parse(text), {
      kind: 'block',
      title: 'Work',
      start: on(18, 9),
      end: on(18, 17),
    })
  }
  assert.equal(parse('midnight mass 11pm')?.title, 'Midnight mass')
  assert.equal(parse('read 2 to 3 chapters 8pm')?.title, 'Read 2 to 3 chapters')
})

test('every month or year, with the date said in different ways', () => {
  const said = (text: string) => {
    const x = parse(text)
    if (!x) return null
    const at = x.kind === 'block' ? x.start : x.at
    return [x.title, x.every, at.getMonth() + 1, at.getDate(), at.getHours()]
  }
  for (const text of [
    'rent every month on the 5th 9am',
    'rent every month on 5th at 9am',
    'rent on the 5th of every month 9am',
    'rent every 5th 9am',
    'rent every 5th of the month 9am',
    'rent 9am monthly on the 5th',
    'every month the 5th rent 9am',
  ]) {
    assert.deepEqual(said(text), ['Rent', 'month', 1, 5, 9], text)
  }
  for (const text of [
    "ana's birthday every year dec 24 8am",
    "ana's birthday every dec 24 8am",
    "ana's birthday every 24th december at 8am",
    "ana's birthday dec 24 8am yearly",
    "ana's birthday 24.12. annually 8am",
  ]) {
    assert.deepEqual(said(text), ["Ana's birthday", 'year', 12, 24, 8], text)
  }
  // Without a date it is today's, and a year said is where it starts.
  assert.deepEqual(said('backup every month 6pm'), [
    'Backup',
    'month',
    12,
    16,
    18,
  ])
  const born = parse('ben every year march 3 1990 10am') as { at: Date }
  assert.equal(born.at.getFullYear(), 1990)
  // One already over today still goes by today's date, at the time typed.
  assert.deepEqual(said('backup every month 9am'), [
    'Backup',
    'month',
    12,
    16,
    9,
  ])
  assert.deepEqual(said('tea today 7:30 every month'), [
    'Tea',
    'month',
    12,
    16,
    7,
  ])
  // The next leap day, and a date that never comes stays in the title.
  assert.deepEqual(said('party every feb 29 8pm'), ['Party', 'year', 2, 29, 20])
  const leap = parse('party feb 29 every year 8pm') as { at: Date }
  assert.equal(leap.at.getFullYear(), 2028)
  assert.equal(parse('party every feb 30 8pm')?.every, undefined)
  assert.equal(parse('party every 45th 8pm')?.title, 'Party every 45th')
  const block = parse('review every month on the 20th 2-3pm')
  assert.deepEqual(
    [block?.kind, block?.every, block?.days],
    ['block', 'month', undefined],
  )
})

test('monthly and yearly can be part of a title', () => {
  for (const [text, title] of [
    ['monthly report fri 3pm', 'Monthly report'],
    ['write the yearly review tomorrow 10am', 'Write the yearly review'],
    ['the 5th of every kind 9am', 'Of every kind'],
  ]) {
    const x = parse(text)
    assert.deepEqual([x?.title, x?.every], [title, undefined])
  }
})

test('until says the last day of something that repeats', () => {
  const said = (text: string) => {
    const x = parse(text)
    if (!x) return null
    const at = x.kind === 'block' ? x.start : x.at
    return [x.title, x.until, dayKey(at)]
  }
  for (const [text, until] of [
    ['gym every tue thu 7-8pm until jan 30', '2027-01-30'],
    ['gym until jan 30 every tue thu 7-8pm', '2027-01-30'],
    ['gym every tue 7pm till 30.1.', '2027-01-30'],
    ['gym every tue 7pm until 2027-01-30', '2027-01-30'],
    ['gym every tue 7pm until friday', '2026-12-18'],
    ['gym every tue 7pm until the 5th', '2027-01-05'],
    ['gym every tue 7pm until next month', '2027-01-16'],
    ['gym every tue until june 7pm', '2027-06-30'],
    ['gym every tue 7pm until december', '2026-12-31'],
    ['gym every tue 7pm until feb 2028', '2028-02-29'],
    ['gym every tue 7pm until 2027', '2027-12-31'],
    ['gym every month 9am until 11am until june', '2027-06-30'],
  ]) {
    assert.deepEqual(said(text), ['Gym', until, '2026-12-16'], text)
  }
  // With a first day too, for days of the week and for a date.
  assert.deepEqual(said('course every tue 7pm from jan 4 until mar 1'), [
    'Course',
    '2027-03-01',
    '2027-01-04',
  ])
  assert.deepEqual(said('rent every 5th 9am until june'), [
    'Rent',
    '2027-06-30',
    '2027-01-05',
  ])
})

test('until something that is no last day reads as before', () => {
  // Without repeating, the date is the day it is on.
  assert.deepEqual(parse('pay until fri 9am'), {
    kind: 'reminder',
    title: 'Pay',
    at: on(18, 9),
  })
  assert.equal(parse('wait until june 9am')?.title, 'Wait until june')
  assert.equal(parse('gym every tue 9am until 11am')?.until, undefined)
  assert.equal(parse('gym every tue 9am until 11am')?.kind, 'block')
  assert.equal(parse('gym every tue 9am until 1999')?.until, undefined)
})

test('every few days, weeks, months or years', () => {
  const said = (text: string) => {
    const { kind, title, ...x } = parse(text)!
    const { days, every, by, interval, until } = x
    const at = 'at' in x ? x.at : x.start
    const repeat = { days, every, by, interval, until }
    return [title, dayKey(at), JSON.parse(JSON.stringify(repeat)), kind].slice(
      0,
      3,
    )
  }
  // It is Wednesday the 16th, 10:00.
  // Half typed, the "and" isn't part of the title.
  assert.equal(parse('gym 7pm every mon and')?.title, 'Gym')
  for (const [text, first, repeat] of [
    [
      'bins every other week on mon 7am',
      '2026-12-21',
      { days: [0], interval: 2 },
    ],
    ['bins every 2 weeks tue 7am', '2026-12-22', { days: [1], interval: 2 }],
    [
      'bins every two weeks on tue and thu 7am',
      '2026-12-17',
      { days: [1, 3], interval: 2 },
    ],
    ['bins every other tue 7am', '2026-12-22', { days: [1], interval: 2 }],
    ['bins every 3rd fri 7am', '2026-12-18', { days: [4], interval: 3 }],
    ['bins every 2 weeks 7pm', '2026-12-16', { days: [2], interval: 2 }],
    // Its time today is over, so the weeks count from the next one.
    ['bins every other wed 7am', '2026-12-23', { days: [2], interval: 2 }],
    [
      'bins every 2 weeks on mon from jan 5 7am',
      '2027-01-11',
      { days: [0], interval: 2 },
    ],
    ['bins every 3 days 6pm', '2026-12-16', { every: 'day', interval: 3 }],
    ['bins every other day 8am', '2026-12-17', { every: 'day', interval: 2 }],
    [
      'bins every 3 months on the 5th 9am',
      '2027-01-05',
      { every: 'month', interval: 3 },
    ],
    [
      'bins every 10 years on june 1 9am',
      '2027-06-01',
      { every: 'year', interval: 10 },
    ],
    [
      'bins every other week 7pm until march',
      '2026-12-16',
      { days: [2], interval: 2, until: '2027-03-31' },
    ],
    // Each of them.
    ['bins every week on tue and thu 7pm', '2026-12-16', { days: [1, 3] }],
    ['bins weekly on fri 7pm', '2026-12-16', { days: [4] }],
    ['bins each day 7pm', '2026-12-16', { days: [0, 1, 2, 3, 4, 5, 6] }],
  ] as const) {
    assert.deepEqual(said(text), ['Bins', first, repeat], text)
  }
  for (const [text, first, repeat] of [
    [
      'club every first monday 7pm',
      '2027-01-04',
      { every: 'month', by: 'weekday' },
    ],
    [
      'club the first monday of every month 7pm',
      '2027-01-04',
      { every: 'month', by: 'weekday' },
    ],
    [
      'club every month on the 1st monday 7pm',
      '2027-01-04',
      { every: 'month', by: 'weekday' },
    ],
    [
      'club every second tue of the month 7pm',
      '2027-01-12',
      { every: 'month', by: 'weekday' },
    ],
    [
      'club every last fri 7pm until june',
      '2026-12-25',
      { every: 'month', by: 'last', until: '2027-06-30' },
    ],
    [
      'club every 3 months on the last fri 7pm',
      '2026-12-25',
      { every: 'month', by: 'last', interval: 3 },
    ],
    [
      'club every third wed of the month 7pm',
      '2026-12-16',
      { every: 'month', by: 'weekday' },
    ],
    [
      'club every 4th thu of november 7pm',
      '2027-11-25',
      { every: 'year', by: 'weekday' },
    ],
    [
      'club last mon of may 7pm every year',
      '2027-05-31',
      { every: 'year', by: 'last' },
    ],
    [
      'club every year on the first mon of may 7pm',
      '2027-05-03',
      { every: 'year', by: 'weekday' },
    ],
  ] as const) {
    assert.deepEqual(said(text), ['Club', first, repeat], text)
  }
})

test('words that only look like repeating stay in the title', () => {
  for (const [text, title] of [
    ['read every second page 9am', 'Read every second page'],
    ['call every other friend 9am', 'Call every other friend'],
    ['stretch every 2 hours 9am', 'Stretch every 2 hours'],
    ['check every 100 days 9am', 'Check every 100 days'],
    ['weekly report fri 3pm', 'Weekly report'],
    ['last call fri 3pm', 'Last call'],
    ['call every 2 tue 3pm', 'Call every 2'],
    ['dentist first mon of january 3pm', 'Dentist first of january'],
  ]) {
    const x = parse(text)!
    assert.deepEqual([x.title, x.every, x.days], [title, undefined, undefined])
  }
})

test('how much energy it takes', () => {
  for (const [text, title, effort] of [
    ['taxes tue 4pm takes a lot', 'Taxes', 'lot'],
    ['taxes takes a lot tue 4pm', 'Taxes', 'lot'],
    ['taxes takes a lot 4pm', 'Taxes', 'lot'],
    ['call mum at 7pm takes a little', 'Call mum', 'little'],
    ['deep work tomorrow 9-11 takes some', 'Deep work', 'some'],
    ['gym every tue 7-8pm Takes A Lot until june', 'Gym', 'lot'],
    ['stretch in 20 min takes a little', 'Stretch', 'little'],
    ['walk in 20 min for 30 min takes a little', 'Walk', 'little'],
    // Part of what it is called.
    [
      'talk takes a lot of courage 4pm',
      'Talk takes a lot of courage',
      undefined,
    ],
    ['mum takes some pills 9am', 'Mum takes some pills', undefined],
    ['maya takes a bow 9pm', 'Maya takes a bow', undefined],
    ['sleep a lot 9pm', 'Sleep a lot', undefined],
  ] as const) {
    const x = parse(text)!
    assert.deepEqual([x.title, x.effort], [title, effort], text)
  }
  // Nothing else of the line changes with it.
  assert.deepEqual(parse('gym every tue 7-8pm takes a lot until june'), {
    ...parse('gym every tue 7-8pm until june'),
    effort: 'lot',
  })
  assert.equal(parse('takes a lot 9pm'), null)
})

test('days and short names written with a dot', () => {
  const same = (dotted: string, plain: string) => {
    const read = parse(dotted)
    assert.ok(read, dotted)
    assert.deepEqual(read, parse(plain), dotted)
  }
  same('dentist 24. dec 4pm', 'dentist dec 24 4pm')
  same('dentist 24. dec. 4pm', 'dentist dec 24 4pm')
  same('dentist 24. december 2027 4pm', 'dentist dec 24 2027 4pm')
  same('dentist dec. 24 4pm', 'dentist dec 24 4pm')
  same('dentist tue. 4pm', 'dentist tue 4pm')
  same('gym every mon. and thu. 7pm', 'gym every mon thu 7pm')
  same('birthday every 24. dec 8am', 'birthday every dec 24 8am')
  same('rent every month on the 5. 9am', 'rent every month on the 5th 9am')
  same('rent every 5. 9am', 'rent every 5th 9am')
  same('gym every mon 7pm until 1. mar', 'gym every mon 7pm until mar 1')
  same('gym every mon 7pm until june.', 'gym every mon 7pm until june')
  // Not dates: a day there isn't, a numbered line and the end of a sentence.
  assert.equal(parse('party 32. dec 4pm')?.title, 'Party 32. dec')
  assert.equal(parse('1. call mum 4pm')?.title, '1. call mum')
  assert.equal(parse('finish chapter 3. 4pm')?.title, 'Finish chapter 3.')
})

test('a countdown is asked for beside the date, or up front', () => {
  for (const [line, title, countdown] of [
    ['exam jan 14 9am countdown', 'Exam', true],
    ['exam jan 14 9am, count down', 'Exam', true],
    ['exam jan 14 countdown 9am', 'Exam', true],
    ['exam 9-11am jan 14 countdown takes a lot', 'Exam', true],
    ['Countdown to exam jan 14 9am', 'Exam', true],
    ['count down to jan 14 9am exam', 'Exam', true],
    ['trip in 30 days 9am countdown', 'Trip', true],
    ['ana every jan 3 9am countdown', 'Ana', true],
    ['rent every month on the 5th 9am countdown', 'Rent', true],
    // Part of the title.
    ['new year countdown dec 31 11pm', 'New year countdown', undefined],
    ['dec 31 11pm countdown party', 'Countdown party', undefined],
    ['countdown fri 8pm', 'Countdown', undefined],
    ['fri 8pm countdown', 'Countdown', undefined],
    ['countdown to fri 8pm', 'Countdown', undefined],
    ['count the towels fri 8pm', 'Count the towels', undefined],
    ['countdowns jan 14 9am', 'Countdowns', undefined],
    ['exam jan 14 9am count sheep', 'Exam count sheep', undefined],
    [
      'watch countdown to launch jan 14 9am',
      'Watch countdown to launch',
      undefined,
    ],
    ['countdown party plan jan 14 9am', 'Countdown party plan', undefined],
    // Back too soon for one.
    ['gym every tue 7pm countdown', 'Gym countdown', undefined],
    ['vitamins every day 9am countdown', 'Vitamins countdown', undefined],
  ] as const) {
    const entry = parse(line)
    assert.deepEqual([entry?.title, entry?.countdown], [title, countdown], line)
  }
  assert.deepEqual(parse('exam jan 14 9am countdown'), {
    ...parse('exam jan 14 9am'),
    countdown: true,
  })
})
