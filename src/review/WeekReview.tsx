import { useMemo } from 'react'
import { fromDayKey, weekdayOf } from '../calendar/dates'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { DaySquare } from '../checklists/DaySquare'
import { longDate, weekdayName } from '../checklists/dayNames'
import { hueOf } from '../checklists/habitColours'
import { percentOf, type ItemStats } from '../checklists/stats'
import { WeekdayBars } from '../checklists/WeekdayBars'
import { weekReview, type Week } from './week'

const weekday = (day: string) => weekdayOf(fromDayKey(day))

/** How the share done compares to the week before. */
function compared({ total, before }: Week): string {
  if (!before) return ''
  const [now, then] = [percentOf(total), percentOf(before)]
  return now === then
    ? ', the same as the week before'
    : `, ${then < now ? 'up' : 'down'} from ${then}% the week before`
}

/** "5 of 7 days, 6.4 of 8 glasses on average, 12 in a row" */
function inWords({ item, done, counted, average, streak }: ItemStats): string {
  const { goal, unit } = item.track ?? {}
  return [
    counted > 0
      ? `${done} of ${counted} ${counted === 1 ? 'day' : 'days'}`
      : 'Not done yet',
    average !== undefined &&
      `${average.toLocaleString(undefined, { maximumFractionDigits: 1 })} of ${goal}${unit ? ` ${unit}` : ''} on average`,
    streak > 1 && item.streak !== false && `${streak} in a row`,
  ]
    .filter(Boolean)
    .join(', ')
}

/** The week that the day shown is in, to look back on. */
export function WeekReview({
  day,
  today,
  checklists,
  checks,
  blocks,
}: {
  day: string
  today: string
  checklists: Checklist[]
  checks: DayChecks[]
  blocks: TimeBlock[]
}) {
  const week = useMemo(
    () => weekReview(checklists, checks, blocks, day, today),
    [checklists, checks, blocks, day, today],
  )
  const { days, total, groups, steps } = week
  if (days[0].day > today) {
    return <p className="list-empty">This week is still to come.</p>
  }
  const current = days[6].day >= today
  return (
    <>
      <section className="card checklist" aria-label="How the week went">
        {total.counted > 0 ? (
          <>
            <h2>{percentOf(total)}% done</h2>
            <p className="checklist-meta">
              {total.done} of {total.counted}
              {current && ' so far'}
              {compared(week)}
            </p>
          </>
        ) : (
          <p className="card-note">
            {current ? 'Nothing to count yet.' : 'Nothing to count this week.'}
          </p>
        )}
        {days.some((x) => x.counted > 0) && (
          <div className="weekday-shares">
            <WeekdayBars
              shares={days.map((x) => ({ ...x, weekday: weekday(x.day) }))}
            />
          </div>
        )}
      </section>

      {groups.map((group) => (
        <section
          key={group.id}
          className="card checklist"
          aria-labelledby={`week-${group.id}`}
        >
          <header className="week-head">
            <h2 id={`week-${group.id}`}>{group.title}</h2>
            <div className="week-strip" aria-hidden>
              {days.map((x) => (
                <span key={x.day}>{weekdayName(weekday(x.day), 'short')}</span>
              ))}
            </div>
          </header>
          <ul className="stats-items week-items">
            {group.items.map((x) => (
              <li key={x.item.id} data-hue={hueOf(x.item)}>
                <span className="check-title">{x.item.title}</span>
                <span className="stats-numbers">{inWords(x)}</span>
                {/* The numbers say the same for screen readers. */}
                <div className="week-strip" aria-hidden>
                  {x.days.map((d) => (
                    <DaySquare key={d.day} {...d} />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {steps.length > 0 && (
        <section className="card checklist" aria-labelledby="week-steps">
          <h2 id="week-steps">Steps done</h2>
          <ul className="stats-items">
            {steps.map((x) => (
              <li key={x.id} className="stats-line">
                <span className="check-title">{x.title}</span>
                <span className="stats-numbers">
                  {x.goal}, {longDate(x.day)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
