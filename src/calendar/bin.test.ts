import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  AVOID,
  HABITS,
  emptyEveryDay,
  emptyHabits,
  emptyStreaks,
  isDue,
  removeItem,
} from '../checklists/checklist.ts'
import { changedList } from '../checklists/mergeLists.ts'
import { applyIncoming, outgoingChanges } from '../sync/merge.ts'
import {
  KEPT_DAYS,
  inBin,
  itemOf,
  listBack,
  withBin,
  withItemBack,
} from './bin.ts'
import { addDays, dayKey, fromDayKey } from './dates.ts'
import { makeBackup, parseBackup, replaceFromBackup } from './backup.ts'
import { savedData } from './shape.ts'
import type {
  Binned,
  CalendarData,
  Checklist,
  Reminder,
  TimeBlock,
} from './types.ts'

const DAY = 24 * 60 * 60 * 1000
const now = Date.parse('2027-01-20T12:00:00Z')

const reminder = (id: string, more: Partial<Reminder> = {}): Reminder => ({
  id,
  title: id,
  at: '2027-01-22T08:00:00.000Z',
  updatedAt: 1,
  ...more,
})
const block = (id: string): TimeBlock => ({
  id,
  title: id,
  start: '2027-01-22T08:00:00.000Z',
  end: '2027-01-22T09:00:00.000Z',
  updatedAt: 1,
})
const list = (id: string, more: Partial<Checklist> = {}): Checklist => ({
  id,
  title: id,
  kind: 'forever',
  updatedAt: 1,
  items: [
    { id: `${id}-1`, title: 'One', since: '2027-01-01' },
    { id: `${id}-2`, title: 'Two', since: '2027-01-01' },
  ],
  ...more,
})
const calendar = (more: Partial<CalendarData> = {}): CalendarData => ({
  reminders: [reminder('call'), reminder('mail')],
  blocks: [block('gym')],
  checklists: [emptyEveryDay(), list('bags')],
  checks: [],
  unsynced: [],
  deleted: [],
  ...more,
})
const ids = (d: CalendarData) => (d.bin ?? []).map((x) => x.entry.id)

test('what goes is kept, the latest first, until it is back', () => {
  const start = calendar()
  const one = withBin(
    start,
    { ...start, reminders: [start.reminders[1]] },
    [],
    now,
  )
  const two = withBin(one, { ...one, blocks: [] }, [], now + 1)
  const three = withBin(
    two,
    { ...two, checklists: [two.checklists[0]] },
    [],
    now + 2,
  )
  assert.deepEqual(ids(three), ['bags', 'gym', 'call'])
  assert.deepEqual(
    three.bin!.map((x) => [x.kind, x.at - now]),
    [
      ['checklist', 2],
      ['block', 1],
      ['reminder', 0],
    ],
  )
  // Its items went with it, not on their own.
  assert.equal(three.bin![0].entry, start.checklists[1])
  const back = withBin(three, { ...three, blocks: start.blocks }, [], now + 3)
  assert.deepEqual(ids(back), ['bags', 'call'])
  // Deleted again, it is there once and with the newer time.
  const again = withBin(back, { ...back, blocks: [] }, [], now + 4)
  assert.deepEqual(ids(again), ['gym', 'bags', 'call'])
  // Also when it was here and in the bin, as after emptying it is undone.
  const both = { ...again, blocks: start.blocks }
  const once = withBin(both, { ...both, blocks: [] }, [], now + 5)
  assert.deepEqual(ids(once), ['gym', 'bags', 'call'])
  assert.equal(once.bin![0].at, now + 5)
})

test('a change that takes nothing away leaves the calendar as it is', () => {
  const d = calendar()
  const ticked = { ...d, checks: [] }
  assert.equal(withBin(d, ticked, [], now), ticked)
  const renamed = {
    ...d,
    reminders: [reminder('call', { title: 'x' }), d.reminders[1]],
  }
  assert.equal(withBin(d, renamed, [], now), renamed)
})

test('alerts put off and settings kept as lists are not things deleted', () => {
  const misses = {
    ...emptyStreaks(),
    items: [{ id: 'free', title: 'Free', since: '2027-01-01' }],
  }
  const d = calendar({
    reminders: [reminder('again', { snoozed: 'call@1' })],
    checklists: [misses, emptyHabits()],
  })
  const after = {
    ...d,
    reminders: [],
    checklists: [removeItem(misses, 'free', '2027-01-20'), emptyHabits()],
  }
  assert.equal(withBin(d, after, [], now), after)
  // Nor when an import takes the whole list away.
  assert.deepEqual(ids(withBin(d, { ...after, checklists: [] }, [], now)), [])
})

test('an entry that became the other kind is still there', () => {
  const d = calendar()
  const after = {
    ...d,
    reminders: [d.reminders[1]],
    blocks: [...d.blocks, block('call')],
  }
  assert.deepEqual(ids(withBin(d, after, [], now)), [])
})

const habits = (): Checklist => ({
  ...emptyHabits(),
  updatedAt: 1,
  items: [
    { id: 'read', title: 'Read', since: '2027-01-01' },
    { id: 'run', title: 'Run', since: '2027-01-20', days: [0, 2] },
    { id: 'old', title: 'Old', since: '2026-01-01', until: '2026-06-01' },
  ],
})

test('a habit taken off can be put back, its days away not counted', () => {
  const d = calendar({ checklists: [habits()] })
  const off = (id: string, from = d) => ({
    ...from,
    checklists: [removeItem(from.checklists[0], id, '2027-01-20')],
  })
  let after = withBin(d, off('read'), [], now)
  after = withBin(after, off('run', after), [], now)
  // "Old" was gone before.
  assert.deepEqual(ids(after), ['run', 'read'])
  assert.deepEqual(
    after.bin!.map((x) => x.kind === 'item' && x.list),
    [HABITS, HABITS],
  )

  type Item = Extract<Binned, { kind: 'item' }>
  const [run, read] = after.bin as Item[]
  const sameDay = withItemBack(after.checklists[0], read, '2027-01-20')
  assert.deepEqual(
    sameDay.items.find((x) => x.id === 'read'),
    d.checklists[0].items[0],
  )
  const later = withItemBack(after.checklists[0], read, '2027-01-30')
  const item = later.items.find((x) => x.id === 'read')!
  assert.equal(later.items.length, 2)
  assert.equal(item.until, undefined)
  assert.deepEqual(
    ['2027-01-19', '2027-01-20', '2027-01-29', '2027-01-30'].map((day) =>
      isDue(item, day),
    ),
    [true, false, false, true],
  )
  // One added and taken off the same day was gone completely.
  const whole = withItemBack(later, run, '2027-02-01')
  assert.deepEqual(
    whole.items.map((x) => x.id),
    ['read', 'old', 'run'],
  )
  const ranOn = whole.items[2]
  assert.ok(!isDue(ranOn, '2027-01-25'))
  assert.ok(isDue(ranOn, '2027-02-01'))
  // Taken off from an earlier day on, it is that day the time away begins.
  const early = removeItem(d.checklists[0], 'read', '2027-01-10')
  const since = withItemBack(early, read, '2027-01-30').items[0]
  assert.ok(isDue(since, '2027-01-09'))
  assert.ok(!isDue(since, '2027-01-10'))
  // Back on its list, it is out of the bin.
  const back = withBin(after, { ...after, checklists: [later] }, [], now + 1)
  assert.deepEqual(ids(back), ['run'])
})

test('a list comes back the way it was, its days away not counted', () => {
  const entry = list('bags', {
    items: [
      ...list('bags').items,
      { id: 'gone', title: 'Gone', since: '2027-01-01', until: '2027-01-05' },
    ],
  })
  const gone = { kind: 'checklist' as const, entry, at: now }
  assert.deepEqual(listBack(gone, dayKey(new Date(now))), entry)
  const later = listBack(gone, dayKey(addDays(new Date(now), 10)))
  const [one, , taken] = later.items
  assert.ok(isDue(one, dayKey(addDays(new Date(now), -1))))
  assert.ok(!isDue(one, dayKey(addDays(new Date(now), 5))))
  assert.ok(isDue(one, dayKey(addDays(new Date(now), 10))))
  assert.equal(taken, entry.items[2])
  // The steps of a goal are for no day in particular.
  const goal = {
    ...entry,
    kind: 'goal' as const,
    from: '2027-01-01',
    to: '2027-03-01',
  }
  assert.deepEqual(listBack({ ...gone, entry: goal }, '2027-02-20'), goal)
})

test('it is kept for its days and no longer, and only so many', () => {
  const d = calendar()
  const after = withBin(d, { ...d, blocks: [] }, [], now)
  const end = now + KEPT_DAYS * DAY
  assert.equal(inBin(after, end - 1).length, 1)
  assert.equal(inBin(after, end).length, 0)
  assert.equal(
    savedData(JSON.parse(JSON.stringify(after)), end - 1).bin?.length,
    1,
  )
  assert.ok(!('bin' in savedData(after, end)))
  // The next thing deleted clears it out for good.
  const next = withBin(after, { ...after, reminders: [] }, [], end)
  assert.deepEqual(ids(next).sort(), ['call', 'mail'])

  const many = calendar({
    reminders: Array.from({ length: 900 }, (_, i) => reminder(`r${i}`)),
  })
  assert.equal(
    withBin(many, { ...many, reminders: [] }, [], now).bin?.length,
    500,
  )
})

test('an item whose list is gone too can not be put back alone', () => {
  const d = calendar()
  const [, bags] = d.checklists
  const without = {
    ...d,
    checklists: [d.checklists[0], removeItem(bags, 'bags-1', '2027-01-20')],
  }
  const one = withBin(d, without, [], now)
  assert.equal(itemOf('bags', one.checklists), 'On “bags”')
  assert.equal(itemOf(HABITS, []), 'Habit')
  assert.equal(itemOf(AVOID, []), 'On “Days since”')
  const two = withBin(
    one,
    { ...one, checklists: [d.checklists[0]] },
    [],
    now + 1,
  )
  assert.deepEqual(
    inBin(two, now + 1).map((x) => x.entry.id),
    ['bags'],
  )
  // With the list back it can.
  const back = withBin(
    two,
    { ...two, checklists: without.checklists },
    [],
    now + 2,
  )
  assert.deepEqual(
    inBin(back, now + 2).map((x) => x.entry.id),
    ['bags-1'],
  )
})

test('the habits taken away with their whole list are kept one by one', () => {
  const d = calendar({ checklists: [habits()] })
  const after = withBin(d, { ...d, checklists: [] }, [], now)
  assert.deepEqual(ids(after).sort(), ['read', 'run'])
  assert.equal(inBin(after, now).length, 2)
})

test('what another device deleted is kept, with when it was', () => {
  const here = calendar()
  const change = {
    id: 'gym',
    kind: 'block' as const,
    data: null,
    // By a clock that is an hour ahead.
    updatedAt: now + 3_600_000,
    deleted: true,
  }
  const after = withBin(here, applyIncoming(here, [], [change]), [change], now)
  assert.deepEqual(ids(after), ['gym'])
  assert.equal(after.bin![0].stamp, now + 3_600_000)
  assert.equal(after.bin![0].at, now)
  // Deleted here, the stamp is that of the deletion waiting to be sent.
  const mine = withBin(
    here,
    {
      ...here,
      blocks: [],
      deleted: [{ id: 'gym', kind: 'block', updatedAt: 77 }],
    },
    [],
    now,
  )
  assert.equal(mine.bin![0].stamp, 77)
})

test('it stays on this device', () => {
  const d = calendar({ checklists: [habits(), list('bags')] })
  const after = withBin(
    d,
    {
      ...d,
      blocks: [],
      unsynced: ['gym'],
      deleted: [{ id: 'gym', kind: 'block', updatedAt: 5 }],
    },
    [],
    now,
  )
  assert.ok(after.bin)
  assert.ok(!JSON.stringify(outgoingChanges(after)).includes('"bin"'))
  assert.ok(!makeBackup(after).includes('"bin"'))
  // Nor does a backup brought in take it away, and what it replaces is added.
  const backup = parseBackup(
    makeBackup(calendar({ reminders: [reminder('call')] })),
  )
  assert.ok(typeof backup !== 'string')
  const replaced = replaceFromBackup(after, backup, ['reminders'], now).data
  assert.deepEqual(ids(withBin(after, replaced, [], now + 1)), ['mail', 'gym'])
})

test('a damaged bin does not stop the calendar from opening', () => {
  const good = { kind: 'item', list: HABITS, at: now, entry: habits().items[0] }
  const { bin } = savedData(
    {
      ...calendar(),
      bin: [
        good,
        null,
        { ...good, list: undefined },
        { ...good, at: String(now) },
        { ...good, stamp: 'x' },
        { ...good, kind: 'checks' },
        { ...good, kind: 'toString' },
        { kind: 'block', at: now, entry: reminder('call') },
        { kind: 'reminder', at: now, entry: reminder('call') },
      ],
    },
    now,
  )
  assert.deepEqual(
    bin?.map((x) => x.entry.id),
    ['read', 'call'],
  )
  assert.ok(!('bin' in savedData({ ...calendar(), bin: 'x' }, now)))
})

test('whatever is deleted and put back, nothing is lost or there twice', () => {
  let seed = 7
  const random = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed % n
  }
  for (let round = 0; round < 60; round++) {
    let d = calendar({
      reminders: Array.from({ length: 6 }, (_, i) => reminder(`r${i}`)),
      blocks: Array.from({ length: 6 }, (_, i) => block(`b${i}`)),
      checklists: [habits(), list('bags'), list('kit')],
    })
    const all = 6 + 6 + 2 + 2 + 2 + 2
    for (let step = 1; step < 40; step++) {
      const at = now + step * 1000
      const bin = inBin(d, at)
      let after = d
      if (bin.length > 0 && random(3) === 0) {
        const x = bin[random(bin.length)]
        const today = dayKey(new Date(at))
        if (x.kind === 'reminder')
          after = { ...d, reminders: [...d.reminders, x.entry] }
        else if (x.kind === 'block')
          after = { ...d, blocks: [...d.blocks, x.entry] }
        else if (x.kind === 'checklist') {
          after = { ...d, checklists: [...d.checklists, listBack(x, today)] }
        } else {
          after = {
            ...d,
            checklists: d.checklists.map((l) =>
              l.id === x.list
                ? changedList(l, withItemBack(l, x, today), at)
                : l,
            ),
          }
        }
      } else if (random(2) === 0) {
        const key = random(2) ? 'reminders' : 'blocks'
        after = { ...d, [key]: d[key].filter((_, i) => i !== random(6)) }
      } else {
        const which = random(d.checklists.length)
        const l = d.checklists[which]
        const items = l.items.filter((x) => !x.until)
        if (l.id !== HABITS && random(3) === 0) {
          after = { ...d, checklists: d.checklists.filter((x) => x !== l) }
        } else if (items.length > 0) {
          const next = removeItem(
            l,
            items[random(items.length)].id,
            '2027-01-20',
          )
          after = {
            ...d,
            checklists: d.checklists.map((x) => (x === l ? next : x)),
          }
        }
      }
      d = withBin(d, after, [], at)
      const active = (l: Checklist) =>
        l.items.filter((x) => !x.until).map((x) => x.id)
      const here = [
        ...d.reminders.map((x) => x.id),
        ...d.blocks.map((x) => x.id),
        ...d.checklists.filter((x) => x.id !== HABITS).map((x) => x.id),
        ...d.checklists.flatMap(active),
      ]
      const kept = (d.bin ?? []).flatMap((x) =>
        x.kind === 'checklist'
          ? [x.entry.id, ...active(x.entry)]
          : [x.entry.id],
      )
      assert.equal(
        new Set([...here, ...kept]).size,
        all,
        `round ${round}, ${step}`,
      )
      assert.equal(
        here.length + kept.length,
        all,
        `round ${round}, step ${step}`,
      )
      const saved = savedData(JSON.parse(JSON.stringify(d)), at)
      assert.deepEqual({ bin: [], ...saved }, { bin: [], ...d })
    }
  }
})

test('the days away begin on the day here', () => {
  // Late in the evening is still that day.
  const day = fromDayKey('2027-01-20')
  const at = new Date(day).setHours(23, 30)
  const gone = { kind: 'checklist' as const, entry: list('bags'), at }
  const [one] = listBack(gone, '2027-01-22').items
  assert.deepEqual(one.pauses, [{ from: '2027-01-20', until: '2027-01-22' }])
})
