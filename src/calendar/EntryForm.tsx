import { useState, type FormEvent } from 'react'
import { toLocalInputValue } from './dates'
import type { Reminder, TimeBlock } from './types'

type Kind = 'block' | 'reminder'

interface Props {
  onAddReminder: (r: Omit<Reminder, 'id'>) => void
  onAddBlock: (b: Omit<TimeBlock, 'id'>) => void
}

function nextFullHour(): Date {
  const d = new Date()
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 1)
  return d
}

export function EntryForm({ onAddReminder, onAddBlock }: Props) {
  const [kind, setKind] = useState<Kind>('block')
  const [title, setTitle] = useState('')
  const [start, setStart] = useState(() => toLocalInputValue(nextFullHour()))
  const [end, setEnd] = useState(() =>
    toLocalInputValue(new Date(nextFullHour().getTime() + 60 * 60 * 1000)),
  )
  const [error, setError] = useState('')

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const name = title.trim()
    if (!name) return setError('Give it a title.')
    const startDate = new Date(start)
    if (Number.isNaN(startDate.getTime())) return setError('Pick a start time.')

    if (kind === 'reminder') {
      onAddReminder({ title: name, at: startDate.toISOString() })
    } else {
      const endDate = new Date(end)
      if (!(endDate > startDate)) return setError('End must be after start.')
      onAddBlock({
        title: name,
        start: startDate.toISOString(),
        end: endDate.toISOString(),
      })
    }
    setTitle('')
    setError('')
  }

  return (
    <form className="entry-form" onSubmit={handleSubmit}>
      <fieldset className="kind">
        <legend className="visually-hidden">Type</legend>
        <label>
          <input
            type="radio"
            name="kind"
            checked={kind === 'block'}
            onChange={() => setKind('block')}
          />
          Time block
        </label>
        <label>
          <input
            type="radio"
            name="kind"
            checked={kind === 'reminder'}
            onChange={() => setKind('reminder')}
          />
          Reminder
        </label>
      </fieldset>

      <label>
        Title
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={kind === 'block' ? 'Deep work' : 'Call the dentist'}
        />
      </label>

      <label>
        {kind === 'block' ? 'Start' : 'At'}
        <input
          type="datetime-local"
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </label>

      {kind === 'block' && (
        <label>
          End
          <input
            type="datetime-local"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
      )}

      <button type="submit">Add</button>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
