import { Icon } from '../Icon'
import { fromDayKey } from '../calendar/dates'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { listsToTick } from './checklist'
import { MISSED_SPAN, missedDays, overdueGoals } from './stats'

interface Props {
  checklists: Checklist[]
  checks: DayChecks[]
  blocks: TimeBlock[]
  today: string
  /** Ticks an item on a past day, for something done but not ticked. */
  onTick: (list: string, day: string, item: string) => void
}

const longDate = (day: string) =>
  fromDayKey(day).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

/**
 * What was left unticked in the last week, day by day, and goals past their
 * deadline. Something done but not ticked can be ticked here, and goes.
 */
export function ChecklistMissed({ onTick, ...rest }: Props) {
  const days = missedDays(
    rest.checklists,
    rest.checks,
    rest.blocks,
    rest.today,
    MISSED_SPAN,
  )
  const overdue = overdueGoals(rest.checklists, rest.today)
  // The list's name only helps when there is more than one list.
  const named =
    listsToTick(rest.checklists).filter((x) => x.items.length > 0).length > 1

  if (days.length === 0 && overdue.length === 0) {
    return (
      <p className="list-empty">
        Nothing missed in the last {MISSED_SPAN} days, and no goal is overdue.
      </p>
    )
  }

  return (
    <>
      {days.length > 0 && (
        <p className="card-note missed-note">
          Did one of these but forgot to tick it? Tick it here and it goes.
        </p>
      )}
      {overdue.length > 0 && (
        <section className="card checklist" aria-labelledby="missed-goals">
          <h2 id="missed-goals">Overdue goals</h2>
          <ul className="stats-items">
            {overdue.map((goal) => {
              const left = goal.items.filter((x) => !x.until && !x.doneOn)
              return (
                <li key={goal.id} className="stats-line">
                  <span className="check-title">{goal.title}</span>
                  <span className="stats-numbers">
                    Due {longDate(goal.to!)},{' '}
                    {left.length === 1 ? '1 step' : `${left.length} steps`} left
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {days.map(({ day, missed }) => (
        <section
          key={day}
          className="card checklist"
          aria-labelledby={`missed-${day}`}
        >
          <h2 id={`missed-${day}`}>{longDate(day)}</h2>
          <ul className="checklist-items">
            {missed.map(({ list, item }) => (
              <li key={`${list.id}-${item.id}`}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={false}
                    onChange={() => onTick(list.id, day, item.id)}
                  />
                  <span className="check-box" aria-hidden>
                    <Icon name="check" />
                  </span>
                  <span className="check-title">
                    {item.title}
                    {named && (
                      <span className="missed-list"> {list.title}</span>
                    )}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}
