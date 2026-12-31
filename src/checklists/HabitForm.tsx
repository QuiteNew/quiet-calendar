import { useState, type FormEvent } from 'react'
import { Icon } from '../Icon'
import {
  MAX_HABIT_GOAL,
  MAX_HABIT_REMINDERS,
  MAX_PER_WEEK,
  MAX_STARS,
} from '../calendar/shape'
import { DateField } from '../calendar/DateField'
import { TimeField } from '../calendar/TimeField'
import { showTime } from '../calendar/timeText'
import { WeekdayPicker } from '../calendar/WeekdayPicker'
import { dayKey, daysLabel, fromDayKey } from '../calendar/dates'
import type { ChecklistItem, HabitFields, HabitTrack } from '../calendar/types'
import { HabitGauge, HabitRing, HabitStars } from './HabitGauge'
import { RewardFields } from '../streaks/RewardFields'
import { draftsOf, rewardsFrom } from '../streaks/rewards'
import { pauseAhead, withPause } from './checklist'
import { ColourPicker } from '../ColourPicker'
import { hueOf } from '../colours'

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

/** The time a new reminder starts at: three hours after the last one. */
function nextTime(times: string[]): string {
  const last = [...times].sort().at(-1)
  if (!last) return '09:00'
  const hour = Math.min(23, Number(last.slice(0, 2)) + 3)
  return `${String(hour).padStart(2, '0')}:00`
}

/** Makes a habit or changes one: name, tracking, goal, weekdays and colour. */
export function HabitForm({
  editing,
  day,
  run,
  onSave,
  onDelete,
  onClose,
}: {
  editing?: ChecklistItem
  /** The day it is opened on, from which a change of weekdays counts. */
  day: string
  /** Its streak now. */
  run: number
  onSave: (habit: HabitFields & { title: string }) => void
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
  const [anyDays, setAnyDays] = useState(!!editing?.perWeek)
  const [perWeek, setPerWeek] = useState(editing?.perWeek ?? 3)
  const moved =
    editing &&
    (anyDays
      ? perWeek !== editing.perWeek
      : !!editing.perWeek ||
        ALL_DAYS.some((d) => days.includes(d) !== before.includes(d)))
  const [times, setTimes] = useState(editing?.reminders ?? [])
  const [colour, setColour] = useState(editing?.colour)
  const today = dayKey(new Date())
  const pause = editing && pauseAhead(editing, today)
  const [paused, setPaused] = useState(!!pause)
  const [pausedFrom, setPausedFrom] = useState(pause?.from ?? today)
  const [backOn, setBackOn] = useState(pause?.until ?? '')
  const [streak, setStreak] = useState(editing?.streak !== false)
  const [rewards, setRewards] = useState(() => draftsOf(editing?.rewards))
  const hue = hueOf({ colour })
  const [error, setError] = useState('')

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const name = title.trim()
    if (!name) return setError('Give it a name.')
    if (!anyDays && days.length === 0) {
      return setError('Pick at least one day.')
    }
    const on =
      anyDays || days.length === 7
        ? undefined
        : ALL_DAYS.filter((d) => days.includes(d))
    const reminders = times.length > 0 ? [...new Set(times)].sort() : undefined
    if (paused && backOn && backOn <= pausedFrom) {
      return setError('It has to be back on after the pause starts.')
    }
    const { pauses } =
      editing && (paused || pause)
        ? withPause(
            editing,
            paused
              ? { from: pausedFrom, until: backOn || undefined }
              : undefined,
            today,
          )
        : { pauses: editing?.pauses }
    const written = rewardsFrom(rewards, editing?.rewards, run, today)
    if (written.error) return setError(written.error)
    const rest = {
      days: on,
      perWeek: anyDays ? perWeek : undefined,
      reminders,
      colour,
      pauses,
      streak: streak ? undefined : false,
      rewards: written.rewards,
    }
    if (way === 'check') {
      onSave({ title: name, track: undefined, ...rest })
      return onClose()
    }
    const amount = Number(goal)
    if (!Number.isInteger(amount) || amount < 1 || amount > most) {
      return setError(`Set a goal from 1 to ${most}.`)
    }
    onSave({
      title: name,
      track: { as: way, goal: amount, unit: unit.trim() || undefined },
      ...rest,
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
        <div className="ways" data-hue={hue}>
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

      <ColourPicker colour={colour} onChange={setColour} />

      <fieldset className="field">
        <legend>How often</legend>
        <div className="segmented">
          {[false, true].map((x) => (
            <label key={String(x)}>
              <input
                type="radio"
                name="habit-any-days"
                checked={anyDays === x}
                onChange={() => {
                  setError('')
                  setAnyDays(x)
                }}
              />
              {x ? 'Times a week' : 'On set days'}
            </label>
          ))}
        </div>
        {anyDays ? (
          <p className="sentence">
            <select
              aria-label="How many times a week"
              value={perWeek}
              onChange={(e) => setPerWeek(Number(e.target.value))}
            >
              {Array.from({ length: MAX_PER_WEEK }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i === 0 ? 'Once' : `${i + 1} times`}
                </option>
              ))}
            </select>
            a week
          </p>
        ) : (
          <WeekdayPicker
            days={days}
            onToggle={(d) => {
              setError('')
              setDays((x) =>
                x.includes(d) ? x.filter((y) => y !== d) : [...x, d],
              )
            }}
          />
        )}
        <small className="field-hint">
          {anyDays
            ? 'On any days from Monday to Sunday'
            : days.length > 0
              ? daysLabel(days)
              : 'No days yet'}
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

      <fieldset className="field">
        <legend>Remind me at</legend>
        {times.length > 0 && (
          <ul className="habit-times">
            {times.map((time, i) => (
              <li key={i}>
                <TimeField
                  label={`Reminder ${i + 1}`}
                  value={time}
                  onChange={(to) =>
                    setTimes((all) => all.map((x, k) => (k === i ? to : x)))
                  }
                />
                <button
                  type="button"
                  className="icon-button check-remove"
                  aria-label={`Remove the reminder at ${showTime(time)}`}
                  title="Remove"
                  onClick={() =>
                    setTimes((all) => all.filter((_, k) => k !== i))
                  }
                >
                  <Icon name="close" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {times.length < MAX_HABIT_REMINDERS && (
          <button
            type="button"
            className="add-time"
            onClick={() => setTimes((all) => [...all, nextTime(all)])}
          >
            <Icon name="plus" />
            {times.length > 0 ? 'Another time' : 'Add a time'}
          </button>
        )}
        <small className="field-hint">
          {anyDays
            ? 'Optional. Each day until it is done, and until the week has enough.'
            : 'Optional. Only on its days, and only until it is done.'}
        </small>
      </fieldset>

      <fieldset className="field">
        <legend>Streak</legend>
        <ul className="import-parts">
          <li>
            <label>
              <input
                type="checkbox"
                checked={streak}
                onChange={(e) => setStreak(e.target.checked)}
              />
              <span>
                Keep a streak
                <small>
                  Says how many times in a row it was done. Settings has a
                  warning before that is lost.
                </small>
              </span>
            </label>
          </li>
        </ul>
      </fieldset>

      {streak && (
        <RewardFields
          rewards={rewards}
          run={run}
          onChange={(x) => {
            setError('')
            setRewards(x)
          }}
        />
      )}

      {editing && (
        <fieldset className="field">
          <legend>Pause</legend>
          <div className="segmented">
            {[false, true].map((x) => (
              <label key={String(x)}>
                <input
                  type="radio"
                  name="habit-paused"
                  checked={paused === x}
                  onChange={() => {
                    setError('')
                    setPaused(x)
                  }}
                />
                {x ? 'On hold' : 'Keep it up'}
              </label>
            ))}
          </div>
          {paused && (
            <>
              <div className="field-pair habit-pause">
                <div className="field">
                  <span>On hold from</span>
                  <DateField
                    label="On hold from"
                    value={pausedFrom}
                    onChange={(x) => {
                      setError('')
                      setPausedFrom(x)
                    }}
                  />
                </div>
                <div className="field">
                  <span>Back on</span>
                  <DateField
                    label="Back on"
                    value={backOn}
                    onChange={(x) => {
                      setError('')
                      setBackOn(x)
                    }}
                    optional
                  />
                </div>
              </div>
              <small className="field-hint">
                {backOn ? '' : 'Without a date, until you switch it back. '}
                These days don’t count as missed, and the streak goes on
                afterwards.
              </small>
            </>
          )}
        </fieldset>
      )}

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
