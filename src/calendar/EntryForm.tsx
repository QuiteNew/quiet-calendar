import { useState, type FormEvent } from 'react'
import { WEEKDAY_LABELS, toLocalInputValue } from './dates'
import type { Reminder, TimeBlock, Weekday } from './types'

type Kind = 'reminder' | 'block'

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

/** Parses a whole number input; empty or invalid gives 0. */
const toInt = (value: string) => Math.max(0, Math.floor(Number(value) || 0))

export function EntryForm({ onAddReminder, onAddBlock }: Props) {
  const [kind, setKind] = useState<Kind>('reminder')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [start, setStart] = useState(() => toLocalInputValue(nextFullHour()))
  const [end, setEnd] = useState(() =>
    toLocalInputValue(new Date(nextFullHour().getTime() + 60 * 60 * 1000)),
  )
  const [days, setDays] = useState<Weekday[]>([])
  const [againEvery, setAgainEvery] = useState('')
  const [againTimes, setAgainTimes] = useState('1')
  const [blockAlert, setBlockAlert] = useState('')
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
      onAddReminder({
        title: name,
        description: description.trim() || undefined,
        at: startDate.toISOString(),
        days: days.length > 0 ? days : undefined,
        followUp: every > 0 ? { everyMinutes: every, times } : undefined,
      })
    } else {
      const endDate = new Date(end)
      if (!(endDate > startDate)) return setError('End must be after start.')
      onAddBlock({
        title: name,
        start: startDate.toISOString(),
        end: endDate.toISOString(),
        alertMinutesBefore:
          blockAlert.trim() === '' ? undefined : toInt(blockAlert),
      })
    }
    setTitle('')
    setDescription('')
    setDays([])
    setAgainEvery('')
    setAgainTimes('1')
    setBlockAlert('')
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

        <button type="submit">Add</button>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
