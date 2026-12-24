import { longDate } from './dayNames'
import type { DayResult, ItemStats } from './stats'

const LABELS: Record<Exclude<DayResult, null>, string> = {
  done: 'done',
  missed: 'missed',
  open: 'not done yet',
}

/** How a day went for one item: filled, partly filled, an outline or a dot. */
export function DaySquare({ day, result, share }: ItemStats['days'][number]) {
  return (
    <span
      className={`stats-day ${result ?? 'off'}`}
      // Filled as far as a counted habit got that day.
      style={
        share
          ? {
              background: `linear-gradient(to top, color-mix(in srgb, var(--accent) 55%, transparent) ${share * 100}%, transparent 0)`,
            }
          : undefined
      }
      title={`${longDate(day)}: ${result ? LABELS[result] : 'not counted'}`}
    />
  )
}
