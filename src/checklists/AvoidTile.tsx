import { Icon } from '../Icon'
import type { ChecklistItem, DayChecks } from '../calendar/types'
import { RewardLine } from '../streaks/RewardLine'
import { rewardsAvoiding } from '../streaks/rewards'
import { daysSince, didHappen, nextMark } from './avoid'

/** One thing to avoid: the days since it happened, and when it does. */
export function AvoidTile({
  item,
  checks,
  day,
  today,
  onEdit,
  onHappened,
}: {
  item: ChecklistItem
  checks: DayChecks[]
  /** The day shown, and today. */
  day: string
  today: string
  /** Opens its form. Without this the tile has no pencil. */
  onEdit?: (item: ChecklistItem) => void
  onHappened: (item: string) => void
}) {
  const ahead = day > today
  // Days to come aren't avoided yet.
  const { days, best } = daysSince(checks, item, ahead ? today : day)
  const happened = didHappen(checks, item.id, day)
  const rewards = day === today && rewardsAvoiding(item, checks, today)
  // A reward is the next thing to get to, when there is one.
  const mark = (rewards && rewards.ahead?.at) || nextMark(days)
  return (
    <li className="habit avoid">
      <span className="avoid-days">
        <span className="avoid-number">{days}</span>{' '}
        {days === 1 ? 'day' : 'days'}
      </span>
      <span className="habit-text">
        <span className="habit-title">{item.title}</span>
        <span className="habit-amount">
          {mark - days} to go to {mark}
          {best > days && `, best ${best}`}
        </span>
      </span>
      {onEdit && (
        <button
          className="icon-button check-remove"
          aria-label={`Edit “${item.title}”`}
          title="Edit"
          onClick={() => onEdit(item)}
        >
          <Icon name="edit" />
        </button>
      )}
      {rewards && <RewardLine rewards={rewards} />}
      <span className="avoid-foot">
        <span className="goal-progress" aria-hidden>
          <span style={{ width: `${(days / mark) * 100}%` }} />
        </span>
        <button disabled={ahead} onClick={() => onHappened(item.id)}>
          {happened
            ? 'Take back'
            : day === today
              ? 'Happened today'
              : 'Happened this day'}
          <span className="visually-hidden">: {item.title}</span>
        </button>
      </span>
    </li>
  )
}
