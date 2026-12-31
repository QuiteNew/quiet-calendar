import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  SNOOZE_LENGTHS,
  keepSnooze,
  laterTimes,
  savedSnooze,
} from './snooze.ts'

const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m)
/** Each later time as "This evening 22 18". */
const said = (now: Date) =>
  laterTimes(now).map(
    (x) =>
      `${x.label.split(' at ')[0]} ${x.at.getDate()} ${x.at.getHours()}:${x.at.getMinutes()}`,
  )

test('this evening is offered until an hour before it', () => {
  const both = ['This evening 22 18:0', 'Tomorrow 23 9:0']
  assert.deepEqual(said(at(22, 5)), both)
  assert.deepEqual(said(at(22, 16, 59)), both)
  assert.deepEqual(said(at(22, 17)), ['Tomorrow 23 9:0'])
  assert.deepEqual(said(at(22, 23, 59)), ['Tomorrow 23 9:0'])
})

test('after midnight the morning is that of the same day', () => {
  assert.deepEqual(said(at(23, 0)), ['This morning 23 9:0'])
  assert.deepEqual(said(at(23, 4, 59)), ['This morning 23 9:0'])
})

test('later times are to come and on the hour all year', () => {
  for (let h = 0; h < 366 * 24; h++) {
    const now = new Date(2026, 0, 1, h, 30)
    for (const { at } of laterTimes(now)) {
      assert.ok(at > now, String(now))
      assert.ok(at.getTime() - now.getTime() < 29 * 3_600_000, String(now))
      assert.ok([9, 18].includes(at.getHours()), String(now))
    }
  }
})

test('the length picked last is kept, and a broken one is ten minutes', () => {
  const kept = new Map<string, string>()
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  }
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
  })
  assert.equal(savedSnooze(), 10)
  for (const minutes of SNOOZE_LENGTHS) {
    keepSnooze(minutes)
    assert.equal(savedSnooze(), minutes)
  }
  for (const broken of ['', 'soon', '-5', '7', '1e9']) {
    kept.set([...kept.keys()][0], broken)
    assert.equal(savedSnooze(), 10, broken)
  }
})
