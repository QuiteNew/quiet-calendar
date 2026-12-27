import { useMemo } from 'react'
import type { DayChecks } from '../calendar/types'
import { DayChart } from '../checklists/DayChart'
import { weekdayName } from '../checklists/dayNames'
import { energyStats, powerOf } from './energy'

/** How the day's energy went lately, day by day. */
export function EnergyStatistics({
  checks,
  today,
  span,
}: {
  checks: DayChecks[]
  today: string
  span: number
}) {
  const { days, set, average, before, lowest } = useMemo(
    () => energyStats(checks, today, span),
    [checks, today, span],
  )
  return (
    <section className="card checklist" aria-label="Energy">
      <h2>Energy</h2>
      <p className="checklist-meta">
        {average === undefined
          ? `Not set in the last ${span} days`
          : `${average}% on average, set on ${set} of the last ${span} days${
              before === undefined
                ? ''
                : before === average
                  ? `, the same as the ${span} days before`
                  : `, ${before < average ? 'up' : 'down'} from ${before}% the ${span} days before`
            }`}
      </p>
      {average !== undefined && (
        <DayChart
          bars={days.map(({ day, level }) => ({
            day,
            amount: level ?? 0,
            look:
              level === undefined
                ? 'off'
                : powerOf(level) === 'full'
                  ? 'done'
                  : 'missed',
          }))}
          most={100}
          line={{ at: average, label: `${average}%` }}
          say={({ amount }) => (amount > 0 ? `${amount}%` : 'not set')}
        />
      )}
      {lowest && (
        <p className="stats-numbers">
          Lowest on {weekdayName(lowest.weekday, 'long')}s, {lowest.average}% on
          average.
        </p>
      )}
    </section>
  )
}
