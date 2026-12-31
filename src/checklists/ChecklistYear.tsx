import { useMemo, type Ref } from 'react'
import { dayOfWeek, fromDayKey } from '../calendar/dates'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { Icon } from '../Icon'
import { yearShares } from '../review/year'
import { percentOf } from './stats'

interface Props {
  ref?: Ref<HTMLElement>
  /** Everything ticked each day. */
  lists: Checklist[]
  checks: DayChecks[]
  blocks: TimeBlock[]
  today: string
  /** The month shown above, whose year this is. */
  month: Date
  /** Shows another month above. */
  onMonth: (month: Date) => void
}

/**
 * The whole year as twelve small months, their days shaded as in the month
 * above, which pressing one of them opens there.
 */
export function ChecklistYear({
  ref,
  lists,
  checks,
  blocks,
  today,
  month,
  onMonth,
}: Props) {
  const year = month.getFullYear()
  const { months, total, whole } = useMemo(
    () => yearShares(lists, checks, blocks, year, today),
    [lists, checks, blocks, year, today],
  )
  const step = (by: number) => onMonth(new Date(year + by, month.getMonth(), 1))
  return (
    <section
      className="card checklist"
      aria-label={`The year ${year}`}
      ref={ref}
    >
      <header className="checklist-head heat-head">
        <button
          className="icon-button check-remove"
          aria-label="Previous year"
          onClick={() => step(-1)}
        >
          <Icon name="left" />
        </button>
        <h2>{year}</h2>
        <button
          className="icon-button check-remove"
          aria-label="Next year"
          onClick={() => step(1)}
        >
          <Icon name="right" />
        </button>
      </header>
      <p className="checklist-meta year-sum">
        {total.counted > 0
          ? `${percentOf(total)}% done, all of it on ${whole} ${whole === 1 ? 'day' : 'days'}`
          : 'Nothing to count this year.'}
      </p>
      <div className="year-months">
        {months.map((x, i) => {
          const first = fromDayKey(x.days[0].day)
          return (
            <button
              key={i}
              className="year-month"
              aria-current={i === month.getMonth() ? 'date' : undefined}
              onClick={() => onMonth(first)}
            >
              <span aria-hidden>
                {first.toLocaleDateString(undefined, { month: 'short' })}
              </span>
              <span className="visually-hidden">
                {first.toLocaleDateString(undefined, { month: 'long' })}
                {x.counted > 0 && `, ${percentOf(x)}% done`}
              </span>
              <span className="year-days" aria-hidden>
                {x.days.map(({ day, full }, n) => (
                  <span
                    key={day}
                    className={`heat-day heat-${full}${day === today ? ' today' : ''}`}
                    style={
                      n === 0
                        ? { gridColumnStart: dayOfWeek(first) + 1 }
                        : undefined
                    }
                  />
                ))}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
