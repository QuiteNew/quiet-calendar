import { useMemo, type ReactNode } from 'react'
import { formatDuration } from '../calendar/day'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { timesHappened } from '../checklists/avoid'
import { longDate } from '../checklists/dayNames'
import { hueOf } from '../colours'
import { yearReview } from './year'

const onDays = (n: number) => `on ${n} ${n === 1 ? 'day' : 'days'}`

/** A card with one line for each thing, or none without any. */
function Lines({
  title,
  rows,
}: {
  title: string
  rows: { id: string; name: ReactNode; about: string; hue?: string }[]
}) {
  if (rows.length === 0) return null
  return (
    <section className="card checklist" aria-label={title}>
      <h2>{title}</h2>
      <ul className="stats-items">
        {rows.map((x) => (
          <li key={x.id} className="stats-line" data-hue={x.hue}>
            <span className="check-title">{x.name}</span>
            <span className="stats-numbers">{x.about}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** What a year came to, under its days. */
export function YearReview({
  checklists,
  checks,
  blocks,
  year,
  today,
}: {
  checklists: Checklist[]
  checks: DayChecks[]
  blocks: TimeBlock[]
  year: number
  today: string
}) {
  const { streaks, goals, rewards, avoided, focus, energy, lines } = useMemo(
    () => yearReview(checklists, checks, blocks, year, today),
    [checklists, checks, blocks, year, today],
  )
  return (
    <div className="year-cards">
      <Lines
        title="Longest streaks"
        rows={streaks.map(({ item, run }) => ({
          id: item.id,
          name: item.title,
          about: `${run} in a row`,
          hue: hueOf(item),
        }))}
      />
      <Lines
        title="Goals reached"
        rows={goals.map((x) => ({
          id: x.id,
          name: x.title,
          about: longDate(x.day),
        }))}
      />
      <Lines
        title="Rewards taken"
        rows={rewards.map((x) => ({
          id: x.id,
          name: x.text,
          about: `${x.title}, ${longDate(x.day)}`,
        }))}
      />
      <Lines
        title="In numbers"
        rows={[
          ...(focus
            ? [
                {
                  id: 'focus',
                  name: 'Time focused',
                  about: `${formatDuration(focus.minutes)} ${onDays(focus.days)}`,
                },
              ]
            : []),
          ...(energy === undefined
            ? []
            : [
                {
                  id: 'energy',
                  name: 'Energy',
                  about: `${energy}% on average`,
                },
              ]),
          ...(lines > 0
            ? [{ id: 'lines', name: 'A line written', about: onDays(lines) }]
            : []),
        ]}
      />
      <Lines
        title="Things to avoid"
        rows={avoided.map((x) => ({
          id: x.id,
          name: x.title,
          about: timesHappened(x.times),
        }))}
      />
    </div>
  )
}
