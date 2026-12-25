import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from '../Icon'
import { usePlaced } from '../usePlaced'
import {
  addDays,
  dayForKey,
  dayKey,
  fromDayKey,
  startOfWeek,
  weekOrder,
  WEEKDAY_LABELS,
} from './dates'
import { FIRST_DAY, LAST_DAY } from './shape'

const FIRST_YEAR = Number(FIRST_DAY.slice(0, 4))
const LAST_YEAR = Number(LAST_DAY.slice(0, 4))

const long = (day: Date) =>
  day.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

/** The month of `day` as weeks to pick a day from. */
function Days({ at, onMove }: { at: Date; onMove: (day: Date) => void }) {
  const first = new Date(at.getFullYear(), at.getMonth(), 1)
  const start = startOfWeek(first)
  const today = dayKey(new Date())
  const last = new Date(at.getFullYear(), at.getMonth() + 1, 0)
  const weeks = Math.round((+startOfWeek(last) - +start) / (7 * 864e5)) + 1
  return (
    <div className="picker-days">
      {weekOrder().map((d) => (
        <span key={d} className="picker-weekday" aria-hidden>
          {WEEKDAY_LABELS[d]}
        </span>
      ))}
      {Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i)).map(
        (day) => {
          const key = dayKey(day)
          const here = key === dayKey(at)
          return (
            <button
              key={key}
              type="button"
              className={
                day.getMonth() === at.getMonth() ? undefined : 'outside'
              }
              data-day={key}
              data-today={key === today || undefined}
              aria-label={long(day)}
              aria-current={key === today ? 'date' : undefined}
              aria-pressed={here}
              tabIndex={here ? 0 : -1}
              onClick={() => onMove(day)}
            >
              {day.getDate()}
            </button>
          )
        },
      )}
    </div>
  )
}

/** The months of a year, for dates further away. */
function Months({ at, onPick }: { at: Date; onPick: (month: number) => void }) {
  return (
    <div className="picker-months">
      {Array.from({ length: 12 }, (_, m) => (
        <button
          key={m}
          type="button"
          aria-pressed={m === at.getMonth()}
          onClick={() => onPick(m)}
        >
          {new Date(2000, m, 1).toLocaleDateString(undefined, {
            month: 'short',
          })}
        </button>
      ))}
    </div>
  )
}

/** What opens under the date: a month, or the months of a year. */
function Panel({
  value,
  onPick,
}: {
  value: string
  onPick: (day: string) => void
}) {
  const [at, setAt] = useState(() =>
    value ? fromDayKey(value) : fromDayKey(dayKey(new Date())),
  )
  const [byMonth, setByMonth] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  /** Set after a key moved the day, which the focus then follows. */
  const follow = useRef(true)
  useEffect(() => {
    if (!follow.current) return
    follow.current = false
    box.current
      ?.querySelector<HTMLElement>(`[data-day="${dayKey(at)}"]`)
      ?.focus()
  }, [at])

  /** Moves to `day` if the calendar goes that far. */
  function go(day: Date) {
    const year = day.getFullYear()
    if (year >= FIRST_YEAR && year <= LAST_YEAR) setAt(day)
  }
  /** The same day in another month, or the last one if it is shorter. */
  function goBy(months: number) {
    const last = new Date(at.getFullYear(), at.getMonth() + months + 1, 0)
    go(
      new Date(
        last.getFullYear(),
        last.getMonth(),
        Math.min(at.getDate(), last.getDate()),
      ),
    )
  }
  function onKeyDown(e: KeyboardEvent) {
    if (!(e.target as HTMLElement).dataset.day) return
    const day = dayForKey(e.key, at)
    if (!day) return
    e.preventDefault()
    follow.current = true
    go(day)
  }

  const unit = byMonth ? 'year' : 'month'
  return (
    <div ref={box} onKeyDown={onKeyDown}>
      <div className="picker-head">
        <button
          type="button"
          className="picker-title"
          aria-expanded={byMonth}
          onClick={() => setByMonth((x) => !x)}
        >
          {at.toLocaleDateString(undefined, {
            month: byMonth ? undefined : 'long',
            year: 'numeric',
          })}
          <Icon name={byMonth ? 'up' : 'down'} />
        </button>
        <button
          type="button"
          className="picker-step"
          aria-label={`Previous ${unit}`}
          onClick={() => goBy(byMonth ? -12 : -1)}
        >
          <Icon name="left" />
        </button>
        <button
          type="button"
          className="picker-step"
          aria-label={`Next ${unit}`}
          onClick={() => goBy(byMonth ? 12 : 1)}
        >
          <Icon name="right" />
        </button>
      </div>
      {byMonth ? (
        <Months
          at={at}
          onPick={(m) => {
            goBy(m - at.getMonth())
            setByMonth(false)
          }}
        />
      ) : (
        <Days at={at} onMove={(day) => onPick(dayKey(day))} />
      )}
      <button
        type="button"
        className="picker-today"
        onClick={() => onPick(dayKey(new Date()))}
      >
        Today
      </button>
    </div>
  )
}

/** A day to pick from a small calendar. `value` is a date as 2026-12-24. */
export function DateField({
  value,
  onChange,
  label,
  optional = false,
}: {
  value: string
  onChange: (day: string) => void
  /** What it is the date of, for screen readers. */
  label: string
  /** Whether it can be left empty, or cleared again. */
  optional?: boolean
}) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  usePlaced(open, button, panel)
  const text = value
    ? fromDayKey(value).toLocaleDateString(undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : optional
      ? 'No date'
      : 'Pick a day'
  return (
    <div className="picker-field date-field">
      <button
        ref={button}
        type="button"
        className="picker-open"
        popoverTarget={id}
        aria-haspopup="dialog"
        aria-label={`${label}: ${text}`}
      >
        {text}
        {!(optional && value) && <Icon name="week" />}
      </button>
      {optional && value && (
        <button
          type="button"
          className="picker-clear"
          aria-label={`Clear ${label.toLowerCase()}`}
          onClick={() => {
            onChange('')
            button.current?.focus()
          }}
        >
          <Icon name="close" />
        </button>
      )}
      <div
        ref={panel}
        id={id}
        role="dialog"
        aria-label={label}
        popover="auto"
        className="picker"
        onToggle={(e) => setOpen(e.newState === 'open')}
      >
        {open && (
          <Panel
            value={value}
            onPick={(day) => {
              onChange(day)
              panel.current?.hidePopover()
              button.current?.focus()
            }}
          />
        )}
      </div>
    </div>
  )
}
