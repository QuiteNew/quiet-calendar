import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  Reward,
  TimeBlock,
} from '../calendar/types.ts'
import { daysSince } from '../checklists/avoid.ts'
import { AVOID, isListed, listsToTick } from '../checklists/checklist.ts'
import { freeMissOf, type FreeMiss } from './freeMiss.ts'
import { bestSince, keepsStreak, listOfBlock, withStandIns } from './streaks.ts'

/*
 * Rewards to write down for a streak, or for the days since something to avoid
 * happened, earned once it gets to their number.
 * Whether one is earned is worked out from the ticks each time, so a tick
 * taken back takes the reward back too. Only that it was taken is kept.
 */

/** The highest number a reward can be for: 27 years of days. */
export const MAX_REWARD_AT = 9999

/** A reward that can be taken. */
export interface Earned {
  reward: Reward
  /** What earned it, the list that is on, and its title. */
  id: string
  /** Missing for a time block. */
  list?: string
  title: string
}

/** How the rewards of one thing stand. */
export interface RewardsNow {
  earned: Reward[]
  /** The next one to come. */
  ahead?: Reward
}

/** How `rewards` stand, where `best` says how far it got since a day. */
function standing(
  rewards: Reward[],
  best: (since: string) => number,
): RewardsNow {
  const waiting = rewards.filter((x) => !x.taken).sort((a, b) => a.at - b.at)
  const earned = waiting.filter((x) => best(x.since) >= x.at)
  return { earned, ahead: waiting.find((x) => !earned.includes(x)) }
}

/**
 * How the rewards for the streak of `item` stand on `today`. A step of a goal
 * is done once and has no streak.
 */
export const rewardsNow = (
  list: Checklist,
  item: ChecklistItem,
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
  freeMiss: FreeMiss = [],
): RewardsNow =>
  standing(
    (list.kind !== 'goal' &&
      list.streak !== false &&
      item.streak !== false &&
      item.rewards) ||
      [],
    (since) => bestSince(list, item, checks, blocks, since, today, freeMiss),
  )

/** The same for something to avoid, by the days since it happened. */
export const rewardsAvoiding = (
  item: ChecklistItem,
  checks: DayChecks[],
  today: string,
): RewardsNow =>
  standing(
    item.rewards ?? [],
    (since) => daysSince(checks, item, today, since).best,
  )

/** Every reward earned by `today` and not taken yet. */
export function rewardsEarned(
  checklists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
): Earned[] {
  const freeMiss = freeMissOf(checklists)
  const items = listsToTick(checklists).flatMap((list) =>
    list.items
      .filter((item) => isListed(item, today))
      .flatMap((item) =>
        rewardsNow(list, item, checks, blocks, today, freeMiss).earned.map(
          (reward) => ({
            reward,
            id: item.id,
            list: list.id,
            title: item.title,
          }),
        ),
      ),
  )
  const avoided = (checklists.find((x) => x.id === AVOID)?.items ?? [])
    .filter((item) => isListed(item, today))
    .flatMap((item) =>
      rewardsAvoiding(item, checks, today).earned.map((reward) => ({
        reward,
        id: item.id,
        list: AVOID,
        title: item.title,
      })),
    )
  const kept = blocks.filter(keepsStreak).flatMap((block) => {
    const own = withStandIns(block, blocks)
    const list = listOfBlock(block, own)
    const { earned } = rewardsNow(
      list,
      list.items[0],
      checks,
      own,
      today,
      freeMiss,
    )
    return earned.map((reward) => ({
      reward,
      id: block.id,
      title: block.title,
    }))
  })
  return [...items, ...kept, ...avoided]
}

/** A reward while it is being written in a form. */
export interface RewardDraft {
  id: string
  at: string
  text: string
  taken?: string
}

export const draftsOf = (rewards: Reward[] = []): RewardDraft[] =>
  rewards.map(({ id, at, text, taken }) => ({
    id,
    at: String(at),
    text,
    taken,
  }))

/**
 * The rewards written in a form, or what is wrong with them. Ones without
 * text are left out. A new one, or one moved to another number, counts from
 * `today`, and has to be for more than the `run` it is at already.
 */
export function rewardsFrom(
  drafts: RewardDraft[],
  before: Reward[] = [],
  run: number,
  today: string,
): { rewards?: Reward[]; error?: string } {
  const rewards: Reward[] = []
  for (const draft of drafts) {
    const text = draft.text.trim()
    const old = before.find((x) => x.id === draft.id)
    if (!text) continue
    const at = Number(draft.at)
    if (old && old.at === at) {
      rewards.push({ ...old, text })
      continue
    }
    if (!Number.isInteger(at) || at < 1 || at > MAX_REWARD_AT) {
      return { error: `Set a number from 1 to ${MAX_REWARD_AT} for “${text}”.` }
    }
    if (at <= run) {
      return {
        error: `It is at ${run} already. Pick a higher number for “${text}”.`,
      }
    }
    rewards.push({ id: draft.id, at, text, since: today })
  }
  return { rewards: rewards.length > 0 ? rewards : undefined }
}
