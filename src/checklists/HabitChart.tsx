import { useState, type PointerEvent } from 'react'
import type { DayChecks } from '../calendar/types'
import { notedOn } from './checklist'
import { longDate } from './dayNames'
import type { ItemStats } from './stats'

/**
 * How much of a counted habit was done each day, as a bar a day up to the
 * line of its goal. Pointing at a day, or touching it, says how much it was.
 * The numbers beside it say the same in short for screen readers.
 */
export function HabitChart({
  stats: { item, days },
  checks,
}: {
  stats: ItemStats
  checks: DayChecks[]
}) {
  /** The day pointed at, by its place. */
  const [at, setAt] = useState<number | null>(null)
  const { goal, unit } = item.track!
  const bars = days.map((x) => ({ ...x, amount: notedOn(checks, item, x.day) }))
  // More than the goal of now was done if it was higher before.
  const most = bars.reduce((a, x) => Math.max(a, x.amount), goal)
  const shown = at === null ? undefined : bars[at]

  function point(e: PointerEvent<HTMLDivElement>) {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    const i = Math.floor(((e.clientX - left) / width) * bars.length)
    setAt(Math.min(Math.max(i, 0), bars.length - 1))
  }

  return (
    <div className="habit-chart" aria-hidden>
      <div className="chart-plot">
        <div
          className="chart-bars"
          style={{ columnGap: bars.length > 30 ? 1 : 2 }}
          onPointerDown={point}
          onPointerMove={point}
          onPointerLeave={() => setAt(null)}
        >
          {bars.map((x, i) => (
            <span
              key={x.day}
              className={`chart-day ${x.result ?? 'off'}`}
              data-at={i === at || undefined}
            >
              {x.amount > 0 && (
                <span style={{ height: `${(x.amount / most) * 100}%` }} />
              )}
            </span>
          ))}
        </div>
        <span
          className="chart-goal"
          style={{ bottom: `${(goal / most) * 100}%` }}
        >
          <span>{goal}</span>
        </span>
      </div>
      <div className="chart-foot">
        {shown ? (
          <span className="chart-said">
            {longDate(shown.day)}:{' '}
            {shown.result || shown.amount > 0
              ? `${shown.amount} of ${goal}${unit ? ` ${unit}` : ''}`
              : 'not counted'}
          </span>
        ) : (
          <>
            <span>{longDate(days[0].day)}</span>
            <span>Today</span>
          </>
        )}
      </div>
    </div>
  )
}
