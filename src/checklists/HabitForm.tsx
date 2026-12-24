import { useState, type FormEvent } from 'react'
import { Icon } from '../Icon'
import { MAX_HABIT_GOAL, MAX_STARS } from '../calendar/shape'
import { WeekdayPicker } from '../calendar/WeekdayPicker'
import { dayKey, daysLabel, fromDayKey } from '../calendar/dates'
import type { ChecklistItem, HabitTrack } from '../calendar/types'
import { HabitGauge, HabitRing, HabitStars } from './HabitGauge'

type Way = 'check' | HabitTrack['as']

/** The ways to track a habit. */
const WAYS: { way: Way; name: string }[] = [
  { way: 'check', name: 'Checkbox' },
  { way: 'bar', name: 'Bar' },
  { way: 'ring', name: 'Ring' },
  { way: 'ball', name: 'Ball' },
  { way: 'glass', name: 'Glass' },
  { way: 'stars', name: 'Stars' },
]

/** A small picture of a way to track, partly done. */
function Picture({ way }: { way: Way }) {
  if (way === 'check') {
    return (
      <span className="way-check" aria-hidden>
        <Icon name="check" />
      </span>
    )
  }
  if (way === 'bar') {
    return (
      <span className="way-bar" aria-hidden>
        <span />
      </span>
    )
  }
  if (way === 'ring') return <HabitRing share={0.6} />
  if (way === 'stars') return <HabitStars goal={3} amount={2} />
  return <HabitGauge as={way} share={0.6} />
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]

/** Makes a habit or changes one: its name, tracking, goal and weekdays. */
export function HabitForm({
  editing,
  day,
  onSave,
  onDelete,
  onClose,
}: {
  editing?: ChecklistItem
  /** The day it is opened on, from which a change of weekdays counts. */
  day: string
  onSave: (habit: Pick<ChecklistItem, 'title' | 'track' | 'days'>) => void
  onDelete: () => void
  onClose: () => void
}) {
  const [title, setTitle] = useState(editing?.title ?? '')
  const [way, setWay] = useState<Way>(
    editing ? (editing.track?.as ?? 'check') : 'glass',
  )
  // Until a goal is typed it is the usual one for the way picked.
  const [typed, setGoal] = useState(
    editing?.track && String(editing.track.goal),
  )
  const goal = typed ?? (way === 'stars' ? '5' : '8')
  const most = way === 'stars' ? MAX_STARS : MAX_HABIT_GOAL
  const [unit, setUnit] = useState(editing?.track?.unit ?? '')
  const before = editing?.days?.length ? editing.days : ALL_DAYS
  const [days, setDays] = useState(before)
  const moved =
    editing && ALL_DAYS.some((d) => days.includes(d) !== before.includes(d))
  const [error, setError] = useState('')

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const name = title.trim()
    if (!name) return setError('Give it a name.')
    if (days.length === 0) return setError('Pick at least one day.')
    const on =
      days.length === 7 ? undefined : ALL_DAYS.filter((d) => days.includes(d))
    if (way === 'check') {
      onSave({ title: name, track: undefined, days: on })
      return onClose()
    }
    const amount = Number(goal)
    if (!Number.isInteger(amount) || amount < 1 || amount > most) {
      return setError(`Set a goal from 1 to ${most}.`)
    }
    onSave({
      title: name,
      track: { as: way, goal: amount, unit: unit.trim() || undefined },
      days: on,
    })
    onClose()
  }

  return (
    <form className="entry-form" onSubmit={handleSubmit}>
      <header className="form-head">
        <h2 className="sheet-title">{editing ? 'Edit habit' : 'New habit'}</h2>
      </header>

      <label className="field">
        <span>Name</span>
        <input
          className="title-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          data-autofocus
          placeholder="Water, Reading, Sleep"
        />
      </label>

      <fieldset className="field">
        <legend>Track it with</legend>
        <div className="ways">
          {WAYS.map((x) => (
            <label key={x.way}>
              <input
                type="radio"
                name="habit-way"
                checked={way === x.way}
                onChange={() => setWay(x.way)}
              />
              <span className="way-picture">
                <Picture way={x.way} />
              </span>
              {x.name}
            </label>
          ))}
        </div>
      </fieldset>

      {way !== 'check' && (
        <fieldset className="field">
          <legend>Goal for a day</legend>
          <p className="sentence">
            <input
              type="number"
              min="1"
              max={most}
              inputMode="numeric"
              aria-label="How many"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
            <input
              className="habit-unit"
              aria-label="Of what"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="glasses, pages, hours"
            />
          </p>
          <small className="field-hint">
            It counts as done once the goal is reached.
          </small>
        </fieldset>
      )}

      <fieldset className="field">
        <legend>On these days</legend>
        <WeekdayPicker
          days={days}
          onToggle={(d) => {
            setError('')
            setDays((x) =>
              x.includes(d) ? x.filter((y) => y !== d) : [...x, d],
            )
          }}
        />
        <small className="field-hint">
          {days.length > 0 ? daysLabel(days) : 'No days yet'}
          {moved &&
            `, from ${
              day === dayKey(new Date())
                ? 'today'
                : fromDayKey(day).toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'long',
                  })
            } on. Days before stay as they were.`}
        </small>
      </fieldset>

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
