import { Icon } from '../Icon'
import { formatTime } from '../calendar/dates'
import type { Alert } from './schedule'

interface Props {
  due: Alert[]
  onDismiss: (key: string) => void
  onDismissAll: () => void
  /** Brings the alert back in `minutes`. */
  onSnooze: (alert: Alert, minutes: number) => void
}

/** How long Snooze puts an alert off. */
const SNOOZE_MINUTES = 10

/** From this many on, one button clears them all. */
const MANY = 4

/** Lists alerts that went off, so they're seen even without notifications. */
export function DueBanner({ due, onDismiss, onDismissAll, onSnooze }: Props) {
  if (due.length === 0) return null
  return (
    <ul className="due-banner" role="status">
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
            <button onClick={() => onSnooze(a, SNOOZE_MINUTES)}>
              Snooze {SNOOZE_MINUTES} minutes
            </button>
            <button onClick={() => onDismiss(a.key)}>Dismiss</button>
          </span>
        </li>
      ))}
    </ul>
  )
}
