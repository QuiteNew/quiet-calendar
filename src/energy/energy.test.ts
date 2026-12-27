import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { DayChecks } from '../calendar/types.ts'
import { isChecks } from '../calendar/shape.ts'
import { setAmount, toggleCheck } from '../checklists/checklist.ts'
import { mergeChecks } from '../checklists/mergeChecks.ts'
import {
  energyOn,
  energyStats,
  firstEnergyDay,
  powerOf,
  setEnergy,
} from './energy.ts'

const DAY = '2026-12-27'

test('each day has its own energy', () => {
  let checks = setEnergy([], DAY, 60, 1)
  checks = setEnergy(checks, '2026-12-28', 15, 2)
  assert.equal(energyOn(checks, DAY), 60)
  assert.equal(energyOn(checks, '2026-12-28'), 15)
  assert.equal(energyOn(checks, '2026-12-29'), undefined)
  checks = setEnergy(checks, DAY, 35, 3)
  assert.equal(energyOn(checks, DAY), 35)
  assert.equal(checks.length, 2)
  assert.ok(checks.every(isChecks))
})

test('energy stays within the battery', () => {
  const kept = (level: number) => energyOn(setEnergy([], DAY, level, 1), DAY)
  assert.deepEqual([-10, 0, 3, 5, 100, 140].map(kept), [5, 5, 5, 5, 100, 100])
  // Written by something else.
  const odd = (level: number): DayChecks[] => [
    {
      id: `energy@${DAY}`,
      checklist: 'energy',
      day: DAY,
      done: [],
      amounts: { level },
    },
  ]
  assert.equal(energyOn(odd(900), DAY), 100)
  assert.equal(energyOn(odd(0.5), DAY), 5)
})

test('taking the energy away leaves the ticks of the day alone', () => {
  const water = {
    id: 'w',
    title: 'Water',
    since: DAY,
    track: { as: 'glass' as const, goal: 8 },
  }
  let checks = setAmount([], water, DAY, 3, 1)
  checks = toggleCheck(checks, 'every-day', DAY, 'bed', 2)
  const before = checks
  checks = setEnergy(setEnergy(checks, DAY, 80, 3), DAY, undefined, 4)
  assert.equal(energyOn(checks, DAY), undefined)
  assert.deepEqual(checks.slice(0, 2), before)
})

test('of two devices, the one that set the energy last has it', () => {
  const base = setEnergy([], DAY, 80, 10)
  const [phone] = setEnergy(base, DAY, 40, 20)
  const [laptop] = setEnergy(base, DAY, 65, 30)
  const [cleared] = setEnergy(base, DAY, undefined, 40)
  for (const [a, b, level] of [
    [phone, laptop, 65],
    [laptop, cleared, undefined],
    [cleared, phone, undefined],
  ] as const) {
    assert.equal(energyOn([mergeChecks(a, b)], DAY), level)
    assert.equal(energyOn([mergeChecks(b, a)], DAY), level)
  }
})

test('low, half and full', () => {
  assert.deepEqual([5, 30, 35, 65, 70, 100].map(powerOf), [
    'low',
    'low',
    'half',
    'half',
    'full',
    'full',
  ])
})

test('the energy over a period, and the one before it', () => {
  // The 27th is a Sunday; seven days start on Monday the 21st.
  let checks: DayChecks[] = []
  const set = (day: string, level: number) => {
    checks = setEnergy(checks, `2026-12-${day}`, level, checks.length + 1)
  }
  assert.equal(firstEnergyDay(checks), undefined)
  assert.equal(energyStats(checks, DAY, 7).average, undefined)
  set('27', 70)
  set('21', 25)
  set('20', 90)
  set('14', 80)
  set('13', 5)
  set('28', 5)
  const week = energyStats(checks, DAY, 7)
  assert.deepEqual(
    week.days.map((x) => x.level),
    [25, undefined, undefined, undefined, undefined, undefined, 70],
  )
  assert.equal(week.days[0].day, '2026-12-21')
  // 47.5, and 85 of the 14th and 20th.
  assert.deepEqual([week.set, week.average, week.before], [2, 48, 85])
  assert.equal(week.lowest, undefined)
  assert.equal(firstEnergyDay(checks), '2026-12-13')
  // Taken away again, a day no longer counts.
  checks = setEnergy(checks, '2026-12-13', undefined, 9)
  assert.equal(firstEnergyDay(checks), '2026-12-14')
})

test('a weekday is lowest once it was more than once', () => {
  const on = (levels: Record<string, number>) =>
    energyStats(
      Object.entries(levels).reduce(
        (checks, [day, level]) =>
          setEnergy(checks, `2026-12-${day}`, level, Number(day)),
        [] as DayChecks[],
      ),
      DAY,
      30,
    ).lowest
  // Mondays 7 and 14, Tuesdays 8 and 15, one bad Wednesday.
  const levels = { '07': 40, '14': 20, '08': 60, '15': 80, '09': 5 }
  assert.deepEqual(on(levels), { weekday: 0, average: 30 })
  assert.equal(on({ '07': 40, '14': 20, '09': 5 }), undefined)
  assert.equal(on({ '07': 50, '14': 50, '08': 40, '15': 60 }), undefined)
})
