import { useMemo } from 'react'
import { formatDuration } from '../calendar/day'
import type { DayChecks } from '../calendar/types'
import { DayChart } from '../checklists/DayChart'
import { focusStats } from './log'

/** How long was focused lately, day by day. */
export function FocusStatistics({
  checks,
  today,
  span,
}: {
  checks: DayChecks[]
  today: string
  span: number
}) {
  const { days, total, on, before } = useMemo(
    () => focusStats(checks, today, span),
    [checks, today, span],
  )
  return (
    <section className="card checklist" aria-label="Focus">
      <h2>Focus</h2>
      <p className="checklist-meta">
        {total === 0
          ? `None in the last ${span} days`
          : `${formatDuration(total)} on ${on} of the last ${span} days`}
        {before !== undefined &&
          (before === total
            ? `, as long as the ${span} days before`
            : `, ${before < total ? 'up' : 'down'} from ${formatDuration(before)} the ${span} days before`)}
      </p>
      {total > 0 && (
        <DayChart
          bars={days.map(({ day, minutes }) => ({
            day,
            amount: minutes,
            look: minutes > 0 ? 'done' : 'off',
          }))}
          most={Math.max(...days.map((x) => x.minutes))}
          say={({ amount }) => (amount > 0 ? formatDuration(amount) : 'none')}
        />
      )}
    </section>
  )
}
