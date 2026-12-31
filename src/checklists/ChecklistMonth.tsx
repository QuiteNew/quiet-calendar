import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { Icon } from '../Icon'
import {
  addDays,
  dayForKey,
  dayKey,
  fromDayKey,
  startOfWeek,
  weekOrder,
} from '../calendar/dates'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { YearReview } from '../review/YearReview'
import { keptLists } from '../streaks/streaks'
import { isActiveOn, isRestDay } from './checklist'
import { ChecklistYear } from './ChecklistYear'
import { dayShare, fullness } from './stats'

interface Props {
  checklists: Checklist[]
  checks: DayChecks[]
  blocks: TimeBlock[]
  today: string
  /** The day shown in Day, whose month opens first. */
  day: string
  /** Opens a day in Day. */
  onPickDay: (day: string) => void
  /** Whether to go straight to the year, and that it was done. */
  yearAsked?: boolean
  onYearShown?: () => void
}

/**
 * The month as a grid of days, each shaded by how much of that day's lists
 * and time blocks was done, with its year under it and what that came to. Pressing a day opens it in Day. With a keyboard the grid is a
 * single stop on one day, which the arrows, Home, End, Page Up and Page Down
 * move, into the next or last month too.
 */
export function ChecklistMonth({
  checklists,
  checks,
  blocks,
  today,
  day,
  onPickDay,
  yearAsked,
  onYearShown,
}: Props) {
  const [month, setMonth] = useState(() => {
    const d = fromDayKey(day)
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  // The time blocks that keep a streak count along, as they do in the week.
  const lists = useMemo(
    () => [...checklists, ...keptLists(blocks, today)],
    [checklists, blocks, today],
  )
  const first = startOfWeek(month)
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0)
  const weeks = Math.ceil(
    (Math.round((last.getTime() - first.getTime()) / 86_400_000) + 1) / 7,
  )
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i))
  /** Whether any list running on `key` has it as a day off. */
  const dayOff = (key: string) =>
    checklists.some(
      (list) =>
        list.kind !== 'goal' &&
        isActiveOn(list, key, blocks) &&
        isRestDay(checks, list.id, key),
    )
  const anyDayOff = days.some(
    (d) => d.getMonth() === month.getMonth() && dayOff(dayKey(d)),
  )
  const step = (by: number) =>
    setMonth((m) => new Date(m.getFullYear(), m.getMonth() + by, 1))
  const name = month.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  })

  // The day in the tab order: the one last moved to, or else the day shown
  // or the 1st, whichever is in this month.
  const [focused, setFocused] = useState(day)
  const inThisMonth = (key: string) => {
    const d = fromDayKey(key)
    return (
      d.getMonth() === month.getMonth() &&
      d.getFullYear() === month.getFullYear()
    )
  }
  const current = inThisMonth(focused) ? focused : dayKey(month)
  const card = useRef<HTMLElement>(null)
  const yearCard = useRef<HTMLElement>(null)
  const yearShown = useEffectEvent(() => onYearShown?.())
  useEffect(() => {
    if (!yearAsked) return
    yearCard.current?.scrollIntoView()
    yearShown()
  }, [yearAsked])
  const grid = useRef<HTMLDivElement>(null)
  const moved = useRef(false)
  useEffect(() => {
    if (!moved.current) return
    moved.current = false
    grid.current
      ?.querySelector<HTMLButtonElement>(`[data-day="${current}"]`)
      ?.focus()
  })
  const onKeyDown = (e: KeyboardEvent) => {
    const target = dayForKey(e.key, fromDayKey(current))
    if (!target || !(e.target as Element).matches('.heat-day')) return
    e.preventDefault()
    moved.current = true
    setMonth(new Date(target.getFullYear(), target.getMonth(), 1))
    setFocused(dayKey(target))
  }

  return (
    <>
      <section className="card checklist" aria-label={name} ref={card}>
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

        <div className="heat-grid" ref={grid} onKeyDown={onKeyDown}>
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
            const share = dayShare(lists, checks, blocks, key, today)
            const { done } = share
            // Today is as full as it is done, out of all that is on it.
            const counted = share.counted + share.open
            const shade = fullness(done, counted)
            const off = dayOff(key)
            const label = date.toLocaleDateString(undefined, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })
            return (
              <button
                key={key}
                className={`heat-day heat-${shade}${off ? ' day-off' : ''}${key === today ? ' today' : ''}`}
                title={
                  [counted && `${done} of ${counted} done`, off && 'day off']
                    .filter(Boolean)
                    .join(', ') || undefined
                }
                data-day={key}
                tabIndex={key === current ? 0 : -1}
                onClick={() => onPickDay(key)}
              >
                <span aria-hidden>{date.getDate()}</span>
                <span className="visually-hidden">
                  {label}
                  {counted ? `, ${done} of ${counted} done` : ''}
                  {off ? ', day off' : ''}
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
        {anyDayOff && (
          <p className="heat-legend" aria-hidden>
            <span className="heat-day day-off" />
            <span>Day off</span>
          </p>
        )}
      </section>
      <ChecklistYear
        ref={yearCard}
        lists={lists}
        checks={checks}
        blocks={blocks}
        today={today}
        month={month}
        onMonth={(to) => {
          setMonth(to)
          if (to.getFullYear() === month.getFullYear()) {
            card.current?.scrollIntoView({ block: 'nearest' })
          }
        }}
      />
      <YearReview
        checklists={checklists}
        checks={checks}
        blocks={blocks}
        year={month.getFullYear()}
        today={today}
      />
    </>
  )
}
