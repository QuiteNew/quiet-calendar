import { useMemo } from 'react'
import { fromDayKey, weekdayOf } from '../calendar/dates'
import { formatDuration } from '../calendar/day'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { squareOf, timesHappened } from '../checklists/avoid'
import { DaySquare } from '../checklists/DaySquare'
import { longDate, weekdayName } from '../checklists/dayNames'
import { hueOf } from '../checklists/habitColours'
import { percentOf, type ItemStats } from '../checklists/stats'
import { WeekdayBars } from '../checklists/WeekdayBars'
import { Icon } from '../Icon'
import { weekReview, type DayNotes, type Week } from './week'

const weekday = (day: string) => weekdayOf(fromDayKey(day))

/** How a number, of percent unless `say` says so, compares to the week before. */
function compared(
  now: number,
  then: number | undefined,
  say = (x: number) => `${x}%`,
): string {
  if (then === undefined) return ''
  return now === then
    ? ', the same as the week before'
    : `, ${then < now ? 'up' : 'down'} from ${say(then)} the week before`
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

/** "happened twice" as "Happened twice". */
const capital = (text: string) => text[0].toUpperCase() + text.slice(1)

/** The names of the days over their squares. */
function WeekHead({
  id,
  title,
  days,
}: {
  id: string
  title: string
  days: Week['days']
}) {
  return (
    <header className="week-head">
      <h2 id={id}>{title}</h2>
      <div className="week-strip" aria-hidden>
        {days.map((x) => (
          <span key={x.day}>{weekdayName(weekday(x.day), 'short')}</span>
        ))}
      </div>
    </header>
  )
}

/** What was written down about a day: its line and its top 3. */
function DayNote({ day, line, top }: DayNotes) {
  return (
    <li>
      <span className="past-line-day">{longDate(day)}</span>
      <div className="week-note">
        {line && <p>{line}</p>}
        {top.length > 0 && (
          <ul aria-label="Top 3">
            {top.map((x) => (
              <li key={x.id} data-done={x.done || undefined}>
                <Icon name={x.done ? 'check' : 'minus'} />
                <span>
                  {x.text}
                  <span className="visually-hidden">
                    {x.done ? ', done' : ', not done'}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  )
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
  const { days, total, before, groups, steps, notes, energy, focus } = week
  if (days[0].day > today) {
    return <p className="list-empty">This week is still to come.</p>
  }
  const current = days[6].day >= today
  return (
    <>
      <div className="week-sums">
        <section className="card checklist" aria-label="How the week went">
          {total.counted > 0 ? (
            <>
              <h2>{percentOf(total)}% done</h2>
              <p className="checklist-meta">
                {total.done} of {total.counted}
                {current && ' so far'}
                {compared(percentOf(total), before && percentOf(before))}
              </p>
            </>
          ) : (
            <p className="card-note">
              {current
                ? 'Nothing to count yet.'
                : 'Nothing to count this week.'}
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

        {energy && (
          <section className="card checklist" aria-labelledby="week-energy">
            <h2 id="week-energy">Energy</h2>
            <p className="checklist-meta">
              {energy.average}% on average
              {compared(energy.average, energy.before)}
            </p>
            <div className="weekday-shares">
              <WeekdayBars
                shares={energy.levels.map((level, i) => ({
                  weekday: weekday(days[i].day),
                  done: level ?? 0,
                  counted: level === undefined ? 0 : 100,
                }))}
              />
            </div>
          </section>
        )}

        {focus && (
          <section className="card checklist" aria-labelledby="week-focus">
            <h2 id="week-focus">Minutes focused</h2>
            <p className="checklist-meta">
              {formatDuration(focus.total)}
              {current && ' so far'}
              {compared(focus.total, focus.before, formatDuration)}
            </p>
            <div className="weekday-shares">
              <WeekdayBars
                shares={focus.minutes.map((minutes, i) => ({
                  weekday: weekday(days[i].day),
                  done: minutes,
                  counted: minutes > 0 ? Math.max(...focus.minutes) : 0,
                }))}
                say={(x) => String(x.done)}
                unit="minutes"
              />
            </div>
          </section>
        )}
      </div>

      {notes.length > 0 && (
        <section className="card checklist" aria-labelledby="week-days">
          <h2 id="week-days">Day by day</h2>
          <ul className="past-lines">
            {notes.map((x) => (
              <DayNote key={x.day} {...x} />
            ))}
          </ul>
        </section>
      )}

      {groups.map((group) => (
        <section
          key={group.id}
          className="card checklist"
          aria-labelledby={`week-${group.id}`}
        >
          <WeekHead id={`week-${group.id}`} title={group.title} days={days} />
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

      {week.rewards.length > 0 && (
        <section className="card checklist" aria-labelledby="week-rewards">
          <h2 id="week-rewards">Rewards taken</h2>
          <ul className="stats-items">
            {week.rewards.map((x) => (
              <li key={x.id} className="stats-line">
                <span className="check-title">{x.text}</span>
                <span className="stats-numbers">
                  {x.title}, {longDate(x.day)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {week.avoided.length > 0 && (
        <section className="card checklist" aria-labelledby="week-avoided">
          <WeekHead id="week-avoided" title="Days since" days={days} />
          <ul className="stats-items week-items">
            {week.avoided.map((x) => (
              <li key={x.id}>
                <span className="check-title">{x.title}</span>
                <span className="stats-numbers">
                  {capital(
                    timesHappened(x.days.filter((d) => d.happened).length),
                  )}
                </span>
                <div className="week-strip" aria-hidden>
                  {x.days.map((d) => (
                    <DaySquare key={d.day} {...squareOf(d)} />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
