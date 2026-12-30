import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  USUAL_LENGTHS,
  focusAt,
  minutesFocused,
  paused,
  readFocus,
  resumed,
  started,
  timeLeft,
  type Focus,
} from './focus.ts'

const T = new Date(2026, 11, 30, 10).getTime()
const MIN = 60_000
const at = (focus: Focus, minutes: number) => {
  const now = focusAt(focus, T + minutes * MIN)
  return now && [now.part, now.left / MIN, now.of / MIN]
}

test('a stretch of focus is followed by a break, and then it is over', () => {
  const focus = started('a', USUAL_LENGTHS, 'Deep work', T)
  assert.equal(focus.title, 'Deep work')
  assert.equal(focus.day, '2026-12-30')
  assert.deepEqual(at(focus, 0), ['work', 25, 25])
  assert.deepEqual(at(focus, 24.5), ['work', 0.5, 25])
  assert.deepEqual(at(focus, 25), ['rest', 5, 5])
  assert.deepEqual(at(focus, 29), ['rest', 1, 5])
  assert.equal(at(focus, 30), null)
  assert.equal(at(focus, 60 * 24), null)
  // On a clock that was set back it waits rather than getting longer.
  assert.deepEqual(at(focus, -90), ['work', 25, 25])
  const noBreak = started('b', { work: 50, rest: 0 }, undefined, T)
  assert.deepEqual(at(noBreak, 49), ['work', 1, 50])
  assert.equal(at(noBreak, 50), null)
})

test('pauses don’t count, however many there are', () => {
  let focus = started('a', USUAL_LENGTHS, undefined, T)
  focus = paused(focus, T + 10 * MIN)
  assert.deepEqual(at(focus, 10), ['work', 15, 25])
  assert.deepEqual(at(focus, 500), ['work', 15, 25])
  // Pausing twice, as from two tabs, changes nothing.
  assert.deepEqual(paused(focus, T + 20 * MIN), focus)
  focus = resumed(focus, T + 100 * MIN)
  assert.deepEqual(at(focus, 100), ['work', 15, 25])
  assert.deepEqual(resumed(focus, T + 110 * MIN), focus)
  // Drawn with a time from just before it went on, nothing jumps.
  assert.deepEqual(at(focus, 99), ['work', 15, 25])
  assert.deepEqual(at(focus, 116), ['rest', 4, 5])
  focus = resumed(paused(focus, T + 117 * MIN), T + 200 * MIN)
  assert.deepEqual(at(focus, 202), ['rest', 1, 5])
  assert.equal(at(focus, 203), null)
})

test('any run of starts and pauses adds up to the time it ran', () => {
  let seed = 9
  const rand = (n: number) =>
    (seed = (seed * 1103515245 + 12345) % 2147483648) % n
  for (let round = 0; round < 500; round++) {
    let now = T + rand(1e6)
    let focus = started('a', { work: 1 + rand(240), rest: rand(61) }, '', now)
    let ran = 0
    for (let i = 0; i < 8; i++) {
      const on = rand(20 * MIN)
      now += on
      ran += on
      focus = paused(focus, now)
      now += rand(1e8)
      focus = resumed(focus, now)
    }
    const [work, rest] = [focus.work * MIN, focus.rest * MIN]
    const found = focusAt(focus, now)
    if (ran < work)
      assert.deepEqual(found, { part: 'work', left: work - ran, of: work })
    else if (ran < work + rest)
      assert.deepEqual(found, {
        part: 'rest',
        left: work + rest - ran,
        of: rest,
      })
    else assert.equal(found, null)
    // It is all still there after a reload.
    const saved = { lengths: { work: 25, rest: 5 }, focus }
    assert.deepEqual(readFocus(JSON.stringify(saved)), saved)
  }
})

test('whole minutes of focus count, without pauses and the break', () => {
  const minutes = (focus: Focus, at: number) =>
    minutesFocused(focus, T + at * MIN)
  const focus = started('a', USUAL_LENGTHS, undefined, T)
  assert.equal(minutes(focus, 0.9), 0)
  assert.equal(minutes(focus, 12.9), 12)
  assert.equal(minutes(focus, 25), 25)
  assert.equal(minutes(focus, 28), 25)
  assert.equal(minutes(focus, 900), 25)
  const late = paused(focus, T + 10.5 * MIN)
  assert.equal(minutes(late, 60), 10)
  assert.equal(minutes(resumed(late, T + 60 * MIN), 60.5), 11)
})

test('the time left is told in minutes and seconds', () => {
  assert.equal(timeLeft(25 * MIN), '25:00')
  assert.equal(timeLeft(25 * MIN - 1), '25:00')
  assert.equal(timeLeft(24 * MIN + 59_000), '24:59')
  assert.equal(timeLeft(61_000), '1:01')
  assert.equal(timeLeft(1), '0:01')
  assert.equal(timeLeft(240 * MIN), '240:00')
})

test('what is damaged is left out', () => {
  const none = { lengths: USUAL_LENGTHS, focus: null }
  for (const saved of [null, '', '{', 'null', '5', '[]', '{"focus":{}}']) {
    assert.deepEqual(readFocus(saved), none, String(saved))
  }
  const good = started('a', { work: 50, rest: 0 }, 'Essay', T)
  const read = (focus: object, lengths: object = USUAL_LENGTHS) =>
    readFocus(JSON.stringify({ focus, lengths }))
  assert.deepEqual(read(good, { work: 1, rest: 60 }), {
    focus: good,
    lengths: { work: 1, rest: 60 },
  })
  for (const wrong of [
    { id: 5 },
    { day: undefined },
    { day: 'today' },
    { noted: 1 },
    { title: 5 },
    { done: -1 },
    { done: 'x' },
    { done: null },
    { since: 'now' },
    { work: 0 },
    { work: 241 },
    { work: 2.5 },
    { rest: -1 },
    { rest: 61 },
  ]) {
    assert.deepEqual(read({ ...good, ...wrong }), none, JSON.stringify(wrong))
  }
  for (const lengths of [{ work: 0, rest: 5 }, { work: 25 }, { rest: 5 }]) {
    assert.deepEqual(read(good, lengths).lengths, USUAL_LENGTHS)
  }
})
