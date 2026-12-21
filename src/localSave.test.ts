import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { readLocally, saveLocally } from './localSave.ts'

const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
afterEach(() => {
  if (real) Object.defineProperty(globalThis, 'localStorage', real)
  else delete (globalThis as { localStorage?: unknown }).localStorage
})

/** A localStorage that holds `room` characters, or throws on every call. */
function fakeStorage(room: number, blocked = false) {
  const values = new Map<string, string>()
  const used = () => [...values.values()].reduce((n, v) => n + v.length, 0)
  const storage = {
    getItem(key: string) {
      if (blocked) throw new DOMException('Blocked', 'SecurityError')
      return values.get(key) ?? null
    },
    setItem(key: string, value: string) {
      if (blocked) throw new DOMException('Blocked', 'SecurityError')
      const after = used() - (values.get(key)?.length ?? 0) + value.length
      if (after > room) throw new DOMException('Full', 'QuotaExceededError')
      values.set(key, value)
    },
  }
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
  })
}

test('saving into a full storage says so instead of throwing', () => {
  fakeStorage(10)
  assert.equal(saveLocally('a', '12345'), true)
  assert.equal(saveLocally('b', '123456'), false)
  assert.equal(readLocally('a'), '12345')
  assert.equal(readLocally('b'), null)
  // Replacing a value with one as long still fits.
  assert.equal(saveLocally('a', '54321'), true)
})

test('a storage the browser blocks reads as empty and saves nothing', () => {
  fakeStorage(1000, true)
  assert.equal(saveLocally('a', 'x'), false)
  assert.equal(readLocally('a'), null)
})
