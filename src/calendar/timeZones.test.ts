import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  blocksHere,
  deviceZone,
  momentHere,
  remindersHere,
  zoneAfter,
  type Clock,
} from './timeZones.ts'

const clock = (over: Partial<Clock> = {}): Clock => ({
  zone: deviceZone(),
  keep: true,
  home: deviceZone(),
  ...over,
})
/** 8:00 on June 15 in Tokyo, which has no summer time. */
const TOKYO_8 = '2026-06-14T23:00:00.000Z'
const here = (day: number, h: number, m = 0) =>
  new Date(2026, 5, day, h, m).toISOString()

test('a time set in another zone is the same on the clock here', () => {
  const pill = {
    id: 'pill',
    title: 'Pill',
    at: TOKYO_8,
    days: [0] as 0[],
    skipped: ['2026-06-22'],
    zone: 'Asia/Tokyo',
  }
  const [seen] = remindersHere([pill], clock())
  if (deviceZone() !== 'Asia/Tokyo') assert.equal(seen.at, here(15, 8))
  assert.equal(new Date(seen.at).getHours(), 8)
  assert.equal(seen.zone, deviceZone())
  assert.deepEqual([seen.days, seen.skipped], [pill.days, pill.skipped])
  // The entry itself is left as it was saved.
  assert.equal(pill.at, TOKYO_8)
})

test('with the setting off a time moves with the zone', () => {
  const list = [{ id: 'a', title: 'A', at: TOKYO_8, zone: 'Asia/Tokyo' }]
  assert.equal(remindersHere(list, clock({ keep: false })), list)
})

test('entries without a zone were made in the one noted as home', () => {
  const list = [{ id: 'a', title: 'A', at: TOKYO_8 }]
  assert.equal(remindersHere(list, clock()), list)
  const [seen] = remindersHere(list, clock({ home: 'Asia/Tokyo' }))
  assert.equal(new Date(seen.at).getHours(), 8)
})

test('a block keeps its length, also over a change of the clocks', () => {
  // 22:00 to 6:00 in Tokyo, on nights the clocks change in other places.
  for (const day of ['2026-03-07', '2026-03-28', '2026-10-24', '2026-10-31']) {
    const start = `${day}T13:00:00.000Z`
    const end = new Date(Date.parse(start) + 8 * 3_600_000).toISOString()
    const [seen] = blocksHere(
      [{ id: 'n', title: 'Night', start, end, zone: 'Asia/Tokyo' }],
      clock(),
    )
    assert.equal(new Date(seen.start).getHours(), 22, day)
    assert.equal(Date.parse(seen.end) - Date.parse(seen.start), 8 * 3_600_000)
  }
})

test('nothing changes at home, or for a zone this device does not know', () => {
  const list = [
    { id: 'a', title: 'A', at: TOKYO_8, zone: deviceZone() },
    { id: 'b', title: 'B', at: TOKYO_8, zone: 'Mars/Base' },
  ]
  // The same list, so nothing is drawn or scheduled again.
  assert.equal(remindersHere(list, clock()), list)
})

test('an entry takes this zone only when its time was set here', () => {
  const before = { time: TOKYO_8, zone: 'Asia/Tokyo' }
  assert.equal(zoneAfter(before, '2026-06-14T23:00:00Z'), 'Asia/Tokyo')
  assert.equal(zoneAfter(before, here(15, 9, 30)), deviceZone())
  assert.equal(zoneAfter({ time: TOKYO_8 }, TOKYO_8), undefined)
})

test('a wall time is read by the clock here', () => {
  assert.equal(
    momentHere(Date.UTC(2026, 5, 15, 8, 30)),
    new Date(2026, 5, 15, 8, 30).getTime(),
  )
})
