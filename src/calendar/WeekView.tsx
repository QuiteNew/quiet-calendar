import { isRepeating, occurrenceOn } from './recurrence'
import type { Reminder, TimeBlock } from './types'
import { DAY_MS, addDays, formatTime, isSameDay, minutesIntoDay } from './dates'

const HOUR_PX = 48
const HOURS = Array.from({ length: 24 }, (_, h) => h)

interface Props {
  weekStart: Date
  reminders: Reminder[]
  blocks: TimeBlock[]
  onRemoveReminder: (id: string) => void
  onRemoveBlock: (id: string) => void
}

const toPx = (minutes: number) => (minutes / 60) * HOUR_PX

const REMINDER_PX = 20

/** Reminders on `day`, sorted by time, pushed down so none overlap. */
function placeReminders(reminders: Reminder[], day: Date) {
  let nextFree = 0
  return reminders
    .map((r) => ({ r, at: occurrenceOn(r, day) }))
    .filter((x): x is { r: Reminder; at: Date } => x.at !== null)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map(({ r, at }) => {
      const top = Math.max(toPx(minutesIntoDay(at)), nextFree)
      nextFree = top + REMINDER_PX + 1
      return { r, at, top }
    })
}

export function WeekView({
  weekStart,
  reminders,
  blocks,
  onRemoveReminder,
  onRemoveBlock,
}: Props) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const today = new Date()

  return (
    <div className="week">
      <div className="week-header">
        <div />
        {days.map((day) => (
          <div
            key={day.toISOString()}
            className={isSameDay(day, today) ? 'day-name today' : 'day-name'}
          >
            {day.toLocaleDateString(undefined, {
              weekday: 'short',
              day: 'numeric',
            })}
          </div>
        ))}
      </div>

      <div className="week-body">
        <div className="hours" style={{ height: 24 * HOUR_PX }}>
          {HOURS.map((h) => (
            <div key={h} className="hour-label" style={{ top: h * HOUR_PX }}>
              {String(h).padStart(2, '0')}:00
            </div>
          ))}
        </div>

        {days.map((day) => {
          const dayStart = day.getTime()
          const dayEnd = dayStart + DAY_MS

          return (
            <div
              key={day.toISOString()}
              className="day-column"
              style={{ height: 24 * HOUR_PX }}
            >
              {blocks
                .filter(
                  (b) =>
                    new Date(b.start).getTime() < dayEnd &&
                    new Date(b.end).getTime() > dayStart,
                )
                .map((b) => {
                  // Clip blocks that cross midnight to this day.
                  const start = Math.max(new Date(b.start).getTime(), dayStart)
                  const end = Math.min(new Date(b.end).getTime(), dayEnd)
                  const top = toPx((start - dayStart) / 60000)
                  const height = Math.max(toPx((end - start) / 60000), 18)
                  return (
                    <div
                      key={b.id}
                      className="block"
                      style={{ top, height }}
                      title={`${b.title}\n${formatTime(new Date(b.start))}–${formatTime(new Date(b.end))}`}
                    >
                      <span className="item-title">
                        {b.alertMinutesBefore != null && '🔔 '}
                        {b.title}
                      </span>
                      <button
                        className="remove"
                        aria-label={`Delete ${b.title}`}
                        onClick={() => onRemoveBlock(b.id)}
                      >
                        ×
                      </button>
                    </div>
                  )
                })}

              {placeReminders(reminders, day).map(({ r, at, top }) => {
                return (
                  <div
                    key={r.id}
                    className="reminder"
                    style={{ top, height: REMINDER_PX }}
                    title={[
                      r.title,
                      formatTime(at),
                      r.description,
                      isRepeating(r) ? 'Repeats weekly' : '',
                    ]
                      .filter(Boolean)
                      .join('\n')}
                  >
                    <span className="item-title">
                      {isRepeating(r) ? '↻' : '🔔'} {formatTime(at)} {r.title}
                    </span>
                    <button
                      className="remove"
                      aria-label={`Delete ${r.title}`}
                      onClick={() => {
                        if (
                          !isRepeating(r) ||
                          confirm(`Delete every repeat of "${r.title}"?`)
                        )
                          onRemoveReminder(r.id)
                      }}
                    >
                      ×
                    </button>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}
