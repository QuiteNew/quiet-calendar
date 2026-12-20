import assert from 'node:assert/strict'
import { test } from 'node:test'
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
