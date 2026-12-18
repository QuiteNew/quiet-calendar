import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  doneOn,
  emptyEveryDay,
  itemsOn,
  removeItem,
  toggleCheck,
} from './checklist.ts'

const list = {
  ...emptyEveryDay(),
  items: [
    { id: 'read', title: 'Read', since: '2026-12-10' },
    { id: 'walk', title: 'Walk', since: '2026-12-18' },
    { id: 'old', title: 'Old', since: '2026-12-01', until: '2026-12-15' },
  ],
}

test('a day lists the items added by then and not yet taken off', () => {
  const titles = (day: string) => itemsOn(list, day).map((x) => x.id)
  assert.deepEqual(titles('2026-12-14'), ['read', 'old'])
  assert.deepEqual(titles('2026-12-15'), ['read'])
  assert.deepEqual(titles('2026-12-18'), ['read', 'walk'])
})

test('ticking twice unticks, and other days stay as they were', () => {
  let checks = toggleCheck([], 'every-day', '2026-12-18', 'read', 1)
  checks = toggleCheck(checks, 'every-day', '2026-12-17', 'read', 2)
  checks = toggleCheck(checks, 'every-day', '2026-12-18', 'walk', 3)
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-18'), ['read', 'walk'])
  checks = toggleCheck(checks, 'every-day', '2026-12-18', 'read', 4)
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-18'), ['walk'])
  assert.deepEqual(doneOn(checks, 'every-day', '2026-12-17'), ['read'])
  assert.equal(checks.length, 2)
})

test('removing keeps an item on earlier days, or drops a new one', () => {
  const after = removeItem(list, 'read', '2026-12-18')
  assert.equal(after.items.find((x) => x.id === 'read')?.until, '2026-12-18')
  const gone = removeItem(list, 'walk', '2026-12-18')
  assert.equal(
    gone.items.find((x) => x.id === 'walk'),
    undefined,
  )
})
