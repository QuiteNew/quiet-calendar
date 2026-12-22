import assert from 'node:assert/strict'
import { test } from 'node:test'
import { waitAfterCrash } from './restarts.ts'

test('a page that keeps crashing is started again less and less', () => {
  const now = 1_000_000
  assert.equal(waitAfterCrash([now], now), 500)
  assert.equal(waitAfterCrash([now - 2000, now - 1000, now], now), 500)
  const often = [now - 3000, now - 2000, now - 1000, now]
  assert.equal(waitAfterCrash(often, now), 60_000)
  // Crashes from long ago don't count against it.
  assert.equal(waitAfterCrash([1, 2, 3, 4, now], now), 500)
})
