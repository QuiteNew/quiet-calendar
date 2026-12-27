import type { DayChecks } from '../calendar/types'
import { notedOn } from './checklist'
import { DayChart } from './DayChart'
import type { ItemStats } from './stats'

/** How much of a counted habit was done each day, up to its goal's line. */
export function HabitChart({
  stats: { item, days },
  checks,
}: {
  stats: ItemStats
  checks: DayChecks[]
}) {
  const { goal, unit } = item.track!
  const bars = days.map(({ day, result }) => ({
    day,
    amount: notedOn(checks, item, day),
    look: result ?? 'off',
  }))
  return (
    <DayChart
      bars={bars}
      // More than the goal of now was done if it was higher before.
      most={bars.reduce((a, x) => Math.max(a, x.amount), goal)}
      line={{ at: goal, label: String(goal) }}
      say={({ amount, look }) =>
        look !== 'off' || amount > 0
          ? `${amount} of ${goal}${unit ? ` ${unit}` : ''}`
          : 'not counted'
      }
    />
  )
}
