import { useState, type FormEvent } from 'react'
import { DateField } from '../calendar/DateField'
import { Icon } from '../Icon'
import type { ChecklistItem, DayChecks, Reward } from '../calendar/types'
import { RewardFields } from '../streaks/RewardFields'
import { draftsOf, rewardsFrom } from '../streaks/rewards'
import { daysBetween, daysSince } from './avoid'

/** Adds something to avoid, or changes it. */
export function AvoidForm({
  editing,
  checks,
  today,
  onSave,
  onDelete,
  onClose,
}: {
  editing?: ChecklistItem
  checks: DayChecks[]
  today: string
  onSave: (title: string, since: string, rewards?: Reward[]) => void
  onDelete: () => void
  onClose: () => void
}) {
  const [title, setTitle] = useState(editing?.title ?? '')
  const [since, setSince] = useState(editing?.since ?? today)
  const [drafts, setDrafts] = useState(() => draftsOf(editing?.rewards))
  const [error, setError] = useState('')
  // How long it has been, counted from the day picked.
  const days = !since
    ? 0
    : editing
      ? daysSince(checks, { ...editing, since }, today).days
      : Math.max(0, daysBetween(since, today))

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const name = title.trim()
    if (!name) return setError('Give it a name.')
    if (!since) return setError('Pick a day.')
    if (since > today) return setError('That day is still to come.')
    const { rewards, error } = rewardsFrom(
      drafts,
      editing?.rewards,
      days,
      today,
    )
    if (error) return setError(error)
    onSave(name, since, rewards)
    onClose()
  }

  return (
    <form className="entry-form" onSubmit={handleSubmit}>
      <h2 className="sheet-title">{editing ? 'Edit' : 'New thing to avoid'}</h2>
      <label className="field">
        <span>Name</span>
        <input
          className="title-input"
          value={title}
          onChange={(e) => {
            setError('')
            setTitle(e.target.value)
          }}
          data-autofocus
          placeholder="Smoking, late coffee, takeaway"
        />
      </label>
      <div className="field">
        <span>Count from</span>
        <DateField
          label="Count from"
          value={since}
          onChange={(x) => {
            setError('')
            setSince(x)
          }}
        />
        <small className="field-hint">
          The last time it happened, or the day you stopped.
        </small>
      </div>
      <RewardFields
        rewards={drafts}
        run={days}
        counts="days"
        onChange={(x) => {
          setError('')
          setDrafts(x)
        }}
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <footer className="form-actions">
        {editing && (
          <button type="button" className="danger" onClick={onDelete}>
            <Icon name="trash" />
            <span className="button-label">Delete</span>
          </button>
        )}
        <button type="button" className="push-right" onClick={onClose}>
          Cancel
        </button>
        <button type="submit">{editing ? 'Save' : 'Add'}</button>
      </footer>
    </form>
  )
}
