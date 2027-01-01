import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatTime, shortDay, toLocalInputValue } from '../calendar/dates.ts'
import type { DayChecks } from '../calendar/types.ts'
import { withoutRepeats } from './missed.ts'
import {
  emptyHabits,
  emptyLine,
  emptyStreaks,
} from '../checklists/checklist.ts'
import { setLine } from '../daily/dayLine.ts'
import { planNativeSchedule } from './nativePlan.ts'
import { alertsBetween, inTime, notPutOff, stillDue } from './schedule.ts'

test('a repeating block alerts before each of its days', () => {
  // Mondays and Wednesdays 7:00 to 8:00 local time, from Monday 14 December.
  const gym = {
    id: 'gym',
    title: 'Gym',
    start: new Date(2026, 11, 14, 7).toISOString(),
    end: new Date(2026, 11, 14, 8).toISOString(),
    days: [0, 2] as (0 | 2)[],
    alertMinutesBefore: 10,
  }
  const from = new Date(2026, 11, 13).getTime()
  const to = new Date(2026, 11, 21, 6, 50).getTime()
  const alerts = alertsBetween([], [gym], from, to)
  assert.deepEqual(
    alerts.map((a) => [new Date(a.at).getDate(), new Date(a.at).getHours()]),
    [
      [14, 6],
      [16, 6],
      [21, 6],
    ],
  )
  assert.equal(new Date(alerts[0].at).getMinutes(), 50)
  assert.equal(new Set(alerts.map((a) => a.key)).size, 3)
})

test('a checklist reminds on its days only while something is left', () => {
  const list = {
    id: 'every-day',
    title: 'Every day',
    kind: 'forever' as const,
    remindAt: '21:00',
    items: [
      { id: 'read', title: 'Read', since: '2026-12-10' },
      { id: 'walk', title: 'Walk', since: '2026-12-10' },
    ],
  }
  const checks = [
    // Everything done on the 16th, half on the 17th.
    {
      id: 'every-day@2026-12-16',
      checklist: 'every-day',
      day: '2026-12-16',
      done: ['read', 'walk'],
    },
    {
      id: 'every-day@2026-12-17',
      checklist: 'every-day',
      day: '2026-12-17',
      done: ['walk'],
    },
  ]
  const alerts = alertsBetween(
    [],
    [],
    new Date(2026, 11, 16).getTime(),
    new Date(2026, 11, 19).getTime(),
    { checklists: [list], checks },
  )
  assert.deepEqual(
    alerts.map((a) => [
      new Date(a.at).getDate(),
      new Date(a.at).getHours(),
      a.body,
    ]),
    [
      [17, 21, '1 of 2 still to tick today'],
      [18, 21, '2 things to tick today'],
    ],
  )
  // A day off has no reminder.
  const off = alertsBetween(
    [],
    [],
    new Date(2026, 11, 16).getTime(),
    new Date(2026, 11, 19).getTime(),
    {
      checklists: [list],
      checks: [
        ...checks,
        {
          id: 'every-day@2026-12-18',
          checklist: 'every-day',
          day: '2026-12-18',
          done: [],
          rest: true,
        },
      ],
    },
  )
  assert.deepEqual(
    off.map((a) => new Date(a.at).getDate()),
    [17],
  )
})

test('a goal reminds the day before its deadline and on the day itself', () => {
  const goal = {
    id: 'g',
    title: 'Driving test',
    kind: 'goal' as const,
    from: '2026-12-10',
    to: '2026-12-20',
    remindAt: '09:00',
    items: [
      { id: 'a', title: 'Book it', since: '2026-12-10', doneOn: '2026-12-12' },
      { id: 'b', title: 'Lessons', since: '2026-12-10' },
    ],
  }
  const alerts = alertsBetween(
    [],
    [],
    new Date(2026, 11, 15).getTime(),
    new Date(2026, 11, 25).getTime(),
    { checklists: [goal], checks: [] },
  )
  assert.deepEqual(
    alerts.map((a) => [new Date(a.at).getDate(), a.body]),
    [
      [19, '1 step left, due tomorrow'],
      [20, '1 step left, due today'],
    ],
  )
})

test('follow-ups of a one-off that went off before the range still come', () => {
  // 23:50, then every 30 minutes twice: 0:20 and 0:50 the next day.
  const late = {
    id: 'late',
    title: 'Take the bins out',
    at: new Date(2026, 11, 20, 23, 50).toISOString(),
    followUp: { everyMinutes: 30, times: 2 },
  }
  const from = new Date(2026, 11, 21).getTime()
  const alerts = alertsBetween([late], [], from, from + 60 * 60_000)
  assert.deepEqual(
    alerts.map((a) => [new Date(a.at).getHours(), new Date(a.at).getMinutes()]),
    [
      [0, 20],
      [0, 50],
    ],
  )
  assert.deepEqual(
    alerts.map((a) => a.title),
    ['Take the bins out (again)', 'Take the bins out (again)'],
  )
})

test('a year of alerts is quick to work out with years of reminders', () => {
  const start = new Date(2026, 11, 21, 9).getTime()
  // Twenty years of one-off reminders with follow-ups, most of them past.
  const reminders = Array.from({ length: 3000 }, (_, i) => ({
    id: `r${i}`,
    title: `R${i}`,
    at: new Date(start - (i - 99.5) * 2.4 * 24 * 3_600_000).toISOString(),
    followUp: { everyMinutes: 10, times: 2 },
  }))
  const begun = performance.now()
  const alerts = alertsBetween(reminders, [], start, start + 365 * 864e5)
  // Looking for each one on every day of the year took seconds.
  assert.ok(performance.now() - begun < 150)
  assert.equal(alerts.length, 100 * 3)
})

test('habits remind only of those for that weekday', () => {
  const habits = {
    id: 'habits',
    title: 'Habits',
    kind: 'forever' as const,
    remindAt: '21:00',
    items: [
      { id: 'gym', title: 'Gym', since: '2026-12-01', days: [0, 2] },
      { id: 'run', title: 'Run', since: '2026-12-01', days: [2] },
    ],
  }
  // From Monday the 21st up to and including Sunday the 27th.
  const alerts = alertsBetween(
    [],
    [],
    new Date(2026, 11, 21).getTime(),
    new Date(2026, 11, 28).getTime(),
    { checklists: [habits], checks: [] },
  )
  assert.deepEqual(
    alerts.map((a) => [new Date(a.at).getDate(), a.body]),
    [
      [21, '1 thing to tick today'],
      [23, '2 things to tick today'],
    ],
  )
})

test('a habit reminds at its own times until it is done', () => {
  const habits = {
    id: 'habits',
    title: 'Habits',
    kind: 'forever' as const,
    items: [
      {
        id: 'water',
        title: 'Water',
        since: '2026-12-22',
        track: { as: 'glass' as const, goal: 8, unit: 'glasses' },
        reminders: ['10:00', '16:00', '16:00'],
      },
      {
        id: 'pills',
        title: 'Vitamins',
        since: '2026-12-01',
        // Tuesday and Wednesday, the 22nd and 23rd.
        days: [1, 2],
        reminders: ['09:00'],
      },
      { id: 'read', title: 'Reading', since: '2026-12-01' },
    ],
  }
  const day = (d: number, change: Partial<DayChecks>) => ({
    id: `habits@2026-12-${d}`,
    checklist: 'habits',
    day: `2026-12-${d}`,
    done: [],
    ...change,
  })
  const late22 = +new Date(2026, 11, 22, 12)
  const said = (checks: DayChecks[], from: Date, to: Date) =>
    alertsBetween([], [], from.getTime(), to.getTime(), {
      checklists: [habits],
      checks,
    }).map((a) => {
      const at = new Date(a.at)
      return `${at.getDate()} ${at.getHours()}:00 ${a.title}: ${a.body}`
    })
  const buttons = alertsBetween([], [], +new Date(2026, 11, 22), late22, {
    checklists: [habits],
    checks: [],
  }).map((a) => a.habit)
  assert.deepEqual(buttons, [
    { id: 'pills', day: '2026-12-22', button: 'Done' },
    { id: 'water', day: '2026-12-22', button: 'One more' },
  ])
  // Water wasn't there on the 21st, and Vitamins isn't for a Monday.
  assert.deepEqual(
    said([], new Date(2026, 11, 21), new Date(2026, 11, 23, 12)),
    [
      '22 9:00 Vitamins: Not done yet today',
      '22 10:00 Water: 0 of 8 glasses so far',
      '22 16:00 Water: 0 of 8 glasses so far',
      '23 9:00 Vitamins: Not done yet today',
      '23 10:00 Water: 0 of 8 glasses so far',
    ],
  )
  const checks = [
    day(22, { done: ['pills'], amounts: { water: 3 } }),
    day(23, { done: ['water'] }),
    day(24, { rest: true }),
  ]
  assert.deepEqual(
    said(checks, new Date(2026, 11, 22), new Date(2026, 11, 25)),
    [
      '22 10:00 Water: 3 of 8 glasses so far',
      '22 16:00 Water: 3 of 8 glasses so far',
      '23 9:00 Vitamins: Not done yet today',
    ],
  )
  // Exactly on time once, and not again from then on.
  const ten = new Date(2026, 11, 22, 10)
  assert.equal(said([], new Date(ten.getTime() - 1), ten).length, 1)
  assert.equal(said([], ten, new Date(2026, 11, 22, 11)).length, 0)
  // All times of one day are one reminder when they come at once.
  const late = alertsBetween(
    [],
    [],
    new Date(2026, 11, 22).getTime(),
    new Date(2026, 11, 23).getTime(),
    { checklists: [habits], checks: [] },
  )
  assert.equal(new Set(late.map((a) => a.key)).size, 3)
  assert.equal(withoutRepeats(late).length, 2)
})

test("a habit's reminder keeps up with the habit and goes once it is done", () => {
  const item = {
    id: 'water',
    title: 'Water',
    since: '2026-12-01',
    track: { as: 'glass' as const, goal: 8 },
    reminders: ['10:00'],
  }
  const habits = (title: string) => ({
    id: 'habits',
    title: 'Habits',
    kind: 'forever' as const,
    items: [{ ...item, title }],
  })
  const day = (change: Partial<DayChecks>, on = '2026-12-22') => ({
    id: `habits@${on}`,
    checklist: 'habits',
    day: on,
    done: [],
    ...change,
  })
  const [alert] = alertsBetween(
    [],
    [],
    new Date(2026, 11, 22, 9).getTime(),
    new Date(2026, 11, 22, 11).getTime(),
    { checklists: [habits('Water')], checks: [] },
  )
  const said = (checks: DayChecks[], title = 'Water') =>
    stillDue([alert], { checklists: [habits(title)], checks }).map(
      (a) => `${a.title}: ${a.body}`,
    )
  assert.deepEqual(said([]), ['Water: 0 of 8 so far'])
  assert.deepEqual(said([day({ amounts: { water: 3 } })], 'Tea'), [
    'Tea: 3 of 8 so far',
  ])
  assert.deepEqual(said([day({ done: ['water'] })]), [])
  // Counted in pages from then on, all of it is noted at once.
  const pages = habits('Water')
  pages.items[0].track.goal = 200
  const [now] = stillDue([alert], { checklists: [pages], checks: [] })
  assert.equal(alert.habit?.button, 'One more')
  assert.equal(now.habit?.button, 'Done')
  // The day after doesn't answer for the day it was for.
  assert.equal(said([day({ done: ['water'] }, '2026-12-23')]).length, 1)
  // The habit was deleted meanwhile, and other alerts are left alone.
  const other = { ...alert, habit: undefined }
  assert.deepEqual(stillDue([alert, other], { checklists: [], checks: [] }), [
    other,
  ])
})

test('a streak about to be lost is warned about once a day, until it is safe', () => {
  const habits = {
    ...emptyHabits(),
    items: [{ id: 'read', title: 'Reading', since: '2026-12-01' }],
  }
  const lists = (remindAt?: string, items = habits.items) => [
    { ...habits, items },
    { ...emptyStreaks(), remindAt },
  ]
  const ticked = (...days: number[]): DayChecks[] =>
    days.map((d) => ({
      id: `habits@2026-12-${d}`,
      checklist: 'habits',
      day: `2026-12-${d}`,
      done: ['read'],
    }))
  const range = [new Date(2026, 11, 20), new Date(2026, 11, 27)].map(Number)
  const warnings = (checks: DayChecks[], checklists = lists('20:00')) =>
    alertsBetween([], [], range[0], range[1], { checklists, checks })
  const days = (checks: DayChecks[]) =>
    warnings(checks).map((a) => new Date(a.at).getDate())
  // Off until a time is set.
  assert.deepEqual(warnings(ticked(20, 21), lists()), [])
  // One time is no streak, and after a missed day there is none to lose.
  assert.deepEqual(days(ticked(20)), [])
  assert.deepEqual(days(ticked(20, 21)), [22])
  assert.deepEqual(days(ticked(20, 21, 22, 24, 25)), [23, 26])

  const [alert] = warnings(ticked(20, 21))
  assert.equal(alert.at, new Date(2026, 11, 22, 20).getTime())
  assert.equal(alert.title, 'Don’t lose your streak')
  assert.equal(alert.body, 'Reading: 2 in a row, and still to do today')
  // Moved to later the same day, it comes again.
  assert.notEqual(warnings(ticked(20, 21), lists('21:30'))[0].key, alert.key)

  const evening = new Date(2026, 11, 22, 21).getTime()
  const still = (checks: DayChecks[], now = evening, checklists = lists()) =>
    stillDue([alert], { checklists, checks }, [], now)
  assert.deepEqual(still(ticked(20, 21)), [alert])
  assert.deepEqual(still(ticked(20, 21, 22)), [])
  assert.match(still(ticked(19, 20, 21))[0].body, /3 in a row/)
  assert.equal(still(ticked(19, 20, 21))[0].key, alert.key)
  // By the next day it is too late to do something about it.
  const midnight = new Date(2026, 11, 23).getTime()
  assert.ok(inTime(alert, midnight - 1))
  assert.ok(!inTime(alert, midnight))
  assert.deepEqual(still(ticked(20, 21), midnight), [])
  assert.deepEqual(still(ticked(20, 21), evening, lists('20:00', [])), [])

  // Android gets the one for tomorrow as soon as today is done.
  const planned = (checks: DayChecks[]) =>
    planNativeSchedule([], [], new Date(2026, 11, 22, 12).getTime(), {
      checklists: lists('20:00'),
      checks,
    }).alerts.map((a) => new Date(a.at).getDate())
  assert.deepEqual(planned(ticked(20, 21)), [22])
  assert.deepEqual(planned(ticked(20, 21, 22)), [23])
})

test('the line about a day is reminded of in the evening, until it is there', () => {
  const lists = (remindAt?: string) => [{ ...emptyLine(), remindAt }]
  const noon = (d: number) => new Date(2026, 11, d, 12).getTime()
  const reminders = (checks: DayChecks[] = [], at?: string) =>
    alertsBetween([], [], noon(20), noon(23), { checklists: lists(at), checks })
  // Off until a time is set.
  assert.deepEqual(reminders(), [])
  const all = reminders([], '21:00')
  assert.deepEqual(
    all.map((a) => a.at),
    [20, 21, 22].map((d) => new Date(2026, 11, d, 21).getTime()),
  )
  assert.equal(all[0].title, 'One line about today')
  // Only the days without one, and one that was emptied is none.
  let checks = setLine([], '2026-12-21', 'Snow at last.', 1)
  checks = setLine(checks, '2026-12-22', 'Tea', 1)
  checks = setLine(checks, '2026-12-22', '', 2)
  assert.deepEqual(
    reminders(checks, '21:00').map((a) => a.line),
    ['2026-12-20', '2026-12-22'],
  )
  // Moved to later the same day, it comes again.
  assert.notEqual(reminders([], '22:30')[0].key, all[0].key)

  const [alert] = all
  const evening = alert.at + 60_000
  const still = (checks: DayChecks[], now = evening) =>
    stillDue([alert], { checklists: lists('21:00'), checks }, [], now)
  assert.deepEqual(still([]), [alert])
  assert.deepEqual(still(checks), [alert])
  assert.deepEqual(still(setLine([], '2026-12-20', 'Tea', 1)), [])
  // After midnight, today is another day.
  const midnight = new Date(2026, 11, 21).getTime()
  assert.ok(inTime(alert, midnight - 1))
  assert.ok(!inTime(alert, midnight))
  assert.deepEqual(still([], midnight), [])

  // Android has one for every evening, and none for today once it is written.
  const planned = (checks: DayChecks[]) =>
    planNativeSchedule([], [], noon(20), {
      checklists: lists('21:00'),
      checks,
    }).alerts.map((a) => a.line)
  assert.equal(planned([]).length, 30)
  assert.equal(planned([])[0], '2026-12-20')
  assert.equal(planned(setLine([], '2026-12-20', 'Tea', 1))[0], '2026-12-21')
})

test('the line about a day is reminded of once on days of any length', () => {
  const checklists = [{ ...emptyLine(), remindAt: '02:30' }]
  const all = alertsBetween(
    [],
    [],
    new Date(2026, 0, 1).getTime(),
    new Date(2027, 0, 1).getTime(),
    { checklists, checks: [] },
  )
  assert.equal(all.length, 365)
  assert.equal(new Set(all.map((a) => a.line)).size, 365)
  assert.equal(new Set(all.map((a) => a.key)).size, 365)
  for (const a of all) assert.ok(inTime(a, a.at), a.key)
})

test('warnings are quick to work out with years of ticks', () => {
  const items = Array.from({ length: 20 }, (_, i) => ({
    id: `h${i}`,
    title: `Habit ${i}`,
    since: '2016-01-01',
  }))
  const checks: DayChecks[] = []
  for (
    let d = new Date(2016, 0, 1, 12);
    d < new Date(2026, 11, 22);
    d.setDate(d.getDate() + 1)
  ) {
    const day = d.toLocaleDateString('sv')
    const done = items.map((x) => x.id)
    checks.push({ id: `habits@${day}`, checklist: 'habits', day, done })
  }
  const checklists = [
    { ...emptyHabits(), items },
    { ...emptyStreaks(), remindAt: '20:00' },
  ]
  const started = performance.now()
  const [alert] = alertsBetween(
    [],
    [],
    new Date(2026, 11, 22).getTime(),
    new Date(2026, 11, 23).getTime(),
    { checklists, checks },
  )
  const took = performance.now() - started
  assert.match(alert.body, /^Habit 0 \(4008 in a row\).* and 16 more$/)
  assert.ok(took < 200, `took ${Math.round(took)} ms`)
})

test('a snoozed reminder waits with the times it is sent again', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 22, h, m).getTime()
  const tea = {
    id: 'tea',
    title: 'Tea',
    at: new Date(at(9)).toISOString(),
    every: 'day' as const,
    followUp: { everyMinutes: 5, times: 3 },
  }
  const [from, to] = [at(8), at(8) + 2 * 86_400_000]
  const all = alertsBetween([tea], [], from, to)
  assert.equal(all.length, 8)
  // Put off for half an hour when it came the second time.
  const { key, entry } = all[1]
  assert.match(key, /#1$/)
  const later = {
    ...entry,
    id: 'later',
    at: new Date(at(9, 36)).toISOString(),
    snoozed: key,
  }
  const left = alertsBetween([tea, later], [], from, to)
  assert.deepEqual(
    left.slice(0, 4).map((a) => [a.title, (a.at - at(9)) / 60_000]),
    [
      ['Tea', 36],
      ['Tea (again)', 41],
      ['Tea (again)', 46],
      ['Tea (again)', 51],
    ],
  )
  // The day after is as it was.
  assert.deepEqual(left.slice(4), all.slice(4))
  // In a banner from before, both of the first two go.
  assert.deepEqual(notPutOff(all, [tea, later]), all.slice(4))
  assert.deepEqual(notPutOff(all, [tea]), all)
})

test('only the reminder of a habit that was snoozed is put off', () => {
  const at = (h: number) => new Date(2026, 11, 22, h).getTime()
  const water = {
    id: 'water',
    title: 'Water',
    since: '2026-12-01',
    reminders: ['09:00', '10:12', '12:00'],
  }
  const lists = {
    checklists: [{ ...emptyHabits(), items: [water] }],
    checks: [],
  }
  const all = alertsBetween([], [], at(8), at(13), lists)
  assert.equal(all.length, 3)
  const later = {
    id: 'later',
    title: 'Water',
    at: new Date(at(15)).toISOString(),
    snoozed: all[1].key,
  }
  assert.deepEqual(alertsBetween([later], [], at(8), at(13), lists), [
    all[0],
    all[2],
  ])
})

test('a time block can alert twice, and says on which day it is', () => {
  const exam = {
    id: 'exam',
    title: 'Exam',
    start: new Date(2027, 0, 14, 9).toISOString(),
    end: new Date(2027, 0, 14, 11).toISOString(),
    alertMinutesBefore: 60,
    alertEarlier: 1440,
  }
  const from = new Date(2027, 0, 1).getTime()
  const to = new Date(2027, 1, 1).getTime()
  const nine = formatTime(new Date(exam.start))
  const alerts = alertsBetween([], [exam], from, to)
  assert.deepEqual(
    alerts.map((a) => [new Date(a.at).getDate(), new Date(a.at).getHours()]),
    [
      [13, 9],
      [14, 8],
    ],
  )
  assert.deepEqual(
    alerts.map((a) => a.body),
    [
      `Starts in 1 day · ${shortDay('2027-01-14')}, ${nine}`,
      `Starts in 1 hour · ${nine}`,
    ],
  )
  assert.equal(new Set(alerts.map((a) => a.key)).size, 2)
  // Both are about the same exam, and those of another week about that one.
  assert.equal(new Set(alerts.map((a) => a.of)).size, 1)
  const weekly = { ...exam, days: [3] as 3[] }
  const all = alertsBetween([], [weekly], from, to)
  assert.equal(all.length, 6)
  assert.equal(new Set(all.map((a) => a.of)).size, 3)
  // Looked for bit by bit, as the app does, each still comes once.
  const bits = []
  for (let t = from; t < to; t += 3_600_000) {
    bits.push(...alertsBetween([], [weekly], t, t + 3_600_000))
  }
  assert.deepEqual(
    bits.map((a) => a.key),
    all.map((a) => a.key),
  )
  // One alone isn't tied to anything.
  const once = { ...exam, alertEarlier: undefined }
  assert.equal(alertsBetween([], [once], from, to)[0].of, undefined)
  // Putting one off leaves the other.
  const snoozed = { id: 's', title: 'Exam', at: '', snoozed: alerts[0].key }
  assert.deepEqual(notPutOff(alerts, [snoozed]), [alerts[1]])
})

test('a whole day can be told of twice, each at its own time', () => {
  const birthday = {
    id: 'ana',
    title: 'Ana',
    start: new Date(2027, 0, 14).toISOString(),
    end: new Date(2027, 0, 15).toISOString(),
    allDay: true,
    every: 'year' as const,
    alertOn: { daysBefore: 0, time: '09:00' },
    alertOnEarlier: { daysBefore: 7, time: '18:30' },
  }
  const from = new Date(2027, 0, 1).getTime()
  const to = new Date(2028, 0, 31).getTime()
  const alerts = alertsBetween([], [birthday], from, to)
  const when = (ms: number) => toLocalInputValue(new Date(ms))
  assert.deepEqual(
    alerts.map((a) => [when(a.at), a.body]),
    [
      ['2027-01-07T18:30', `In 7 days, ${shortDay('2027-01-14')}`],
      ['2027-01-14T09:00', 'Today'],
      ['2028-01-07T18:30', `In 7 days, ${shortDay('2028-01-14')}`],
      ['2028-01-14T09:00', 'Today'],
    ],
  )
  assert.equal(alerts[0].of, alerts[1].of)
  assert.notEqual(alerts[1].of, alerts[2].of)
})
