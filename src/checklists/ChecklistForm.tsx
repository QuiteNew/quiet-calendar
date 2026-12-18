import { useState, type FormEvent } from 'react'
import { Icon } from '../Icon'
import type { Checklist } from '../calendar/types'
import type { ChecklistFields } from '../calendar/useCalendarData'
import { EVERY_DAY } from './checklist'

interface Props {
  /** The checklist being edited, or none for a new one. */
  editing?: Checklist
  /** The day shown, where a new period starts. */
  day: string
  onSave: (fields: ChecklistFields) => void
  onDelete?: () => void
  onClose: () => void
}

/** The local date `days` after `day`, both as 2026-12-18. */
function addToDay(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const date = new Date(y, m - 1, d + days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Makes a checklist or changes one: its name, and whether it ends. */
export function ChecklistForm({
  editing,
  day,
  onSave,
  onDelete,
  onClose,
}: Props) {
  const [title, setTitle] = useState(editing?.title ?? '')
  const [kind, setKind] = useState(editing?.kind ?? 'forever')
  const [from, setFrom] = useState(editing?.from ?? day)
  const [to, setTo] = useState(editing?.to ?? addToDay(day, 29))
  // A goal starts the day it is made, or keeps the start it had.
  const goalFrom = editing?.kind === 'goal' ? editing.from! : day
  const [error, setError] = useState('')
  // Every day is always there, so it can be renamed but not ended or deleted.
  const fixed = editing?.id === EVERY_DAY

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const name = title.trim()
    if (!name) return setError('Give it a name.')
    if (kind === 'goal') {
      if (!to) return setError('Pick a deadline.')
      if (to < goalFrom)
        return setError("The deadline can't be before the goal starts.")
      onSave({ title: name, kind, from: goalFrom, to })
    } else if (kind === 'period') {
      if (!from || !to) return setError('Pick the first and last day.')
      if (to < from)
        return setError('The last day must not be before the first.')
      onSave({ title: name, kind, from, to })
    } else onSave({ title: name, kind, from: undefined, to: undefined })
    onClose()
  }

  return (
    <form className="entry-form" onSubmit={handleSubmit}>
      <header className="form-head">
        <h2 className="sheet-title">
          {editing ? 'Edit checklist' : 'New checklist'}
        </h2>
      </header>

      <label className="field">
        <span>Name</span>
        <input
          className="title-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          data-autofocus
          placeholder="Morning, December, Exam weeks"
        />
      </label>

      {!fixed && (
        <fieldset className="field">
          <legend>Runs</legend>
          <div className="segmented">
            <label>
              <input
                type="radio"
                name="checklist-kind"
                checked={kind === 'forever'}
                onChange={() => setKind('forever')}
              />
              Every day
            </label>
            <label>
              <input
                type="radio"
                name="checklist-kind"
                checked={kind === 'period'}
                onChange={() => setKind('period')}
              />
              Between dates
            </label>
            <label>
              <input
                type="radio"
                name="checklist-kind"
                checked={kind === 'goal'}
                onChange={() => setKind('goal')}
              />
              Goal
            </label>
          </div>
        </fieldset>
      )}

      {kind === 'goal' && (
        <label className="field">
          <span>Deadline</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <small className="field-hint">
            Each step is ticked once, any day up to the deadline.
          </small>
        </label>
      )}

      {kind === 'period' && (
        <div className="field-pair">
          <label className="field">
            <span>First day</span>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Last day</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <footer className="form-actions">
        {editing && onDelete && !fixed && (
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
