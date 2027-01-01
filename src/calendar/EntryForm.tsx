import { useId, useMemo, useState, type FormEvent } from 'react'
import { ColourPicker } from '../ColourPicker'
import { Icon } from '../Icon'
import { daysBeforeLabel, daysLong, lastDayOf, wholeDays } from './allDay'
import { EFFORTS } from '../energy/effort'
import { newId } from '../newId'
import { RewardFields } from '../streaks/RewardFields'
import { draftsOf, rewardsFrom } from '../streaks/rewards'
import {
  DAY_MS,
  addDays,
  dayKey,
  fromDayKey,
  toLocalInputValue,
  shortDay,
  weekdayOf,
} from './dates'
import { canCountDown } from './countdown'
import { WeekdayPicker } from './WeekdayPicker'
import { DateField } from './DateField'
import { TimeField } from './TimeField'
import { describe } from './describe'
import { OverlapNote } from './OverlapNote'
import { besides } from './overlaps'
import { parseQuickEntry, type QuickEntry } from './quickAdd'
import { everyOf, isRepeating, repeatDays, type Repeat } from './recurrence'
import { onLabel } from './repeatLabel'
import {
  MAX_FOLLOW_UP_MINUTES,
  MAX_INTERVAL,
  MAX_REPEATING_DAYS,
  isDayKey,
} from './shape'
import type { Effort, Reminder, TimeBlock, Weekday } from './types'

type Kind = 'reminder' | 'block'

/** How an entry repeats, as the form asks for it. */
type Repeats = 'never' | 'day' | 'week' | 'month' | 'year'
const REPEATS: { value: Repeats; label: string }[] = [
  { value: 'never', label: 'Never' },
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
  { value: 'year', label: 'Yearly' },
]
const EVERY_DAY: Weekday[] = [0, 1, 2, 3, 4, 5, 6]
const repeatsOf = (entry: Repeat = {}): Repeats => {
  if (!isRepeating(entry)) return 'never'
  const daily = entry.days?.length === 7 && (entry.interval ?? 1) === 1
  return everyOf(entry) ?? (daily ? 'day' : 'week')
}

/** An existing entry loaded into the form for editing. */
export type Editing =
  { kind: 'reminder'; entry: Reminder } | { kind: 'block'; entry: TimeBlock }

interface Props {
  /** When set, the form edits this entry instead of adding a new one. */
  editing?: Editing | null
  /** A new entry starts as a copy of this one, until it is changed. */
  copyOf?: Editing
  /** The new entry takes the place of a repeating one, on this day only. */
  onlyOn?: Date
  /** The time blocks there are, for the ones a new one runs into. */
  blocks: TimeBlock[]
  /** Where a new entry starts, such as a time clicked in the week. */
  startsAt?: Date
  /** Where a new time block ends, such as the end of a range drawn in the week. */
  endsAt?: Date
  onAddReminder: (r: Omit<Reminder, 'id'>) => void
  onAddBlock: (b: Omit<TimeBlock, 'id'>) => void
  onUpdateReminder: (id: string, r: Omit<Reminder, 'id'>) => void
  onUpdateBlock: (id: string, b: Omit<TimeBlock, 'id'>) => void
  onDoneEditing: () => void
  /** Deletes the entry being edited. */
  onDelete?: () => void
  /** Starts a new entry filled in from the one being edited. */
  onDuplicate?: () => void
  /** The day a repeating reminder was opened on, which it can skip. */
  occurrence?: Date
  /** Skips the repeating entry being edited on `occurrence`. */
  onSkip?: () => void
  /** Changes it on `occurrence` only, in a form of its own. */
  onOnlyDay?: () => void
  /** The checklists that go with the block being edited, on `occurrence`. */
  blockChecklists?: { title: string; done: number; total: number }[]
  /** The streak of the block being edited. */
  blockRun?: number
  /** Whether it is in place of another block, which keeps one. */
  blockStandsIn?: boolean
  /** Whether the block being edited was ticked off on `occurrence`. */
  blockDone?: boolean
  /** Ticks it off on `occurrence`, or takes that back. */
  onBlockDone?: () => void
  /** Opens the Checklists tab on `occurrence`. */
  onOpenChecklists?: () => void
  /** Closes the form without adding anything. */
  onClose?: () => void
}

function nextFullHour(): Date {
  const d = new Date()
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 1)
  return d
}

/** What happens in a month without the date of `first`, if there is one. */
function shortened(every: 'month' | 'year', first: Date): string {
  if (every === 'month' && first.getDate() > 28) {
    return 'On the last day of a month too short for it.'
  }
  const leap = first.getMonth() === 1 && first.getDate() === 29
  return leap ? 'On the 28th in years without a 29th of February.' : ''
}

type By = NonNullable<Repeat['by']> | 'date'

/** What something first on `first` can go by each month or year. */
function waysToGoBy(first: Date): By[] {
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0)
  const date = first.getDate()
  return [
    'date',
    ...(date <= 28 ? (['weekday'] as const) : []),
    ...(date + 7 > length.getDate() ? (['last'] as const) : []),
  ]
}

/** A day and a time side by side, as one value such as 2026-12-24T17:30. */
function DayAndTime({
  label,
  value,
  onChange,
  dayOnly = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  /** Leaves out the time, which stays as it is. */
  dayOnly?: boolean
}) {
  const id = useId()
  const [day, time] = value.split('T')
  return (
    <div className="field" role="group" aria-labelledby={id}>
      <span id={id}>{label}</span>
      <div className={dayOnly ? undefined : 'day-and-time'}>
        <DateField
          label={dayOnly ? label : `${label}, day`}
          value={day}
          onChange={(d) => onChange(`${d}T${time}`)}
        />
        {!dayOnly && (
          <TimeField
            label={`${label}, time`}
            value={time}
            onChange={(t) => onChange(`${day}T${t}`)}
          />
        )}
      </div>
    </div>
  )
}

/** The days before it that an all-day block can alert, to pick from. */
const DAYS_BEFORE = [0, 1, 2, 3, 7]

/** The times an all-day block gets in the form, for when it no longer is. */
const allDayTimes = (block: { start: Date | string; end: Date | string }) => ({
  start: `${dayKey(new Date(block.start))}T09:00`,
  end: `${dayKey(lastDayOf(new Date(block.end)))}T10:00`,
})

/** Parses a whole number input; empty or invalid gives 0. */
const toInt = (value: string) => Math.max(0, Math.floor(Number(value) || 0))

/** The word after a number typed in a field: 1 minute, 5 minutes. */
const minuteWord = (value: string) =>
  toInt(value) === 1 ? 'minute' : 'minutes'

/**
 * Adds reminders and time blocks, or edits one when `editing` is set. Give it
 * a `key` that changes with the edited entry so its fields start fresh.
 */
export function EntryForm({
  editing,
  copyOf,
  onlyOn,
  blocks,
  startsAt,
  endsAt,
  onAddReminder,
  onAddBlock,
  onUpdateReminder,
  onUpdateBlock,
  onDoneEditing,
  onDelete,
  onDuplicate,
  occurrence,
  onSkip,
  onOnlyDay,
  blockChecklists = [],
  blockRun = 0,
  blockStandsIn = false,
  blockDone = false,
  onBlockDone,
  onOpenChecklists,
  onClose,
}: Props) {
  const reminder = editing?.kind === 'reminder' ? editing.entry : undefined
  const block = editing?.kind === 'block' ? editing.entry : undefined

  // The fields start from the entry edited or copied, if there is one.
  const from = editing ?? copyOf
  const fromReminder = from?.kind === 'reminder' ? from.entry : undefined
  const fromBlock = from?.kind === 'block' ? from.entry : undefined

  // A time picked in the week grid is most likely the start of a time block.
  const [kind, setKind] = useState<Kind>(
    from?.kind ?? (startsAt ? 'block' : 'reminder'),
  )
  const firstStart = (startsAt ?? nextFullHour()).getTime()
  const [title, setTitle] = useState(from?.entry.title ?? '')
  const [description, setDescription] = useState(from?.entry.description ?? '')
  const [allDay, setAllDay] = useState(!!fromBlock?.allDay)
  const [start, setStart] = useState(() =>
    fromBlock?.allDay
      ? allDayTimes(fromBlock).start
      : toLocalInputValue(
          new Date(fromReminder?.at ?? fromBlock?.start ?? firstStart),
        ),
  )
  const [end, setEnd] = useState(() =>
    fromBlock?.allDay
      ? allDayTimes(fromBlock).end
      : toLocalInputValue(
          new Date(fromBlock?.end ?? endsAt ?? firstStart + 60 * 60 * 1000),
        ),
  )
  const [repeats, setRepeats] = useState<Repeats>(repeatsOf(from?.entry))
  const [days, setDays] = useState<Weekday[]>(from?.entry.days ?? [])
  const [apart, setApart] = useState(String(from?.entry.interval ?? 1))
  const [goesBy, setGoesBy] = useState<By>(from?.entry.by ?? 'date')
  const [until, setUntil] = useState(from?.entry.until ?? '')
  /** Set for every month or year, which the date it starts on decides. */
  const every = repeats === 'month' || repeats === 'year' ? repeats : undefined
  const repeating =
    repeats === 'day' || !!every || (repeats === 'week' && days.length > 0)
  const firstDay = new Date(start)
  const ways = Number.isNaN(+firstDay) ? [] : waysToGoBy(firstDay)
  // The fourth Friday may be the last one of the next month picked, or not.
  const by =
    goesBy === 'date' || ways.includes(goesBy)
      ? goesBy
      : (ways.find((x) => x !== 'date') ?? 'date')
  // Only the entry being edited keeps its skipped days, not a copy.
  const [skipped, setSkipped] = useState(editing?.entry.skipped ?? [])
  const today = dayKey(new Date())
  const n = toInt(apart)
  const interval = repeating && n > 1 ? n : undefined
  // Every day is saved as all the weekdays, which older versions know too.
  const daily = repeats === 'day'
  const repeat: Repeat = {
    days:
      daily && !interval ? EVERY_DAY : repeats === 'week' ? days : undefined,
    every: daily && interval ? 'day' : every,
    by: every && by !== 'date' ? by : undefined,
    interval,
    until: repeating && until ? until : undefined,
  }
  const replaced = onlyOn && copyOf?.entry.id
  const others = useMemo(
    () => besides(blocks, block?.id ?? replaced, onlyOn),
    [blocks, block?.id, replaced, onlyOn],
  )
  const [againEvery, setAgainEvery] = useState(
    fromReminder?.followUp ? String(fromReminder.followUp.everyMinutes) : '',
  )
  const [againTimes, setAgainTimes] = useState(
    String(fromReminder?.followUp?.times ?? 1),
  )
  const [blockAlert, setBlockAlert] = useState(
    fromBlock?.alertMinutesBefore != null
      ? String(fromBlock.alertMinutesBefore)
      : '',
  )
  /** The days before an all-day block it alerts, or empty for no alert. */
  const [alertDays, setAlertDays] = useState(
    String(fromBlock?.alertOn?.daysBefore ?? ''),
  )
  const [alertTime, setAlertTime] = useState(
    fromBlock?.alertOn?.time ?? '09:00',
  )
  const daysToPick = [...new Set([...DAYS_BEFORE, toInt(alertDays)])].sort(
    (a, b) => a - b,
  )
  const [streak, setStreak] = useState(!!fromBlock?.streak)
  const [rewards, setRewards] = useState(() =>
    draftsOf(
      // A copy has its own streak to earn them with.
      block
        ? block.rewards
        : fromBlock?.rewards
            ?.filter((x) => !x.taken)
            .map((x) => ({ ...x, id: newId() })),
    ),
  )
  const [wasDone, setWasDone] = useState(blockDone)
  const onlyDayId = useId()
  const [effort, setEffort] = useState<Effort | undefined>(from?.entry.effort)
  const [colour, setColour] = useState(from?.entry.colour)
  const [countdown, setCountdown] = useState(!!from?.entry.countdown)
  const [error, setError] = useState('')
  const [quick, setQuick] = useState('')
  const [understood, setUnderstood] = useState<QuickEntry | null>(null)

  // Typing a line like "gym fri 7-8pm" fills in the fields below as you go.
  function typeQuick(text: string) {
    setQuick(text)
    const entry = parseQuickEntry(text)
    setUnderstood(entry)
    if (!entry) return
    setKind(entry.kind)
    setTitle(entry.title)
    setEffort(entry.effort)
    setCountdown(!!entry.countdown)
    setDays(entry.days ?? [])
    setRepeats(repeatsOf(entry))
    setApart(String(entry.interval ?? 1))
    setGoesBy(entry.by ?? 'date')
    setUntil(entry.until ?? '')
    const whole = entry.kind === 'block' && !!entry.allDay
    setAllDay(whole)
    if (whole) {
      setStart(allDayTimes(entry).start)
      setEnd(allDayTimes(entry).end)
    } else if (entry.kind === 'block') {
      setStart(toLocalInputValue(entry.start))
      setEnd(toLocalInputValue(entry.end))
    } else {
      setStart(toLocalInputValue(entry.at))
    }
  }

  // The end goes along with the start, so the block stays as long as it was.
  function moveStart(next: string) {
    const by = Date.parse(next) - Date.parse(start)
    setStart(next)
    setEnd((e) => toLocalInputValue(new Date(Date.parse(e) + by)))
  }

  // Something of a few hours is for its first day, also when it goes on after
  // midnight, and gets an end after its start back with its times.
  function switchAllDay(on: boolean) {
    setAllDay(on)
    const [from, to] = [Date.parse(start), Date.parse(end)]
    if (on && to - from < DAY_MS) {
      setEnd(`${start.split('T')[0]}T${end.split('T')[1]}`)
    } else if (!on && !(to > from)) {
      setEnd(toLocalInputValue(new Date(from + 60 * 60 * 1000)))
    }
  }

  function pickRepeats(next: Repeats) {
    setRepeats(next)
    const first = new Date(start)
    if (next === 'week' && days.length === 0 && !Number.isNaN(+first)) {
      setDays([weekdayOf(first) as Weekday])
    }
  }

  function toggleDay(day: Weekday) {
    setDays((d) =>
      d.includes(day) ? d.filter((x) => x !== day) : [...d, day].sort(),
    )
  }

  // The pressed day disappears, so focus moves to the next one, or to Save
  // when it was the last.
  function bringBack(day: HTMLElement) {
    const next =
      day.nextElementSibling ??
      (day.previousElementSibling?.matches('button')
        ? day.previousElementSibling
        : day.closest('form')?.querySelector('button[type="submit"]'))
    if (next instanceof HTMLElement) next.focus()
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const name = title.trim()
    if (!name) {
      return setError(
        quick
          ? 'Add a time to that line, like 4pm, or all day.'
          : 'Give it a title.',
      )
    }
    const forDays = kind === 'block' && allDay
    const startDate = forDays
      ? fromDayKey(start.split('T')[0])
      : new Date(start)
    if (Number.isNaN(startDate.getTime())) {
      return setError(forDays ? 'Pick a day.' : 'Pick a time.')
    }
    if (!isDayKey(dayKey(startDate))) {
      return setError('Pick a day between 1970 and 9999.')
    }
    // Skipped days stay with the entry for as long as it repeats.
    const keptSkipped = repeating && skipped.length > 0 ? skipped : undefined
    if (repeats === 'week' && days.length === 0) {
      return setError('Pick at least one day to repeat on.')
    }
    const lastDay = repeat.until
    if (lastDay && lastDay < dayKey(startDate)) {
      return setError('The last day is before the first.')
    }
    if (repeating && (n < 1 || n > MAX_INTERVAL)) {
      return setError(`Repeat between 1 and ${MAX_INTERVAL} ${repeats}s apart.`)
    }
    // Its first time is in the weeks up to the next one it is on, or never.
    const soon = addDays(startDate, 7 * n)
    if (lastDay && !repeatDays(repeat, startDate, startDate, soon).length) {
      return setError('None of its days come before the last day.')
    }

    const counted = (countdown && canCountDown(repeat)) || undefined

    if (kind === 'reminder') {
      const minutes = toInt(againEvery)
      const times = toInt(againTimes)
      if (minutes > MAX_FOLLOW_UP_MINUTES) {
        return setError('Send again at most a day (1440 minutes) apart.')
      }
      if (minutes > 0 && (times < 1 || times > 10)) {
        return setError('Send again between 1 and 10 times.')
      }
      const fields = {
        title: name,
        description: description.trim() || undefined,
        at: startDate.toISOString(),
        ...repeat,
        effort,
        colour,
        countdown: counted,
        followUp: minutes > 0 ? { everyMinutes: minutes, times } : undefined,
        snoozed: reminder?.snoozed,
        skipped: keptSkipped,
      }
      if (reminder) onUpdateReminder(reminder.id, fields)
      else onAddReminder(fields)
    } else {
      // Up to the midnight its last day ends with.
      const endDate = forDays
        ? wholeDays(fromDayKey(end.split('T')[0]), 1).end
        : new Date(end)
      if (!(endDate > startDate)) {
        return setError(
          forDays
            ? 'It can’t end before its first day.'
            : 'End must be after start.',
        )
      }
      if (!isDayKey(dayKey(endDate))) {
        return setError('Pick a day between 1970 and 9999.')
      }
      const times = {
        start: startDate.toISOString(),
        end: endDate.toISOString(),
      }
      if (repeating && forDays && daysLong(times) > MAX_REPEATING_DAYS) {
        return setError(
          `What repeats can last ${MAX_REPEATING_DAYS} days at most.`,
        )
      }
      if (repeating && !forDays && +endDate - +startDate > DAY_MS) {
        return setError('A repeating block can last a day at most.')
      }
      const written = rewardsFrom(rewards, block?.rewards, blockRun, today)
      if (written.error) return setError(written.error)
      const fields = {
        title: name,
        description: description.trim() || undefined,
        ...times,
        allDay: forDays || undefined,
        ...repeat,
        effort,
        colour,
        countdown: counted,
        streak: (repeating && streak) || undefined,
        rewards: written.rewards,
        standsFor: repeating ? undefined : block?.standsFor,
        skipped: keptSkipped,
        alertMinutesBefore:
          forDays || blockAlert.trim() === '' ? undefined : toInt(blockAlert),
        alertOn:
          forDays && alertDays
            ? { daysBefore: toInt(alertDays), time: alertTime }
            : undefined,
      }
      if (block) {
        onUpdateBlock(block.id, fields)
        const kept = fields.streak || blockStandsIn
        if (kept && wasDone !== blockDone) onBlockDone?.()
      } else onAddBlock(fields)
    }
    // Adding closes the sheet from outside; editing closes it here.
    if (editing) onDoneEditing()
  }

  const kindLabel = kind === 'block' ? 'time block' : 'reminder'
  const canTick =
    (streak || blockStandsIn) &&
    block &&
    occurrence &&
    dayKey(occurrence) <= today

  return (
    <form className="entry-form" onSubmit={handleSubmit}>
      <header className="form-head">
        <h2 className="sheet-title">
          {onlyOn
            ? `${shortDay(dayKey(onlyOn))} only`
            : editing
              ? `Edit ${kindLabel}`
              : `New ${kindLabel}`}
        </h2>
        {!editing && !onlyOn && (
          <fieldset className="segmented">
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
        )}
      </header>

      {!editing && !onlyOn && (
        <div className="field quick">
          <label htmlFor="quick-add">Type it in one line</label>
          <input
            id="quick-add"
            value={quick}
            onChange={(e) => typeQuick(e.target.value)}
            data-autofocus={startsAt || copyOf ? undefined : true}
            autoComplete="off"
            enterKeyHint="done"
            placeholder="dentist tue 4pm, gym fri 7-8pm"
            aria-describedby="quick-add-result"
          />
          <small
            id="quick-add-result"
            className="field-hint"
            aria-live="polite"
          >
            {!quick
              ? 'Or fill in the fields below.'
              : understood
                ? describe(understood)
                : 'Add a time, like 4pm, 18:30 or 9-11, or all day.'}
          </small>
        </div>
      )}

      <label className="field">
        <span>Title</span>
        <input
          className="title-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          // With the time already known, only the title is left to type.
          data-autofocus={editing || startsAt || copyOf ? true : undefined}
          placeholder={kind === 'block' ? 'Deep work' : 'Take a break'}
        />
      </label>

      <label className="field">
        <span>{kind === 'block' ? 'Note' : 'Description'}</span>
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={
            kind === 'block'
              ? 'Optional, shown with the block and in its alert'
              : 'Optional, shown in the notification'
          }
        />
      </label>

      <div className="block-times">
        <div className="field-pair">
          <DayAndTime
            label={
              repeating
                ? 'First on'
                : kind === 'reminder'
                  ? 'At'
                  : allDay
                    ? 'First day'
                    : 'Starts'
            }
            value={start}
            onChange={moveStart}
            dayOnly={kind === 'block' && allDay}
          />
          {kind === 'block' && (
            <DayAndTime
              label={!allDay ? 'Ends' : repeating ? 'Lasts until' : 'Last day'}
              value={end}
              onChange={setEnd}
              dayOnly={allDay}
            />
          )}
        </div>
        {kind === 'block' && !allDay && (
          <OverlapNote
            draft={{ start, end, ...repeat, skipped }}
            others={others}
            onMove={(to) => moveStart(toLocalInputValue(to))}
          />
        )}
      </div>

      {kind === 'block' && (
        <ul className="import-parts all-day-switch">
          <li>
            <label>
              <input
                type="checkbox"
                checked={allDay}
                onChange={(e) => {
                  setError('')
                  switchAllDay(e.target.checked)
                }}
              />
              <span>
                All day
                <small>For a birthday, a holiday or a trip.</small>
              </span>
            </label>
          </li>
        </ul>
      )}

      <fieldset className="field" hidden={!!onlyOn}>
        <legend>Repeat</legend>
        <div className="segmented repeats">
          {REPEATS.map((x) => (
            <label key={x.value}>
              <input
                type="radio"
                name="repeats"
                checked={repeats === x.value}
                onChange={() => {
                  setError('')
                  pickRepeats(x.value)
                }}
              />
              {x.label}
            </label>
          ))}
        </div>
        {repeats !== 'never' && (
          <p className="sentence repeat-apart">
            Every
            <input
              type="number"
              min="1"
              max={MAX_INTERVAL}
              inputMode="numeric"
              aria-label={`How many ${repeats}s apart`}
              value={apart}
              onChange={(e) => {
                setError('')
                setApart(e.target.value)
              }}
            />
            {toInt(apart) === 1 ? repeats : `${repeats}s`}
            {every && ways.length > 0 && (
              <>
                {' on '}
                <select
                  aria-label="On which day"
                  value={by}
                  onChange={(e) => setGoesBy(e.target.value as By)}
                >
                  {ways.map((x) => (
                    <option key={x} value={x}>
                      {onLabel(
                        { every, by: x === 'date' ? undefined : x },
                        firstDay,
                      )}
                    </option>
                  ))}
                </select>
              </>
            )}
          </p>
        )}
        {repeats === 'week' && (
          <WeekdayPicker
            days={days}
            onToggle={(i) => {
              setError('')
              toggleDay(i as Weekday)
            }}
          />
        )}
        {every && by === 'date' && shortened(every, firstDay) && (
          <small className="field-hint">{shortened(every, firstDay)}</small>
        )}
        {repeats !== 'never' && (
          <div className="field repeat-until">
            <span>Last day</span>
            <DateField
              label="Last day"
              value={until}
              onChange={(x) => {
                setError('')
                setUntil(x)
              }}
              optional
            />
          </div>
        )}
        {repeating && skipped.some((d) => d >= today) && (
          <div className="skipped">
            <span>Skipped</span>
            {skipped
              .filter((d) => d >= today)
              .map((d) => (
                <button
                  key={d}
                  type="button"
                  className="skipped-day"
                  onClick={(e) => {
                    bringBack(e.currentTarget)
                    setSkipped((s) => s.filter((x) => x !== d))
                  }}
                >
                  <span className="visually-hidden">Bring back </span>
                  {shortDay(d)}
                  <Icon name="close" />
                </button>
              ))}
          </div>
        )}
        {editing && isRepeating(editing.entry) && occurrence && (
          <div className="only-day" role="group" aria-labelledby={onlyDayId}>
            <span id={onlyDayId}>{shortDay(dayKey(occurrence))} only</span>
            <button type="button" onClick={onOnlyDay}>
              Change
            </button>
            <button type="button" onClick={onSkip}>
              Skip
            </button>
          </div>
        )}
      </fieldset>

      {kind === 'reminder' ? (
        <fieldset className="field">
          <legend>Send again</legend>
          <p className="sentence">
            Every
            <input
              type="number"
              min="0"
              max={MAX_FOLLOW_UP_MINUTES}
              inputMode="numeric"
              aria-label="Minutes between follow-ups"
              value={againEvery}
              onChange={(e) => setAgainEvery(e.target.value)}
              placeholder="0"
            />
            {minuteWord(againEvery)},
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
            more {toInt(againTimes) === 1 ? 'time' : 'times'}
          </p>
        </fieldset>
      ) : allDay ? (
        <fieldset className="field">
          <legend>Notify me</legend>
          <div className="sentence">
            <select
              aria-label="Which day"
              value={alertDays}
              onChange={(e) => setAlertDays(e.target.value)}
            >
              <option value="">Never</option>
              {daysToPick.map((n) => (
                <option key={n} value={n}>
                  {daysBeforeLabel(n).replace(/^./, (x) => x.toUpperCase())}
                </option>
              ))}
            </select>
            {alertDays && (
              <>
                at
                <TimeField
                  label="Notify me, time"
                  value={alertTime}
                  onChange={setAlertTime}
                />
              </>
            )}
          </div>
        </fieldset>
      ) : (
        <fieldset className="field">
          <legend>Notify me</legend>
          <p className="sentence">
            <input
              type="number"
              min="0"
              inputMode="numeric"
              aria-label="Minutes before the block starts"
              value={blockAlert}
              onChange={(e) => setBlockAlert(e.target.value)}
              placeholder="–"
            />
            {minuteWord(blockAlert)} before it starts
          </p>
          <small className="field-hint">Leave it empty for no alert.</small>
        </fieldset>
      )}

      {kind === 'block' && (repeating || (blockStandsIn && canTick)) && (
        <fieldset className="field">
          <legend>Streak</legend>
          <ul className="import-parts">
            {repeating && (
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
                      Tick it off on Today each time. A day you skip doesn’t end
                      it.
                    </small>
                  </span>
                </label>
              </li>
            )}
            {canTick && (
              <li>
                <label>
                  <input
                    type="checkbox"
                    checked={wasDone}
                    onChange={(e) => setWasDone(e.target.checked)}
                  />
                  <span>Done on {shortDay(dayKey(occurrence))}</span>
                </label>
              </li>
            )}
          </ul>
        </fieldset>
      )}

      {kind === 'block' && repeating && streak && (
        <RewardFields
          rewards={rewards}
          run={blockRun}
          onChange={(x) => {
            setError('')
            setRewards(x)
          }}
        />
      )}

      <fieldset className="field">
        <legend>Energy it takes</legend>
        <div className="segmented">
          {[{ value: undefined, label: 'Not set' }, ...EFFORTS].map((x) => (
            <label key={x.label}>
              <input
                type="radio"
                name="effort"
                checked={effort === x.value}
                onChange={() => setEffort(x.value)}
              />
              {x.label}
            </label>
          ))}
        </div>
      </fieldset>

      <ColourPicker colour={colour} onChange={setColour} />

      {repeats !== 'day' && repeats !== 'week' && (
        <fieldset className="field">
          <legend>Countdown</legend>
          <ul className="import-parts">
            <li>
              <label>
                <input
                  type="checkbox"
                  checked={countdown}
                  onChange={(e) => setCountdown(e.target.checked)}
                />
                <span>
                  Count down the days
                  <small>Today shows how many are left.</small>
                </span>
              </label>
            </li>
          </ul>
        </fieldset>
      )}

      {kind === 'block' && blockChecklists.length > 0 && occurrence && (
        <div className="field">
          <span>Checklist</span>
          <div className="block-checklists">
            <p>
              {blockChecklists
                .map((x) => `${x.title}: ${x.done} of ${x.total} done`)
                .join(', ')}
              {/* The list of a trip is for all of its days. */}
              {!(block?.allDay && daysLong(block) > 1) &&
                ` on ${occurrence.toLocaleDateString(undefined, {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                })}`}
            </p>
            {onOpenChecklists && (
              <button type="button" onClick={onOpenChecklists}>
                Open
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <footer className="form-actions">
        {editing && onDelete && (
          <button type="button" className="danger" onClick={onDelete}>
            <Icon name="trash" />
            <span className="button-label">Delete</span>
          </button>
        )}
        {editing && onDuplicate && (
          <button type="button" onClick={onDuplicate}>
            <Icon name="copy" />
            <span className="button-label">Duplicate</span>
          </button>
        )}
        <button
          type="button"
          className="push-right"
          onClick={editing ? onDoneEditing : onClose}
        >
          Cancel
        </button>
        <button type="submit">{editing || onlyOn ? 'Save' : 'Add'}</button>
      </footer>
    </form>
  )
}
