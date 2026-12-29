import { useMemo } from 'react'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { AVOID } from '../checklists/checklist'
import { Icon } from '../Icon'
import { rewardsEarned, type Earned } from './rewards'

/** The rewards that were earned and are still to be taken. */
export function RewardsEarned({
  checklists,
  checks,
  blocks,
  today,
  onTake,
}: {
  checklists: Checklist[]
  checks: DayChecks[]
  blocks: TimeBlock[]
  today: string
  onTake: (earned: Earned) => void
}) {
  const earned = useMemo(
    () => rewardsEarned(checklists, checks, blocks, today),
    [checklists, checks, blocks, today],
  )
  if (earned.length === 0) return null
  return (
    <section className="rewards" aria-labelledby="rewards-earned">
      <h2 id="rewards-earned">
        {earned.length === 1 ? 'Reward earned' : 'Rewards earned'}
      </h2>
      <ul>
        {earned.map((x) => (
          <li key={x.reward.id}>
            <Icon name="gift" />
            <span>
              {x.reward.text}
              <small>
                {x.title}, {x.reward.at}{' '}
                {x.list !== AVOID
                  ? 'in a row'
                  : x.reward.at === 1
                    ? 'day'
                    : 'days'}
              </small>
            </span>
            <button onClick={() => onTake(x)}>
              Take it<span className="visually-hidden">: {x.reward.text}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
