import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SMALLEST, placeFrom } from './windowPlace.ts'

const screens = [
  { x: 0, y: 0, width: 1920, height: 1040 },
  { x: -1280, y: 200, width: 1280, height: 984 },
]
const left = { x: -900, y: 300, width: 800, height: 600, maximized: false }

test('the window opens where it was left', () => {
  assert.deepEqual(placeFrom(left, screens), left)
  const full = { ...left, x: 10, y: 0, maximized: true }
  assert.deepEqual(placeFrom(full, screens), full)
})

test('a window left on a screen that is gone comes back in reach', () => {
  const size = { width: 800, height: 600, maximized: false }
  assert.deepEqual(placeFrom(left, screens.slice(0, 1)), size)
  // Its title bar above or below every screen can't be dragged back.
  assert.deepEqual(placeFrom({ ...left, x: 0, y: -400 }, screens), size)
  assert.deepEqual(placeFrom({ ...left, x: 0, y: 1500 }, screens), size)
})

test('a damaged or missing place gives the first size', () => {
  for (const saved of [null, 'x', [], {}, { width: '800', height: 600 }]) {
    assert.equal(placeFrom(saved, screens).width, 1200)
  }
  const tiny = placeFrom({ width: 1, height: -5 }, screens)
  assert.deepEqual([tiny.width, tiny.height], [SMALLEST.width, SMALLEST.height])
})
