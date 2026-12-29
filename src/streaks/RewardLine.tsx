import { Icon } from '../Icon'
import type { RewardsNow } from './rewards'

/** On a tile, the reward that was earned, or how far the next one is. */
export function RewardLine({
  rewards,
  run,
}: {
  rewards: RewardsNow
  run: number
}) {
  const { earned, ahead } = rewards
  if (earned.length === 0 && !ahead) return null
  return (
    <span className="reward-line">
      <Icon name="gift" />
      {earned.length > 0
        ? `Earned: ${earned.map((x) => x.text).join(', ')}`
        : `${ahead!.at - run} to go: ${ahead!.text}`}
    </span>
  )
}
