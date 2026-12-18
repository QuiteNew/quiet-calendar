import { fromDayKey } from '../calendar/dates'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { EVERY_DAY } from './checklist'
import { listStats, type DayResult } from './stats'

interface Props {
  checklists: Checklist[]
  checks: DayChecks[]
  blocks: TimeBlock[]
  today: string
}

const SPAN = 30

const LABELS: Record<Exclude<DayResult, null>, string> = {
  done: 'done',
  missed: 'missed',
  open: 'not done yet',
}

const longDate = (day: string) =>
  fromDayKey(day).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })

/** How a list that is ticked each day went, item by item. */
function DailyStats({
  list,
  ...rest
}: Omit<Props, 'checklists'> & { list: Checklist }) {
  const stats = listStats(list, rest.checks, rest.blocks, rest.today, SPAN)
  const done = stats.reduce((n, x) => n + x.done, 0)
  const counted = stats.reduce((n, x) => n + x.counted, 0)
  return (
    <section className="card checklist" aria-label={list.title}>
      <h2>{list.title}</h2>
      <p className="checklist-meta">
        {counted === 0
          ? 'Nothing to count yet'
          : `${Math.round((done / counted) * 100)}% done in the last ${SPAN} days`}
      </p>
      <ul className="stats-items">
        {stats.map((s) => (
          <li key={s.item.id}>
            <div className="stats-line">
              <span className="check-title">{s.item.title}</span>
              <span className="stats-numbers">
                Streak {s.streak}, best {s.best}
                {s.counted > 0 && `, ${s.done} of ${s.counted} days`}
              </span>
            </div>
            {/* The last 30 days, oldest first. The numbers beside it say the
                same for screen readers. */}
            <div className="stats-strip" aria-hidden>
              {s.days.map(({ day, result }) => (
                <span
                  key={day}
                  className={`stats-day ${result ?? 'off'}`}
                  title={
                    result
                      ? `${longDate(day)}: ${LABELS[result]}`
                      : `${longDate(day)}: not on the list`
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
 * item's streak, best run and last 30 days; for goals, each step.
 */
export function ChecklistStats({ checklists, ...rest }: Props) {
  const lists = [
    ...checklists.filter((x) => x.id === EVERY_DAY),
    ...checklists.filter((x) => x.id !== EVERY_DAY),
  ].filter((x) => x.items.length > 0)
  if (lists.length === 0) {
    return (
      <p className="list-empty">
        Statistics show here once a checklist has something on it.
      </p>
    )
  }
  return (
    <>
      {lists.map((list) =>
        list.kind === 'goal' ? (
          <GoalStats key={list.id} list={list} today={rest.today} />
        ) : (
          <DailyStats key={list.id} list={list} {...rest} />
        ),
      )}
    </>
  )
}
