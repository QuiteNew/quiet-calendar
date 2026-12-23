import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deviceZone, wallIn, zoneFormat } from '../calendar/timeZones.ts'
import { clockKey, lookFrom, readShown } from './zoneChange.ts'

const clock = { zone: deviceZone(), keep: true, home: deviceZone() }
const now = Date.UTC(2026, 11, 23, 10)

test('the look starts where the clock was left, if that is earlier', () => {
  // Kiritimati is ahead of every zone and Pago Pago behind.
  const west = lookFrom(now, 'Pacific/Kiritimati', clock)
  const east = lookFrom(now, 'Pacific/Pago_Pago', clock)
  if (deviceZone() !== 'Pacific/Kiritimati') assert.equal(west, now)
  const left = wallIn(zoneFormat('Pacific/Pago_Pago')!, now)
  assert.equal(new Date(east).getHours(), new Date(left).getUTCHours())
  assert.ok(east <= now)
})

test('nothing changes at home, with moving times or an unknown zone', () => {
  assert.equal(lookFrom(now, clock.zone, clock), now)
  assert.equal(lookFrom(now, null, clock), now)
  assert.equal(lookFrom(now, 'Mars/Base', clock), now)
  const moving = { ...clock, keep: false }
  assert.equal(lookFrom(now, 'Pacific/Pago_Pago', moving), now)
})

test('an alert is known by its time on the clock', () => {
  const at = new Date(2026, 11, 23, 10, 30).getTime()
  assert.equal(clockKey(`tea@${at}#2`), 'tea@2026-12-23T10:30#2')
  assert.equal(clockKey(`block:gym@${at}`), 'block:gym@2026-12-23T10:30')
  const list = 'checklist:every-day@2026-12-23'
  assert.equal(clockKey(list), list)
})

test('alerts shown are remembered for two days', () => {
  const saved = JSON.stringify({
    a: now - 1000,
    b: now - 3 * 864e5,
    c: 'x',
    d: now + 500,
    e: now + 9 * 864e5,
  })
  assert.deepEqual(readShown(saved, now), {
    a: now - 1000,
    d: now + 500,
  })
  for (const damaged of [null, '', 'null', '[1', '5']) {
    assert.deepEqual(readShown(damaged, now), {})
  }
})
