import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayKey, formatTime, shortDay, toLocalInputValue } from './dates.ts'
import { besides, nextFree, overlapLabel, overlapsOf } from './overlaps.ts'
import type { TimeBlock } from './types.ts'

// Monday 4 January 2027, at noon.
const now = new Date(2027, 0, 4, 12)
const at = (day: number, hour: number, minute = 0) =>
  new Date(2027, 0, day, hour, minute).toISOString()
const block = (
  title: string,
  start: string,
  end: string,
  rest: Partial<TimeBlock> = {},
): TimeBlock => ({ id: title, title, start, end, ...rest })
const titles = (found: { title: string }[]) => found.map((x) => x.title)

const gym = block('Gym', at(5, 19), at(5, 20))
const dinner = block('Dinner', at(5, 20), at(5, 21, 30))

test('a time block says what it runs into, not what it only touches', () => {
  const others = [dinner, gym]
  const on = (start: string, end: string) =>
    titles(overlapsOf({ start, end }, others, now))
  assert.deepEqual(on(at(5, 18), at(5, 19)), [])
  assert.deepEqual(on(at(5, 18), at(5, 19, 1)), ['Gym'])
  assert.deepEqual(on(at(5, 19, 59), at(5, 20, 1)), ['Gym', 'Dinner'])
  assert.deepEqual(on(at(5, 21, 30), at(5, 23)), [])
  assert.deepEqual(on(at(5, 12), at(5, 23)), ['Gym', 'Dinner'])
  assert.deepEqual(on(at(6, 19), at(6, 20)), [])
  // While the end is still before the start, or a time is missing.
  assert.deepEqual(on(at(5, 20), at(5, 19)), [])
  assert.deepEqual(on(at(5, 19), at(5, 19)), [])
  assert.deepEqual(on('T19:00', at(5, 20)), [])
})

test('what is all day leaves the hours of its days free', () => {
  const holiday = block('Holiday', at(5, 0), at(6, 0), { allDay: true })
  const draft = { start: at(5, 19), end: at(5, 20) }
  assert.deepEqual(overlapsOf(draft, [holiday], now), [])
  assert.deepEqual(titles(overlapsOf(draft, [holiday, gym], now)), ['Gym'])
})

test('a block that runs past midnight counts on the day after', () => {
  const shift = block('Night shift', at(4, 22), at(5, 6))
  const found = overlapsOf({ start: at(5, 5), end: at(5, 7) }, [shift], now)
  assert.deepEqual(titles(found), ['Night shift'])
  const each = { ...shift, days: [0, 1, 2, 3, 4] as TimeBlock['days'] }
  const later = overlapsOf({ start: at(9, 5), end: at(9, 7) }, [each], now)
  assert.deepEqual(titles(later), ['Night shift'])
})

test('one that repeats is looked through for three months', () => {
  const tuesdays = {
    start: at(5, 19, 30),
    end: at(5, 20, 30),
    days: [1 as const],
  }
  assert.deepEqual(titles(overlapsOf(tuesdays, [gym], now)), ['Gym'])
  const weekly = { ...gym, days: [1 as const] }
  const found = overlapsOf(tuesdays, [weekly], now)
  assert.equal(found.length, 14)
  assert.equal(dayKey(found[0].start), '2027-01-05')
  assert.equal(dayKey(found[13].start), '2027-04-06')
  // From today on when it began long ago, and not on a day left out.
  const old = {
    start: new Date(2025, 0, 7, 19, 30).toISOString(),
    end: new Date(2025, 0, 7, 20, 30).toISOString(),
    days: [1 as const],
  }
  assert.equal(dayKey(overlapsOf(old, [weekly], now)[0].start), '2027-01-05')
  assert.equal(overlapsOf(old, [weekly], now).length, 13)
  const without = { ...tuesdays, skipped: ['2027-01-05'] }
  assert.deepEqual(overlapsOf(without, [gym], now), [])
  // Right after it each time, also on the second Tuesday.
  const after = { ...tuesdays, start: at(5, 20), end: at(5, 21) }
  assert.deepEqual(overlapsOf(after, [weekly], now), [])
  assert.deepEqual(
    overlapsOf({ ...tuesdays, end: at(5, 19, 10) }, [weekly], now),
    [],
  )
  // Around the clock, one day begins where the one before ends.
  const always = {
    start: at(5, 0),
    end: at(6, 0),
    days: [0, 1, 2, 3, 4, 5, 6] as TimeBlock['days'],
  }
  const early = block('Early', at(7, 0), at(7, 1))
  assert.deepEqual(titles(overlapsOf(always, [early], now)), ['Early'])
  // Every other week, it only meets every other time.
  const second = { ...tuesdays, interval: 2 }
  assert.equal(overlapsOf(second, [weekly], now).length, 7)
})

test('the next free time is as long, and on the same day', () => {
  const free = (start: string, end: string, others = [gym, dinner]) => {
    const found = nextFree({ start, end }, others, now)
    return found && toLocalInputValue(found)
  }
  assert.equal(free(at(5, 19), at(5, 20)), '2027-01-05T21:30')
  // Too long for the gap between the two.
  const late = block('Film', at(5, 22), at(5, 23))
  assert.equal(
    free(at(5, 19), at(5, 20), [late, gym, dinner]),
    '2027-01-05T23:00',
  )
  assert.equal(
    free(at(5, 19), at(5, 19, 30), [late, gym, dinner]),
    '2027-01-05T21:30',
  )
  // Nothing left of the day.
  assert.equal(free(at(5, 19), at(5, 22)), null)
  // One that already went on past midnight may still do so.
  assert.equal(free(at(5, 21), at(6, 1)), '2027-01-05T21:30')
  const party = block('Party', at(5, 20), at(6, 0, 30))
  assert.equal(free(at(5, 21), at(6, 1), [party]), null)
  // Already free, over, or without an end yet.
  assert.equal(free(at(5, 9), at(5, 10)), '2027-01-05T09:00')
  assert.equal(free(at(4, 9), at(4, 10)), null)
  assert.equal(free(at(5, 20), at(5, 19)), null)
})

test('the block whose sheet is open does not run into itself', () => {
  const weekly = { ...gym, days: [1 as const] }
  assert.deepEqual(titles(besides([weekly, dinner], 'Gym')), ['Dinner'])
  // Changing one day of it, its other days still count.
  const only = besides([weekly, dinner], 'Gym', new Date(2027, 0, 5))
  const on = (day: number) =>
    titles(overlapsOf({ start: at(day, 19), end: at(day, 20) }, only, now))
  assert.deepEqual(on(5), [])
  assert.deepEqual(on(12), ['Gym'])
  assert.deepEqual(titles(besides([gym, dinner], undefined)), ['Gym', 'Dinner'])
})

test('it is said in a sentence', () => {
  const say = (list: TimeBlock[], repeating = false) =>
    overlapLabel(
      list.map((b) => ({
        id: b.id,
        title: b.title,
        start: new Date(b.start),
        end: new Date(b.end),
      })),
      repeating,
    )
  const film = block('Film', at(5, 22), at(5, 23))
  const time = `${formatTime(new Date(gym.start))} – ${formatTime(new Date(gym.end))}`
  const first = `Overlaps with “Gym” on ${shortDay('2027-01-05')}, ${time}`
  assert.equal(say([]), '')
  assert.equal(say([gym]), `Overlaps with “Gym”, ${time}.`)
  assert.equal(say([gym, dinner]), 'Overlaps with “Gym” and “Dinner”.')
  assert.equal(
    say([gym, dinner, film]),
    'Overlaps with “Gym”, “Dinner” and 1 more.',
  )
  // The same one twice is still one.
  assert.equal(say([gym, gym]), `Overlaps with “Gym”, ${time}.`)
  assert.equal(say([gym], true), `${first}.`)
  assert.equal(
    say([gym, gym], true),
    `${first}, and once more within three months.`,
  )
  assert.equal(
    say([gym, dinner, gym], true),
    `${first}, and 2 more times within three months.`,
  )
})
