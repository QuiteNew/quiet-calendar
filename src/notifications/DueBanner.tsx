import { formatTime } from '../calendar/dates'
import type { Reminder } from '../calendar/types'

interface Props {
  due: Reminder[]
  onDismiss: (id: string) => void
}

/** Lists reminders that went off, so they're seen even without notifications. */
export function DueBanner({ due, onDismiss }: Props) {
  if (due.length === 0) return null
  return (
    <ul className="due-banner" role="status">
      {due.map((r) => (
        <li key={r.id}>
          <span>
            🔔 <strong>{r.title}</strong> · {formatTime(new Date(r.at))}
          </span>
          <button onClick={() => onDismiss(r.id)}>Dismiss</button>
        </li>
      ))}
    </ul>
  )
}
