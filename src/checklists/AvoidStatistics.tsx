import { addDays, dayKey, fromDayKey } from '../calendar/dates'
import type { Checklist, DayChecks } from '../calendar/types'
import { avoidedDays, daysSince, squareOf, timesHappened } from './avoid'
import { isListed } from './checklist'
import { DaySquare } from './DaySquare'

/** How often each thing to avoid happened lately, and the best it has been. */
export function AvoidStatistics({
  list,
  checks,
  today,
  span,
}: {
  list: Checklist
  checks: DayChecks[]
  today: string
  span: number
}) {
  const first = dayKey(addDays(fromDayKey(today), 1 - span))
  return (
    <section className="card checklist" aria-label="Days since">
      <h2>Days since</h2>
      <ul className="stats-items">
        {list.items
          .filter((x) => isListed(x, today))
          .map((item) => {
            const { days, best } = daysSince(checks, item, today)
            const recent = avoidedDays(checks, item, first, today)
            const happened = recent.filter((x) => x.happened).length
            return (
              <li key={item.id}>
                <div className="stats-line">
                  <span className="check-title">{item.title}</span>
                  <span className="stats-numbers">
                    {days} {days === 1 ? 'day' : 'days'}, best {best},{' '}
                    {timesHappened(happened)} in the last {span} days
                  </span>
                </div>
                <div
                  className="stats-strip"
                  aria-hidden
                  style={{
                    gridTemplateColumns: `repeat(${Math.min(span, 30)}, minmax(0, 0.75rem))`,
                  }}
                >
                  {recent.map((x) => (
                    <DaySquare key={x.day} {...squareOf(x)} />
                  ))}
                </div>
              </li>
            )
          })}
      </ul>
    </section>
  )
}
