import { formatTime } from '../calendar/dates.ts'
import { blockTimes, firingsBetween } from '../calendar/recurrence.ts'
import type { Reminder, TimeBlock } from '../calendar/types.ts'

/** One notification to show. */
export interface Alert {
  /** Unique per firing, so the same alert is never shown twice. */
  key: string
  title: string
  body: string
  at: number
  /** The entry's own title and description, for a snoozed copy. */
  entry: { title: string; description?: string }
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
        entry: { title: r.title, description: r.description },
      })
    }
  }
  for (const b of blocks) {
    if (b.alertMinutesBefore == null) continue
    const before = b.alertMinutesBefore * 60_000
    // Times starting in (from, to] once moved earlier by the alert.
    const times = blockTimes(
      b,
      new Date(from + before),
      new Date(to + before + 1),
    )
    for (const t of times) {
      const start = t.start.getTime()
      const at = start - before
      if (at <= from || at > to) continue
      const when =
        b.alertMinutesBefore === 0
          ? `Starting now · until ${formatTime(t.end)}`
          : `Starts in ${b.alertMinutesBefore} min · ${formatTime(t.start)}`
      const note = b.description?.trim()
      alerts.push({
        key: `block:${b.id}@${at}`,
        title: b.title,
        body: note ? `${when} · ${note}` : when,
        at,
        entry: { title: b.title, description: b.description },
      })
    }
  }
  return alerts.sort((a, b) => a.at - b.at)
}
