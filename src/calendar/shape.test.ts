import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyEveryDay } from '../checklists/checklist.ts'
import {
  isBlock,
  isChecklist,
  isChecks,
  isDayKey,
  isReminder,
  savedData,
} from './shape.ts'

const tea = {
  id: 'tea',
  title: 'Tea',
  at: '2026-12-15T09:00:00.000Z',
  days: [0, 6],
  skipped: ['2026-12-21'],
  followUp: { everyMinutes: 10, times: 3 },
  updatedAt: 10,
}
const gym = {
  id: 'gym',
  title: 'Gym',
  start: '2026-12-15T17:00:00.000Z',
  end: '2026-12-15T18:00:00.000Z',
  alertMinutesBefore: 0,
  alertEarlier: 1440,
  alertOnEarlier: { daysBefore: 7, time: '09:00' },
}
const list = {
  id: 'run',
  title: 'Run',
  kind: 'period',
  from: '2026-12-01',
  to: '2026-12-31',
  remindAt: '21:00',
  items: [
    { id: 'a', title: 'Stretch', since: '2026-12-01', until: '2026-12-10' },
  ],
}
const ticks = {
  id: 'run@2026-12-02',
  checklist: 'run',
  day: '2026-12-02',
  done: ['a'],
}

test('entries the app writes pass', () => {
  assert.ok(isReminder(tea))
  assert.ok(isReminder({ id: 'x', title: 'X', at: '2026-12-15T09:00' }))
  assert.ok(isBlock(gym))
  assert.ok(isReminder({ ...tea, countdown: true }))
  assert.ok(isBlock({ ...gym, countdown: true }))
  assert.ok(!isReminder({ ...tea, countdown: 5 }))
  assert.ok(!isBlock({ ...gym, countdown: 'yes' }))
  assert.ok(isChecklist(list))
  assert.ok(isChecklist(emptyEveryDay()))
  assert.ok(isChecklist({ ...list, kind: 'goal' }))
  assert.ok(
    isChecklist({
      ...list,
      kind: 'block',
      block: 'gym',
      from: undefined,
      to: undefined,
    }),
  )
  assert.ok(isChecks(ticks))
  assert.ok(isChecks({ ...ticks, done: [], rest: true }))
})

test('a field of the wrong type is refused', () => {
  const broken: [unknown, (v: unknown) => boolean][] = [
    [{ ...tea, days: 'mon' }, isReminder],
    [{ ...tea, days: [7] }, isReminder],
    [{ ...tea, days: [1.5] }, isReminder],
    [{ ...tea, skipped: {} }, isReminder],
    [{ ...tea, skipped: ['2026-02-30'] }, isReminder],
    [{ ...tea, title: 5 }, isReminder],
    [{ ...tea, description: [] }, isReminder],
    [{ ...tea, updatedAt: '10' }, isReminder],
    [{ ...tea, at: '2026-13-45' }, isReminder],
    [{ ...gym, alertMinutesBefore: -5 }, isBlock],
    [{ ...gym, alertMinutesBefore: '10' }, isBlock],
    [{ ...gym, alertEarlier: -5 }, isBlock],
    [{ ...gym, alertEarlier: '1 day' }, isBlock],
    [{ ...gym, alertOnEarlier: { daysBefore: 7 } }, isBlock],
    [{ ...list, kind: 'weekly' }, isChecklist],
    [{ ...list, remindAt: '25:99' }, isChecklist],
    [{ ...list, remindAt: 2100 }, isChecklist],
    [{ ...list, from: 'mon' }, isChecklist],
    [{ ...list, from: undefined }, isChecklist],
    [{ ...list, to: undefined }, isChecklist],
    [{ ...list, kind: 'goal', to: undefined }, isChecklist],
    [
      { ...list, items: [{ id: 'a', title: true, since: '2026-12-01' }] },
      isChecklist,
    ],
    [
      { ...list, items: [{ id: 'a', title: 'A', since: '0001-01-01' }] },
      isChecklist,
    ],
    [{ ...ticks, done: 'a' }, isChecks],
    [{ ...ticks, done: [1] }, isChecks],
    [{ ...ticks, rest: 'yes' }, isChecks],
    [{ ...ticks, id: 'run@2026-12-03' }, isChecks],
    [null, isReminder],
    [[], isBlock],
  ]
  for (const [entry, check] of broken) {
    assert.equal(check(entry), false, JSON.stringify(entry))
  }
})

test('follow-ups stay within what the form allows', () => {
  const reminderWith = (followUp: unknown) => isReminder({ ...tea, followUp })
  assert.ok(reminderWith({ everyMinutes: 1440, times: 10 }))
  assert.ok(isReminder({ ...tea, snoozed: 'tea@1#0' }))
  assert.equal(isReminder({ ...tea, snoozed: 5 }), false)
  assert.equal(reminderWith({ everyMinutes: 1441, times: 1 }), false)
  assert.equal(reminderWith({ everyMinutes: 0.0001, times: 1 }), false)
  assert.equal(reminderWith({ everyMinutes: 5, times: 1e6 }), false)
  assert.equal(reminderWith({ everyMinutes: -5, times: 3 }), false)
})

test('a block has to end after it starts, a repeating one within a day', () => {
  assert.equal(isBlock({ ...gym, end: gym.start }), false)
  assert.equal(isBlock({ ...gym, end: '2026-12-15T16:00:00.000Z' }), false)
  const long = { ...gym, end: '2027-12-15T18:00:00.000Z' }
  assert.ok(isBlock(long))
  assert.equal(isBlock({ ...long, days: [1] }), false)
  assert.ok(isBlock({ ...gym, end: '2026-12-16T17:00:00.000Z', days: [1] }))
})

test('day keys are real dates', () => {
  for (const day of ['2026-12-21', '2024-02-29', '1970-01-01']) {
    assert.ok(isDayKey(day), day)
  }
  for (const day of [
    '2025-02-29',
    '2026-1-5',
    '2026-12-21T00',
    '1969-12-31',
    '',
  ]) {
    assert.equal(isDayKey(day), false, day)
  }
})

test('saved data keeps what is sound and leaves out what is damaged', () => {
  const saved = savedData({
    reminders: [tea, { ...tea, id: 'bad', skipped: 5 }, null],
    blocks: [gym, { ...gym, id: 'bad', end: gym.start }],
    checklists: [list, { ...list, id: 'bad', items: 'Stretch' }],
    checks: [ticks, { ...ticks, done: 'a' }],
    unsynced: ['tea', 7],
    deleted: [
      { id: 'old', kind: 'block', updatedAt: 3 },
      { id: 'odd', kind: 'note', updatedAt: 3 },
    ],
  })
  assert.deepEqual(saved, {
    reminders: [tea],
    blocks: [gym],
    checklists: [list],
    checks: [ticks],
    unsynced: ['tea'],
    deleted: [{ id: 'old', kind: 'block', updatedAt: 3 }],
  })
})

test('saved data that is not a calendar at all reads as empty', () => {
  for (const saved of [null, 5, 'text', [], { reminders: 'x' }]) {
    assert.deepEqual(savedData(saved), {
      reminders: [],
      blocks: [],
      checklists: [],
      checks: [],
      unsynced: [],
      deleted: [],
    })
  }
})

test('a reminder saved with follow-ups too far apart keeps going off', () => {
  const saved = savedData({
    reminders: [{ ...tea, followUp: { everyMinutes: 3000, times: 2 } }],
  })
  const { followUp, ...rest } = tea
  assert.ok(followUp)
  assert.deepEqual(saved.reminders, [rest])
})

test('habits and how far they got are checked like the rest', () => {
  const item = (track: unknown) =>
    isChecklist({
      id: 'habits',
      title: 'Habits',
      kind: 'forever',
      items: [{ id: 'w', title: 'Water', since: '2026-12-01', track }],
    })
  assert.ok(item(undefined))
  assert.ok(item({ as: 'glass', goal: 8, unit: 'glasses' }))
  // One a newer version may bring still shows, as a bar.
  assert.ok(item({ as: 'mountain', goal: 1 }))
  for (const wrong of [
    null,
    'glass',
    {},
    { as: 'bar' },
    { as: 'bar', goal: 0 },
    { as: 'bar', goal: 2.5 },
    { as: 'bar', goal: 1e6 },
    { as: 'bar', goal: 5, unit: 5 },
  ]) {
    assert.ok(!item(wrong), JSON.stringify(wrong))
  }
  const day = (amounts: unknown) =>
    isChecks({
      id: 'habits@2026-12-24',
      checklist: 'habits',
      day: '2026-12-24',
      done: [],
      amounts,
    })
  assert.ok(day(undefined) && day({}) && day({ w: 5, x: 0.5 }))
  for (const wrong of [null, ['a'], { w: '5' }, { w: -1 }, { w: Infinity }]) {
    assert.ok(!day(wrong), String(JSON.stringify(wrong)))
  }
})

test('the colour, weekdays and reminders of a habit are checked too', () => {
  const item = (fields: object) =>
    isChecklist({
      id: 'habits',
      title: 'Habits',
      kind: 'forever',
      items: [{ id: 'g', title: 'Gym', since: '2026-12-01', ...fields }],
    })
  assert.ok(item({ days: [0, 2, 4] }))
  // A colour a newer version may bring shows as the app's.
  assert.ok(item({ colour: 'teal' }) && item({ colour: 'silver' }))
  assert.ok(item({ days: [], earlier: [], reminders: [] }))
  assert.ok(item({ reminders: ['09:00', '23:59'] }))
  assert.ok(item({ pauses: [{ from: '2026-12-25' }] }))
  assert.ok(item({ earlier: [{ until: '2026-12-24' }] }))
  assert.ok(item({ earlier: [{ days: [1], until: '2026-12-24' }] }))
  for (const wrong of [
    { reminders: '09:00' },
    { reminders: ['9:00'] },
    { reminders: ['24:00'] },
    { reminders: Array(9).fill('09:00') },
    { colour: 5 },
    { pauses: { from: '2026-12-25' } },
    { pauses: [{ until: '2026-12-25' }] },
    { pauses: [{ from: '2026-12-25', until: 'soon' }] },
    { colour: '' },
    { days: null },
    { days: [7] },
    { days: ['Monday'] },
    { days: 3 },
    { earlier: {} },
    { earlier: [null] },
    { earlier: [{ days: [1] }] },
    { earlier: [{ days: [9], until: '2026-12-24' }] },
    { earlier: [{ until: '2026-02-30' }] },
  ]) {
    assert.ok(!item(wrong), JSON.stringify(wrong))
  }
})
