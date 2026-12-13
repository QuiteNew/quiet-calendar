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
                      <span className="item-title">{b.title}</span>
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

              {reminders
                .filter((r) => isSameDay(new Date(r.at), day))
                .map((r) => {
                  const at = new Date(r.at)
                  return (
                    <div
                      key={r.id}
                      className="reminder"
                      style={{ top: toPx(minutesIntoDay(at)) }}
                      title={`${r.title}\n${formatTime(at)}`}
                    >
                      <span className="item-title">
                        🔔 {formatTime(at)} {r.title}
                      </span>
                      <button
                        className="remove"
                        aria-label={`Delete ${r.title}`}
                        onClick={() => onRemoveReminder(r.id)}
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
