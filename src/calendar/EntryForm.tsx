import { useState, type FormEvent } from 'react'
import { Icon } from '../Icon'
import { WEEKDAY_LABELS, toLocalInputValue } from './dates'
import type { Reminder, TimeBlock, Weekday } from './types'

type Kind = 'reminder' | 'block'

/** An existing entry loaded into the form for editing. */
export type Editing =
  { kind: 'reminder'; entry: Reminder } | { kind: 'block'; entry: TimeBlock }

interface Props {
  /** When set, the form edits this entry instead of adding a new one. */
  editing?: Editing | null
  onAddReminder: (r: Omit<Reminder, 'id'>) => void
  onAddBlock: (b: Omit<TimeBlock, 'id'>) => void
  onUpdateReminder: (id: string, r: Omit<Reminder, 'id'>) => void
  onUpdateBlock: (id: string, b: Omit<TimeBlock, 'id'>) => void
  onDoneEditing: () => void
  /** Deletes the entry being edited. */
  onDelete?: () => void
  /** When set, a Close button folds the form away (used on phones). */
  onClose?: () => void
}

function nextFullHour(): Date {
  const d = new Date()
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 1)
  return d
}

/** Parses a whole number input; empty or invalid gives 0. */
const toInt = (value: string) => Math.max(0, Math.floor(Number(value) || 0))

/**
 * Adds reminders and time blocks, or edits one when `editing` is set. Give it
 * a `key` that changes with the edited entry so its fields start fresh.
 */
export function EntryForm({
  editing,
  onAddReminder,
  onAddBlock,
  onUpdateReminder,
  onUpdateBlock,
  onDoneEditing,
  onDelete,
  onClose,
}: Props) {
  const reminder = editing?.kind === 'reminder' ? editing.entry : undefined
  const block = editing?.kind === 'block' ? editing.entry : undefined

  const [kind, setKind] = useState<Kind>(editing?.kind ?? 'reminder')
  const [title, setTitle] = useState(editing?.entry.title ?? '')
  const [description, setDescription] = useState(reminder?.description ?? '')
  const [start, setStart] = useState(() =>
    toLocalInputValue(
      new Date(reminder?.at ?? block?.start ?? nextFullHour().getTime()),
    ),
  )
  const [end, setEnd] = useState(() =>
    toLocalInputValue(
      new Date(block?.end ?? nextFullHour().getTime() + 60 * 60 * 1000),
    ),
  )
  const [days, setDays] = useState<Weekday[]>(reminder?.days ?? [])
  const [againEvery, setAgainEvery] = useState(
    reminder?.followUp ? String(reminder.followUp.everyMinutes) : '',
  )
  const [againTimes, setAgainTimes] = useState(
    String(reminder?.followUp?.times ?? 1),
  )
  const [blockAlert, setBlockAlert] = useState(
    block?.alertMinutesBefore != null ? String(block.alertMinutesBefore) : '',
  )
  const [error, setError] = useState('')

  function toggleDay(day: Weekday) {
    setDays((d) =>
      d.includes(day) ? d.filter((x) => x !== day) : [...d, day].sort(),
    )
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const name = title.trim()
    if (!name) return setError('Give it a title.')
    const startDate = new Date(start)
    if (Number.isNaN(startDate.getTime())) return setError('Pick a time.')

    if (kind === 'reminder') {
      const every = toInt(againEvery)
      const times = toInt(againTimes)
      if (every > 0 && (times < 1 || times > 10)) {
        return setError('Send again between 1 and 10 times.')
      }
      const fields = {
        title: name,
        description: description.trim() || undefined,
        at: startDate.toISOString(),
        days: days.length > 0 ? days : undefined,
        followUp: every > 0 ? { everyMinutes: every, times } : undefined,
      }
      if (reminder) onUpdateReminder(reminder.id, fields)
      else onAddReminder(fields)
    } else {
      const endDate = new Date(end)
      if (!(endDate > startDate)) return setError('End must be after start.')
      const fields = {
        title: name,
        start: startDate.toISOString(),
        end: endDate.toISOString(),
        alertMinutesBefore:
          blockAlert.trim() === '' ? undefined : toInt(blockAlert),
      }
      if (block) onUpdateBlock(block.id, fields)
      else onAddBlock(fields)
    }
    if (editing) return onDoneEditing()
    setTitle('')
    setDescription('')
    setDays([])
    setAgainEvery('')
    setAgainTimes('1')
    setBlockAlert('')
    setError('')
  }

  return (
    <form
      className={editing ? 'entry-form editing' : 'entry-form'}
      onSubmit={handleSubmit}
    >
      <h2 className="sheet-title">
        {editing
          ? `Edit “${editing.entry.title}”`
          : 'New reminder or time block'}
      </h2>
      <fieldset className="kind" disabled={!!editing}>
        <legend className="visually-hidden">Type</legend>
        <label>
          <input
            type="radio"
            name="kind"
            checked={kind === 'reminder'}
            onChange={() => setKind('reminder')}
          />
          Reminder
        </label>
        <label>
          <input
            type="radio"
            name="kind"
            checked={kind === 'block'}
            onChange={() => setKind('block')}
          />
          Time block
        </label>
      </fieldset>

      <div className="form-row">
        <label>
          Title
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            data-autofocus
            placeholder={kind === 'block' ? 'Deep work' : 'Take a break'}
          />
        </label>

        {kind === 'reminder' && (
          <label className="grow">
            Description
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional, shown in the notification"
            />
          </label>
        )}
      </div>

      <div className="form-row">
        <label>
          {kind === 'block' ? 'Start' : days.length > 0 ? 'Starting' : 'At'}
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

        {kind === 'block' && (
          <fieldset className="again">
            <legend>Notify me</legend>
            <input
              type="number"
              min="0"
              inputMode="numeric"
              aria-label="Minutes before the block starts"
              value={blockAlert}
              onChange={(e) => setBlockAlert(e.target.value)}
              placeholder="–"
            />
            min before (empty for none)
          </fieldset>
        )}

        {kind === 'reminder' && (
          <>
            <fieldset className="days">
              <legend>Repeat on</legend>
              {WEEKDAY_LABELS.map((label, i) => (
                <label key={label}>
                  <input
                    type="checkbox"
                    checked={days.includes(i as Weekday)}
                    onChange={() => toggleDay(i as Weekday)}
                  />
                  {label}
                </label>
              ))}
            </fieldset>

            <fieldset className="again">
              <legend>Send again</legend>
              every
              <input
                type="number"
                min="0"
                inputMode="numeric"
                aria-label="Minutes between follow-ups"
                value={againEvery}
                onChange={(e) => setAgainEvery(e.target.value)}
                placeholder="–"
              />
              min,
              <input
                type="number"
                min="1"
                max="10"
                inputMode="numeric"
                aria-label="Number of follow-ups"
                value={againTimes}
                onChange={(e) => setAgainTimes(e.target.value)}
                disabled={!toInt(againEvery)}
              />
              times
            </fieldset>
          </>
        )}

        <button type="submit">{editing ? 'Save changes' : 'Add'}</button>
        {editing && (
          <button type="button" onClick={onDoneEditing}>
            Cancel
          </button>
        )}
        {editing && onDelete && (
          <button type="button" className="danger" onClick={onDelete}>
            <Icon name="trash" />
            Delete
          </button>
        )}
        {!editing && onClose && (
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        )}
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
