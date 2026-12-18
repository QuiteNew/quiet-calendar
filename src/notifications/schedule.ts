import { addDays, dayKey, formatTime, startOfDay } from '../calendar/dates.ts'
import { blockTimes, firingsBetween } from '../calendar/recurrence.ts'
import type {
  Checklist,
  DayChecks,
  Reminder,
  TimeBlock,
} from '../calendar/types.ts'
import { isActiveOn, isDone, itemsOn } from '../checklists/checklist.ts'

/** Checklists and what was ticked, for their daily reminders. */
export interface Lists {
  checklists: Checklist[]
  checks: DayChecks[]
}

const NO_LISTS: Lists = { checklists: [], checks: [] }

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

/**
 * A checklist's reminder on each day in (from, to] that the list runs and
 * still has something left to tick, saying how much.
 */
function checklistAlerts(
  { checklists, checks }: Lists,
  blocks: TimeBlock[],
  from: number,
  to: number,
): Alert[] {
  const alerts: Alert[] = []
  for (const list of checklists) {
    if (!list.remindAt) continue
    const [h, m] = list.remindAt.split(':').map(Number)
    for (
      let day = startOfDay(new Date(from));
      day.getTime() <= to;
      day = addDays(day, 1)
    ) {
      const at = new Date(day)
      at.setHours(h, m, 0, 0)
      const key = dayKey(day)
      if (at.getTime() <= from || at.getTime() > to) continue
      if (!isActiveOn(list, key, blocks)) continue
      const items = itemsOn(list, key)
      const left = items.filter((x) => !isDone(list, checks, x, key)).length
      if (left === 0) continue
      alerts.push({
        key: `checklist:${list.id}@${key}`,
        title: list.title,
        body:
          left === items.length
            ? `${left === 1 ? '1 thing' : `${left} things`} to tick today`
            : `${left} of ${items.length} still to tick today`,
        at: at.getTime(),
        entry: { title: list.title },
      })
    }
  }
  return alerts
}

/** All alerts due in (from, to], oldest first. */
export function alertsBetween(
  reminders: Reminder[],
  blocks: TimeBlock[],
  from: number,
  to: number,
  lists: Lists = NO_LISTS,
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
  alerts.push(...checklistAlerts(lists, blocks, from, to))
  return alerts.sort((a, b) => a.at - b.at)
}
