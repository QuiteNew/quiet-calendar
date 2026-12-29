import { longDate } from './dayNames'
import type { DayResult, ItemStats } from './stats'

const LABELS: Record<Exclude<DayResult, null>, string> = {
  done: 'done',
  missed: 'missed',
  open: 'not done yet',
}

/** How a day went for one item: filled, partly filled, an outline or a dot. */
export function DaySquare({
  day,
  result,
  share,
  free,
  label = free
    ? 'missed, the free one of its month'
    : result
      ? LABELS[result]
      : 'not counted',
}: ItemStats['days'][number] & {
  /** What the day is said to be, when it isn't about ticking something off. */
  label?: string
}) {
  return (
    <span
      className={`stats-day ${result ?? 'off'}${free ? ' free' : ''}`}
      // Filled as far as a counted habit got that day.
      style={
        share
          ? {
              background: `linear-gradient(to top, color-mix(in srgb, var(--accent) 55%, transparent) ${share * 100}%, transparent 0)`,
            }
          : undefined
      }
      title={`${longDate(day)}: ${label}`}
    />
  )
}
