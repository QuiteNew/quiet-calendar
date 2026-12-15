import { formatTime } from '../calendar/dates.ts'
import { firingsBetween } from '../calendar/recurrence.ts'
import type { Reminder, TimeBlock } from '../calendar/types.ts'

/** One notification to show. */
export interface Alert {
  /** Unique per firing, so the same alert is never shown twice. */
  key: string
  title: string
  body: string
  at: number
}

/** All alerts due in (from, to], oldest first. */
export function alertsBetween(
  reminders: Reminder[],
  blocks: TimeBlock[],
  from: number,
  to: number,
): Alert[] {
  const alerts: Alert[] = []
  for (const r of reminders) {
    for (const f of firingsBetween(r, from, to)) {
      const time = formatTime(new Date(f.occurrence))
      alerts.push({
        key: `${r.id}@${f.occurrence}#${f.followUp}`,
        title: f.followUp > 0 ? `${r.title} (again)` : r.title,
        body: r.description?.trim() || `Reminder · ${time}`,
        at: f.at,
      })
    }
  }
  for (const b of blocks) {
    if (b.alertMinutesBefore == null) continue
    const start = new Date(b.start).getTime()
    const at = start - b.alertMinutesBefore * 60_000
    if (at > from && at <= to) {
      alerts.push({
        key: `block:${b.id}@${at}`,
        title: b.title,
        body:
          b.alertMinutesBefore === 0
            ? `Starting now · until ${formatTime(new Date(b.end))}`
            : `Starts in ${b.alertMinutesBefore} min · ${formatTime(new Date(start))}`,
        at,
      })
    }
  }
  return alerts.sort((a, b) => a.at - b.at)
}
