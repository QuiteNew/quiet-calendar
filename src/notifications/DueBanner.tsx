import { Icon } from '../Icon'
import { formatTime } from '../calendar/dates'
import type { Alert } from './schedule'

interface Props {
  due: Alert[]
  onDismiss: (key: string) => void
}

/** Lists alerts that went off, so they're seen even without notifications. */
export function DueBanner({ due, onDismiss }: Props) {
  if (due.length === 0) return null
  return (
    <ul className="due-banner" role="status">
      {due.map((a) => (
        <li key={a.key}>
          <span>
            <Icon name="bell" />
            <strong>{a.title}</strong> · {formatTime(new Date(a.at))}
            <span className="due-body">{a.body}</span>
          </span>
          <button onClick={() => onDismiss(a.key)}>Dismiss</button>
        </li>
      ))}
    </ul>
  )
}
