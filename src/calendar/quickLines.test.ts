import assert from 'node:assert/strict'
import { test } from 'node:test'
import { firstOf, parseLines } from './quickLines.ts'
import { toLocalInputValue } from './dates.ts'

// Wednesday, 10:00.
const NOW = new Date(2026, 11, 16, 10)
const read = (text: string, time = '09:00') =>
  parseLines(text, time, NOW).map(({ text, entry, problem }) =>
    entry
      ? [entry.kind, entry.title, toLocalInputValue(firstOf(entry))]
      : [text, problem],
  )

test('each line becomes an entry of its own', () => {
  assert.deepEqual(
    read('dentist tue 4pm\n\n  gym fri 7-8pm  \r\ncall mum at 7pm'),
    [
      ['reminder', 'Dentist', '2026-12-22T16:00'],
      ['block', 'Gym', '2026-12-18T19:00'],
      ['reminder', 'Call mum', '2026-12-16T19:00'],
    ],
  )
  assert.deepEqual(read(''), [])
  assert.deepEqual(read(' \n\n'), [])
})

test('a line without a time gets the one picked', () => {
  assert.deepEqual(read('buy flowers\nbuy flowers fri\nrent every 5th'), [
    // 9:00 is over for today.
    ['reminder', 'Buy flowers', '2026-12-17T09:00'],
    ['reminder', 'Buy flowers', '2026-12-18T09:00'],
    ['reminder', 'Rent', '2027-01-05T09:00'],
  ])
  assert.deepEqual(read('buy flowers\nnap for 20 min', '18:30'), [
    ['reminder', 'Buy flowers', '2026-12-16T18:30'],
    ['block', 'Nap', '2026-12-16T18:30'],
  ])
  assert.deepEqual(read('gym every tue until june'), [
    ['reminder', 'Gym', '2026-12-16T09:00'],
  ])
  const [taxes] = parseLines('taxes fri takes a lot', '09:00', NOW)
  assert.equal(taxes.entry?.effort, 'lot')
})

test('a line without a time can be counted down to as well', () => {
  const [{ entry }] = parseLines('exam jan 14 countdown', '09:00', NOW)
  assert.deepEqual([entry?.title, entry?.countdown], ['Exam', true])
})

test('the marks of a pasted list are left out', () => {
  assert.deepEqual(
    read('- milk\n* eggs\n• bread\n- [ ] tea\n[x] jam\n-5 degrees').map(
      (x) => x[1],
    ),
    ['Milk', 'Eggs', 'Bread', 'Tea', 'Jam', '-5 degrees'],
  )
  // A date at the start isn't a mark.
  assert.deepEqual(read('24.12. party'), [
    ['reminder', 'Party', '2026-12-24T09:00'],
  ])
})

test('a line that can’t be an entry says why', () => {
  assert.deepEqual(read('tomorrow\n4pm\ngym every tue 7pm until dec 17'), [
    ['tomorrow', 'Say what it is as well.'],
    ['4pm', 'Say what it is as well.'],
    ['gym every tue 7pm until dec 17', 'Its last day is before it starts.'],
  ])
})
