import { weekdayName } from './dayNames'
import { percentOf, type WeekdayShare } from './stats'

/**
 * A bar for each weekday, as high as the share done. Above it is that share, or
 * what `say` makes of it, with `unit` added for screen readers.
 */
export function WeekdayBars({
  shares,
  say = (x) => `${percentOf(x)}%`,
  unit,
}: {
  shares: WeekdayShare[]
  say?: (share: WeekdayShare) => string
  unit?: string
}) {
  return (
    <ul className="weekday-bars">
      {shares.map((s) => (
        <li key={s.weekday}>
          <span className="visually-hidden">
            {weekdayName(s.weekday, 'long')}:{' '}
          </span>
          <span className="weekday-value">
            {s.counted > 0 ? say(s) : '–'}
            {unit && s.counted > 0 && (
              <span className="visually-hidden"> {unit}</span>
            )}
          </span>
          <span className="weekday-bar" aria-hidden>
            {s.counted > 0 && (
              <span style={{ height: `${Math.max(percentOf(s), 2)}%` }} />
            )}
          </span>
          <span className="weekday-name" aria-hidden>
            {weekdayName(s.weekday, 'short')}
          </span>
        </li>
      ))}
    </ul>
  )
}
