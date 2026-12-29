import { weekdayName } from './dayNames'
import { percentOf, type WeekdayShare } from './stats'

/** A bar for each weekday, as high as the share done, which is above it. */
export function WeekdayBars({ shares }: { shares: WeekdayShare[] }) {
  return (
    <ul className="weekday-bars">
      {shares.map((s) => (
        <li key={s.weekday}>
          <span className="visually-hidden">
            {weekdayName(s.weekday, 'long')}:{' '}
          </span>
          <span className="weekday-value">
            {s.counted > 0 ? `${percentOf(s)}%` : '–'}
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
