import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isBlock, isChecklist } from '../calendar/shape.ts'
import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  Reward,
  TimeBlock,
} from '../calendar/types.ts'
import {
  emptyAvoid,
  emptyHabits,
  toggleCheck,
} from '../checklists/checklist.ts'
import {
  draftsOf,
  rewardsAvoiding,
  rewardsEarned,
  rewardsFrom,
  rewardsNow,
  type RewardDraft,
} from './rewards.ts'
import { KEPT_BLOCKS, streaksAtRisk } from './streaks.ts'

const day = (d: number) => `2026-12-${String(d).padStart(2, '0')}`
const reward = (at: number, since: number, more: Partial<Reward> = {}) => ({
  id: `r${at}`,
  at,
  text: `Reward ${at}`,
  since: day(since),
  ...more,
})
const habit = (...rewards: Reward[]): ChecklistItem => ({
  id: 'h',
  title: 'Reading',
  since: day(1),
  rewards,
})
const listWith = (item: ChecklistItem) => ({ ...emptyHabits(), items: [item] })
const ticked = (days: number[], list = 'habits', id = 'h') =>
  days.reduce(
    (checks, d) => toggleCheck(checks, list, day(d), id, 1),
    [] as DayChecks[],
  )
const from = (a: number, b: number) =>
  Array.from({ length: b - a + 1 }, (_, i) => a + i)

/** Which rewards of `item` are earned on `today`, and how far the next is. */
function stand(item: ChecklistItem, days: number[], today: number) {
  const now = rewardsNow(listWith(item), item, ticked(days), [], day(today))
  return [now.earned.map((x) => x.at), now.ahead?.at]
}

test('a reward is earned on the day the streak gets to its number', () => {
  const item = habit(reward(10, 5), reward(5, 5))
  assert.deepEqual(stand(item, from(3, 6), 6), [[], 5])
  assert.deepEqual(stand(item, from(3, 7), 7), [[5], 10])
  assert.deepEqual(stand(item, from(3, 12), 12), [[5, 10], undefined])
  // The tick that earned it is taken back.
  assert.deepEqual(stand(item, from(3, 6), 7), [[], 5])
  // Taken, it is neither earned nor to come any more.
  const taken = habit(reward(10, 5), reward(5, 5, { taken: day(8) }))
  assert.deepEqual(stand(taken, from(3, 8), 8), [[], 10])
})

test('a reward earned stays earned after the streak has ended', () => {
  const item = habit(reward(5, 5), reward(8, 5))
  // The 10th and 11th were missed.
  assert.deepEqual(stand(item, [...from(3, 9), 12], 12), [[5], 8])
  assert.deepEqual(stand(item, from(3, 9), 20), [[5], 8])
})

test('a longer streak from before it was written down does not count', () => {
  const item = habit(reward(5, 12))
  // Only the 11th, the day before, was missed.
  assert.deepEqual(stand(item, [...from(1, 10), 12, 13], 13), [[], 5])
  assert.deepEqual(stand(item, [...from(1, 9), ...from(12, 16)], 16), [
    [5],
    undefined,
  ])
  // But the days before count towards a streak still going on.
  assert.deepEqual(stand(item, from(8, 11), 11), [[], 5])
  assert.deepEqual(stand(item, from(8, 12), 12), [[5], undefined])
})

test('without a streak there are no rewards', () => {
  const item = { ...habit(reward(5, 5)), streak: false }
  assert.deepEqual(stand(item, from(1, 12), 12), [[], undefined])
  assert.deepEqual(stand({ ...item, rewards: undefined }, [], 12), [
    [],
    undefined,
  ])
})

test('the items of a checklist earn rewards while it keeps streaks', () => {
  const item = habit(reward(5, 5), reward(9, 5))
  const list: Checklist = {
    id: 'l',
    title: 'Morning',
    kind: 'period',
    from: day(1),
    to: day(31),
    items: [item],
  }
  const checks = ticked(from(3, 8), 'l')
  const earned = (x: Checklist) =>
    rewardsEarned([x], checks, [], day(8)).map((y) => [y.list, y.reward.at])
  assert.deepEqual(earned(list), [['l', 5]])
  assert.equal(rewardsNow(list, item, checks, [], day(8)).ahead?.at, 9)
  assert.deepEqual(earned({ ...list, streak: false }), [])
  // As a goal, a step done on the 1st is not done again each day after it.
  const step = { ...item, doneOn: day(1) }
  assert.deepEqual(earned({ ...list, kind: 'goal', items: [step] }), [])
})

const gym: TimeBlock = {
  id: 'gym',
  title: 'Gym',
  start: new Date(2026, 11, 1, 19).toISOString(),
  end: new Date(2026, 11, 1, 20).toISOString(),
  days: [1, 3],
  streak: true,
  rewards: [reward(3, 1)],
}

test('what waits to be taken comes from habits and time blocks', () => {
  const lists = [listWith(habit(reward(5, 5)))]
  const checks = [
    ...ticked(from(3, 8)),
    ...ticked([1, 3, 8], KEPT_BLOCKS, 'gym'),
  ]
  const earned = (all = lists, blocks = [gym], today = 8) =>
    rewardsEarned(all, checks, blocks, day(today)).map(
      (x) => `${x.list ?? 'block'} ${x.id} ${x.title}: ${x.reward.text}`,
    )
  assert.deepEqual(earned(), [
    'habits h Reading: Reward 5',
    'block gym Gym: Reward 3',
  ])
  assert.deepEqual(earned(lists, [gym], 7), ['habits h Reading: Reward 5'])
  assert.deepEqual(earned(lists, [{ ...gym, streak: undefined }]), [
    'habits h Reading: Reward 5',
  ])
  // A habit that was deleted takes its rewards with it.
  const gone = [listWith({ ...habit(reward(5, 5)), until: day(8) })]
  assert.deepEqual(earned(gone, []), [])
})

test('the warning says when doing it today earns a reward', () => {
  const said = (item: ChecklistItem, days: number[], today: number) =>
    streaksAtRisk([listWith(item)], ticked(days), [], day(today)).map(
      (x) => x.reward,
    )
  assert.deepEqual(said(habit(reward(5, 1)), from(3, 6), 7), ['Reward 5'])
  assert.deepEqual(said(habit(reward(6, 1)), from(3, 6), 7), [undefined])
  const taken = habit(reward(5, 1, { taken: day(2) }))
  assert.deepEqual(said(taken, from(3, 6), 7), [undefined])
  // Earned before, it only waits to be taken.
  assert.deepEqual(
    said(habit(reward(5, 1)), [...from(1, 6), ...from(9, 12)], 13),
    [undefined],
  )
})

test('rewards are read from the form', () => {
  const before = [reward(5, 5), reward(3, 1, { taken: day(4) })]
  const read = (drafts: RewardDraft[], run = 0) =>
    rewardsFrom(drafts, before, run, day(9))
  // Left as they are, also when the streak is past them by now.
  assert.deepEqual(read(draftsOf(before), 20), { rewards: before })
  assert.deepEqual(read([]), { rewards: undefined })
  const [five] = draftsOf(before)
  // A new text keeps the day, a new number starts over.
  assert.deepEqual(read([{ ...five, text: ' Shoes ' }], 20).rewards, [
    { ...before[0], text: 'Shoes' },
  ])
  assert.deepEqual(read([{ ...five, at: '30' }], 20).rewards, [
    { ...before[0], at: 30, since: day(9) },
  ])
  const written = (at: string, run: number, text = 'Shoes') =>
    read([{ id: 'n', at, text }], run)
  assert.deepEqual(written('7', 6).rewards, [
    { id: 'n', at: 7, text: 'Shoes', since: day(9) },
  ])
  assert.match(written('7', 7).error!, /at 7 already.*“Shoes”/)
  for (const at of ['', '0', '-3', '2.5', '10000', 'x']) {
    assert.match(written(at, 0).error!, /from 1 to 9999/, at)
  }
  // Nothing written is no reward, whatever its number.
  assert.deepEqual(written('', 0, '  '), { rewards: undefined })
})

test('damaged rewards are refused', () => {
  const holds = (rewards: unknown) => [
    isBlock({ ...gym, rewards }),
    isChecklist(listWith({ ...habit(), rewards } as ChecklistItem)),
  ]
  assert.deepEqual(holds([reward(5, 1, { taken: day(4) })]), [true, true])
  assert.deepEqual(holds(undefined), [true, true])
  const good = reward(5, 1)
  for (const bad of [
    'x',
    [null],
    [{ ...good, id: 1 }],
    [{ ...good, text: undefined }],
    [{ ...good, at: 0 }],
    [{ ...good, at: 1.5 }],
    [{ ...good, at: '5' }],
    [{ ...good, since: 'today' }],
    [{ ...good, taken: true }],
  ]) {
    assert.deepEqual(holds(bad), [false, false], JSON.stringify(bad))
  }
})

test('days since something to avoid earn rewards too', () => {
  const smoking = (...rewards: Reward[]) => ({
    ...habit(...rewards),
    title: 'Smoking',
  })
  const stand = (item: ChecklistItem, happened: number[], today: number) => {
    const checks = ticked(happened, 'avoid')
    const now = rewardsAvoiding(item, checks, day(today))
    return [now.earned.map((x) => x.at), now.ahead?.at]
  }
  const item = smoking(reward(10, 2), reward(5, 2))
  assert.deepEqual(stand(item, [], 5), [[], 5])
  assert.deepEqual(stand(item, [], 6), [[5], 10])
  assert.deepEqual(stand(item, [], 11), [[5, 10], undefined])
  // It happened on the 5th, just before it would have been five days.
  assert.deepEqual(stand(item, [5], 6), [[], 5])
  assert.deepEqual(stand(item, [5], 10), [[5], 10])
  // On the 6th it had been five, as its best says too.
  assert.deepEqual(stand(item, [6], 6), [[5], 10])
  // Earned, it stays earned when it happens afterwards.
  assert.deepEqual(stand(item, [8], 9), [[5], 10])
  // A longer time from before it was written down doesn't count.
  assert.deepEqual(stand(smoking(reward(5, 9)), [8], 12), [[], 5])
  assert.deepEqual(stand(smoking(reward(5, 9)), [8], 13), [[5], undefined])
  assert.deepEqual(stand({ ...item, rewards: undefined }, [], 9), [
    [],
    undefined,
  ])

  const lists = [{ ...emptyAvoid(), items: [item] }]
  const earned = rewardsEarned(lists, [], [], day(6))
  assert.deepEqual(earned, [
    { reward: reward(5, 2), id: 'h', list: 'avoid', title: 'Smoking' },
  ])
  const gone = [{ ...emptyAvoid(), items: [{ ...item, until: day(6) }] }]
  assert.deepEqual(rewardsEarned(gone, [], [], day(6)), [])
})
