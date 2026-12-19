import { useState } from 'react'
import { Icon } from '../Icon'
import {
  addDays,
  dayKey,
  fromDayKey,
  startOfWeek,
  weekOrder,
} from '../calendar/dates'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { dayShare } from './stats'

interface Props {
  checklists: Checklist[]
  checks: DayChecks[]
  blocks: TimeBlock[]
  today: string
  /** The day shown in Day, whose month opens first. */
  day: string
  /** Opens a day in Day. */
  onPickDay: (day: string) => void
}

/**
 * How full a day is, in four steps of the same colour: a little done, about
 * half, most, everything. Nothing done shows as an outline instead.
 */
function level(done: number, counted: number): number {
  if (counted === 0) return -1
  if (done === 0) return 0
  if (done === counted) return 4
  return Math.min(3, 1 + Math.floor((done / counted) * 3))
}

/**
 * The month as a grid of days, each shaded by how much of that day's lists
 * was done. Pressing a day opens it in Day.
 */
export function ChecklistMonth({
  checklists,
  checks,
  blocks,
  today,
  day,
  onPickDay,
}: Props) {
  const [month, setMonth] = useState(() => {
    const d = fromDayKey(day)
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const first = startOfWeek(month)
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0)
  const weeks = Math.ceil(
    (Math.round((last.getTime() - first.getTime()) / 86_400_000) + 1) / 7,
  )
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i))
  const step = (by: number) =>
    setMonth((m) => new Date(m.getFullYear(), m.getMonth() + by, 1))
  const name = month.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  })

  return (
    <section className="card checklist" aria-label={name}>
      <header className="checklist-head heat-head">
        <button
          className="icon-button check-remove"
          aria-label="Previous month"
          onClick={() => step(-1)}
        >
          <Icon name="left" />
        </button>
        <h2>{name}</h2>
        <button
          className="icon-button check-remove"
          aria-label="Next month"
          onClick={() => step(1)}
        >
          <Icon name="right" />
        </button>
      </header>

      <div className="heat-grid">
        {weekOrder().map((d) => (
          <span key={d} className="heat-weekday" aria-hidden>
            {new Date(2024, 0, 1 + d).toLocaleDateString(undefined, {
              weekday: 'narrow',
            })}
          </span>
        ))}
        {days.map((date) => {
          const key = dayKey(date)
          const inMonth = date.getMonth() === month.getMonth()
          if (!inMonth) return <span key={key} aria-hidden />
          const { done, counted } = dayShare(
            checklists,
            checks,
            blocks,
            key,
            today,
          )
          const shade = level(done, counted)
          const label = date.toLocaleDateString(undefined, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })
          return (
            <button
              key={key}
              className={`heat-day heat-${shade}${key === today ? ' today' : ''}`}
              title={counted ? `${done} of ${counted} done` : undefined}
              onClick={() => onPickDay(key)}
            >
              <span aria-hidden>{date.getDate()}</span>
              <span className="visually-hidden">
                {label}
                {counted ? `, ${done} of ${counted} done` : ''}
              </span>
            </button>
          )
        })}
      </div>

      <p className="heat-legend" aria-hidden>
        <span>None done</span>
        <span className="heat-day heat-0" />
        <span className="heat-day heat-1" />
        <span className="heat-day heat-2" />
        <span className="heat-day heat-3" />
        <span className="heat-day heat-4" />
        <span>All done</span>
      </p>
    </section>
  )
}
