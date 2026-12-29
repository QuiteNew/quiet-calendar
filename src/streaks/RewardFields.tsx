import { shortDay } from '../calendar/dates'
import { Icon } from '../Icon'
import { newId } from '../newId'
import { MAX_REWARD_AT, type RewardDraft } from './rewards'

const MARKS = [7, 14, 30, 50, 100, 200, 365]

/** The number a new reward starts at: the next round one. */
const nextAt = (from: number) => MARKS.find((x) => x > from) ?? from + 100

/** The rewards for something: a number to get to, and what to get for it. */
export function RewardFields({
  rewards,
  run,
  counts = 'in a row',
  onChange,
}: {
  rewards: RewardDraft[]
  /** Where the streak or the days since are now. */
  run: number
  counts?: 'in a row' | 'days'
  onChange: (rewards: RewardDraft[]) => void
}) {
  const set = (id: string, change: Partial<RewardDraft>) =>
    onChange(rewards.map((x) => (x.id === id ? { ...x, ...change } : x)))
  return (
    <fieldset className="field">
      <legend>Rewards</legend>
      {rewards.length > 0 && (
        <ul className="reward-fields">
          {rewards.map((x) => (
            <li key={x.id}>
              {x.taken ? (
                <span className="reward-taken">
                  {x.text}
                  <small>
                    For {x.at} {counts}, taken {shortDay(x.taken)}
                  </small>
                </span>
              ) : (
                <>
                  <label className="sentence">
                    <input
                      type="number"
                      min="1"
                      max={MAX_REWARD_AT}
                      inputMode="numeric"
                      value={x.at}
                      onChange={(e) => set(x.id, { at: e.target.value })}
                    />
                    {counts}
                  </label>
                  <input
                    aria-label="What you get"
                    value={x.text}
                    maxLength={200}
                    onChange={(e) => set(x.id, { text: e.target.value })}
                    placeholder="New shoes"
                  />
                </>
              )}
              <button
                type="button"
                className="icon-button check-remove"
                aria-label={`Remove the reward ${x.text || `for ${x.at}`}`}
                title="Remove"
                onClick={() => onChange(rewards.filter((y) => y !== x))}
              >
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="add-time"
        onClick={() => {
          const top = Math.max(run, ...rewards.map((x) => Number(x.at) || 0))
          onChange([
            ...rewards,
            { id: newId(), at: String(nextAt(top)), text: '' },
          ])
        }}
      >
        <Icon name="plus" />
        {rewards.length > 0 ? 'Another reward' : 'Add a reward'}
      </button>
      <small className="field-hint">
        Something to treat yourself to once{' '}
        {counts === 'days' ? 'it has been that long' : 'the streak gets there'}.
        {run > 0 && ` It is at ${run} now.`}
      </small>
    </fieldset>
  )
}
