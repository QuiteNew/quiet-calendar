import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activeWorker } from './activeWorker.ts'

test('there is a worker only when it can be asked for and runs', async () => {
  const answering = (answer: () => Promise<{ active: unknown } | undefined>) =>
    activeWorker({ getRegistration: answer })
  const running = { active: {} }
  assert.equal(await answering(async () => running), running)
  assert.equal(await answering(async () => ({ active: null })), undefined)
  assert.equal(await answering(async () => undefined), undefined)
  // A page without https has nothing to ask.
  assert.equal(await activeWorker(undefined), undefined)
  // The desktop app's page has, and is refused.
  const refused = () => Promise.reject(new Error('Not supported.'))
  assert.equal(await answering(refused), undefined)
})
