import { Icon } from '../Icon'
import { formatTime } from '../calendar/dates'
import type { HabitNote } from './habitNote'
import type { Alert } from './schedule'

interface Props {
  due: Alert[]
  onDismiss: (key: string) => void
  onDismissAll: () => void
  /** Brings the alert back in `minutes`. */
  onSnooze: (alert: Alert, minutes: number) => void
  /** Notes a habit down from its reminder. */
  onHabit: (note: HabitNote) => void
  /** Goes to where the line about `day` is written. */
  onLine: (day: string) => void
}

/** How long Snooze puts an alert off. */
const SNOOZE_MINUTES = 10

/** From this many on, one button clears them all. */
const MANY = 4

/** Lists alerts that went off, so they're seen even without notifications. */
export function DueBanner({
  due,
  onDismiss,
  onDismissAll,
  onSnooze,
  onHabit,
  onLine,
}: Props) {
  if (due.length === 0) return null
  return (
    <div role="status">
      <ul className="due-banner">
        {due.length >= MANY && (
          <li>
            <strong>{due.length} alerts</strong>
            <span className="due-actions">
              <button onClick={onDismissAll}>Dismiss all</button>
            </span>
          </li>
        )}
        {due.map((a) => (
          <li key={a.key}>
            <span>
              <Icon name="bell" />
              <strong>{a.title}</strong> · {formatTime(new Date(a.at))}
              <span className="due-body">{a.body}</span>
            </span>
            <span className="due-actions">
              {a.habit && (
                <button className="primary" onClick={() => onHabit(a.habit!)}>
                  {a.habit.button}
                </button>
              )}
              {a.line && (
                <button className="primary" onClick={() => onLine(a.line!)}>
                  Write it
                </button>
              )}
              <button
                aria-label={`Snooze ${SNOOZE_MINUTES} minutes`}
                onClick={() => onSnooze(a, SNOOZE_MINUTES)}
              >
                Snooze
                {/* Left out on a phone, for all buttons to fit in a row. */}
                <span className="snooze-time"> {SNOOZE_MINUTES} minutes</span>
              </button>
              <button onClick={() => onDismiss(a.key)}>Dismiss</button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
