import { useState } from 'react'
import { Icon } from '../Icon'
import { formatTime } from '../calendar/dates'
import type { HabitNote } from './habitNote'
import type { Alert } from './schedule'
import { keepSnooze, savedSnooze } from './snooze'
import { SnoozeButton } from './SnoozeButton'
import { tellWorkerSnooze } from './snoozeInWorker'

interface Props {
  due: Alert[]
  onDismiss: (key: string) => void
  onDismissAll: () => void
  /** Brings the alert back at `until`. */
  onSnooze: (alert: Alert, until: Date) => void
  /** Notes a habit down from its reminder. */
  onHabit: (note: HabitNote) => void
  /** Goes to where the line about `day` is written. */
  onLine: (day: string) => void
}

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
  const [length, setLength] = useState(savedSnooze)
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
              <SnoozeButton
                title={a.title}
                length={length}
                todayOnly={!!(a.habit || a.line || a.streaks || a.focus)}
                onLength={(minutes) => {
                  setLength(minutes)
                  keepSnooze(minutes)
                  void tellWorkerSnooze(minutes)
                }}
                onSnooze={(until) => onSnooze(a, until)}
              />
              <button onClick={() => onDismiss(a.key)}>Dismiss</button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
