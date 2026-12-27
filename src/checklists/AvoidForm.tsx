import { useState, type FormEvent } from 'react'
import { DateField } from '../calendar/DateField'
import { Icon } from '../Icon'
import type { ChecklistItem } from '../calendar/types'

/** Adds something to avoid, or changes it. */
export function AvoidForm({
  editing,
  today,
  onSave,
  onDelete,
  onClose,
}: {
  editing?: ChecklistItem
  today: string
  onSave: (title: string, since: string) => void
  onDelete: () => void
  onClose: () => void
}) {
  const [title, setTitle] = useState(editing?.title ?? '')
  const [since, setSince] = useState(editing?.since ?? today)
  const [error, setError] = useState('')

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const name = title.trim()
    if (!name) return setError('Give it a name.')
    if (!since) return setError('Pick a day.')
    if (since > today) return setError('That day is still to come.')
    onSave(name, since)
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
