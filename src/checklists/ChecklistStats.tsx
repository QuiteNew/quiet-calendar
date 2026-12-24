import { useMemo, useState } from 'react'
import { weekOrder } from '../calendar/dates'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { inOrder } from './checklist'
import { hueOf } from './habitColours'
import {
  listStats,
  shareBefore,
  weekdayShares,
  type DayResult,
  type WeekdayShare,
} from './stats'

interface Props {
  checklists: Checklist[]
  checks: DayChecks[]
  blocks: TimeBlock[]
  today: string
}

/** The periods the statistics can cover, in days. */
const SPANS = [7, 30, 90] as const
type Span = (typeof SPANS)[number]

const LABELS: Record<Exclude<DayResult, null>, string> = {
  done: 'done',
  missed: 'missed',
  open: 'not done yet',
}

/*
 * Formatters made once: one per call, for every day of every item, took a
 * third of a second each time the view was drawn. A day is a date, not a
 * moment, so they write it as a date in UTC, the same in any time zone.
 */
const inUtc = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' })
const dayFormat = inUtc({ weekday: 'short', day: 'numeric', month: 'short' })
const weekdayFormats = {
  short: inUtc({ weekday: 'short' }),
  long: inUtc({ weekday: 'long' }),
}

const longDate = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return dayFormat.format(Date.UTC(y, m - 1, d))
}

// 1 January 2024 was a Monday, so weekday `d` is the (1 + d)th.
const weekdayName = (d: number, weekday: 'short' | 'long') =>
  weekdayFormats[weekday].format(Date.UTC(2024, 0, 1 + d))

/** 6, or 6.4: an average with one decimal where it has any. */
const average = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 1 })

const percent = (s: WeekdayShare) => Math.round((s.done / s.counted) * 100)

/**
 * How often a list was done on each weekday, as a bar per day with its share
 * written above it, and the day it is missed most. Left out until at least
 * two weekdays have something to count.
 */
function WeekdayBars({ shares }: { shares: WeekdayShare[] }) {
  const shown = weekOrder().map((d) => shares[d])
  const counted = shown.filter((s) => s.counted > 0)
  if (counted.length < 2) return null
  const worst = [...counted].sort((a, b) => percent(a) - percent(b))[0]
  const best = Math.max(...counted.map(percent))
  return (
    <div className="weekday-shares">
      <ul className="weekday-bars">
        {shown.map((s) => (
          <li key={s.weekday}>
            <span className="visually-hidden">
              {weekdayName(s.weekday, 'long')}:{' '}
            </span>
            <span className="weekday-value">
              {s.counted > 0 ? `${percent(s)}%` : '–'}
            </span>
            <span className="weekday-bar" aria-hidden>
              {s.counted > 0 && (
                <span style={{ height: `${Math.max(percent(s), 2)}%` }} />
              )}
            </span>
            <span className="weekday-name" aria-hidden>
              {weekdayName(s.weekday, 'short')}
            </span>
          </li>
        ))}
      </ul>
      {percent(worst) < best && (
        <p className="stats-numbers">
          Missed most on {weekdayName(worst.weekday, 'long')}s, done{' '}
          {percent(worst)}% of the time.
        </p>
      )}
    </div>
  )
}

/** How a list that is ticked each day went, item by item. */
function DailyStats({
  list,
  span,
  ...rest
}: Omit<Props, 'checklists'> & { list: Checklist; span: Span }) {
  const { checks, blocks, today } = rest
  // Worked out again only when the ticks, blocks or day change: the app
  // redraws on its own, for one at each sync, and years of ticks take time.
  const stats = useMemo(
    () => listStats(list, checks, blocks, today, span),
    [list, checks, blocks, today, span],
  )
  const share = useMemo(
    () => shareBefore(list, checks, blocks, today, span),
    [list, checks, blocks, today, span],
  )
  const done = stats.reduce((n, x) => n + x.done, 0)
  const counted = stats.reduce((n, x) => n + x.counted, 0)
  const now = Math.round((done / counted) * 100)
  const before = share === null ? null : Math.round(share * 100)
  return (
    <section className="card checklist" aria-label={list.title}>
      <h2>{list.title}</h2>
      <p className="checklist-meta">
        {counted === 0
          ? 'Nothing to count yet'
          : `${now}% done in the last ${span} days${
              before === null
                ? ''
                : before === now
                  ? `, the same as the ${span} days before`
                  : `, ${before < now ? 'up' : 'down'} from ${before}% the ${span} days before`
            }`}
      </p>
      <WeekdayBars shares={weekdayShares(stats)} />
      <ul className="stats-items">
        {stats.map((s) => (
          <li key={s.item.id} data-hue={hueOf(s.item)}>
            <div className="stats-line">
              <span className="check-title">{s.item.title}</span>
              <span className="stats-numbers">
                Streak {s.streak}, best {s.best}
                {s.counted > 0 && `, ${s.done} of ${s.counted} days`}
                {s.average !== undefined &&
                  `, average ${average(s.average)} of ${s.item.track!.goal} ${s.item.track!.unit ?? ''}`}
              </span>
            </div>
            {/* The days of the period, oldest first, at most 30 to a row.
                The numbers beside it say the same for screen readers. */}
            <div
              className="stats-strip"
              aria-hidden
              style={{
                gridTemplateColumns: `repeat(${Math.min(span, 30)}, minmax(0, 0.75rem))`,
              }}
            >
              {s.days.map(({ day, result, share }) => (
                <span
                  key={day}
                  className={`stats-day ${result ?? 'off'}`}
                  // Filled as far as a counted habit got that day.
                  style={
                    share
                      ? {
                          background: `linear-gradient(to top, color-mix(in srgb, var(--accent) 55%, transparent) ${share * 100}%, transparent 0)`,
                        }
                      : undefined
                  }
                  title={
                    result
                      ? `${longDate(day)}: ${LABELS[result]}`
                      : `${longDate(day)}: not counted`
                  }
                />
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** How far a goal has got: each step, and the day it was done. */
function GoalStats({ list, today }: { list: Checklist; today: string }) {
  const steps = list.items.filter((x) => !x.until)
  const done = steps.filter((x) => x.doneOn)
  return (
    <section className="card checklist" aria-label={list.title}>
      <h2>{list.title}</h2>
      <p className="checklist-meta">
        {done.length} of {steps.length} steps done
        {list.to! < today
          ? `, ended ${longDate(list.to!)}`
          : `, due ${longDate(list.to!)}`}
      </p>
      <ul className="stats-items">
        {steps.map((step) => (
          <li key={step.id} className="stats-line">
            <span className="check-title">{step.title}</span>
            <span className="stats-numbers">
              {step.doneOn ? `Done ${longDate(step.doneOn)}` : 'Not done yet'}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Every checklist with something on it: for lists ticked each day, each
 * item's streak, best run and how the last 7, 30 or 90 days went; for goals,
 * each step.
 */
export function ChecklistStats({ checklists, ...rest }: Props) {
  const [span, setSpan] = useState<Span>(30)
  const lists = inOrder(checklists).filter((x) => x.items.length > 0)
  if (lists.length === 0) {
    return (
      <p className="list-empty">
        Statistics show here once a checklist has something on it.
      </p>
    )
  }
  return (
    <>
      <fieldset className="segmented stats-span">
        <legend className="visually-hidden">Period</legend>
        {SPANS.map((days) => (
          <label key={days}>
            <input
              type="radio"
              name="stats-span"
              checked={span === days}
              onChange={() => setSpan(days)}
            />
            {days} days
          </label>
        ))}
      </fieldset>
      {lists.map((list) =>
        list.kind === 'goal' ? (
          <GoalStats key={list.id} list={list} today={rest.today} />
        ) : (
          <DailyStats key={list.id} list={list} span={span} {...rest} />
        ),
      )}
    </>
  )
}
