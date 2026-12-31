import { isEntry } from '../src/calendar/shape.ts'
import type {
  Checklist,
  DayChecks,
  Reminder,
  TimeBlock,
} from '../src/calendar/types.ts'
import type { Store } from './store.ts'

/** Everything the devices sent, as the parts of the apps read it. */
export interface Calendar {
  reminders: Reminder[]
  blocks: TimeBlock[]
  checklists: Checklist[]
  checks: DayChecks[]
}

/** The calendar in `store`, without what an app couldn't show. */
export function calendarIn(store: Store): Calendar {
  const all: Calendar = {
    reminders: [],
    blocks: [],
    checklists: [],
    checks: [],
  }
  for (const { kind, data } of store.currentEntries()) {
    // Kept before the server checked entries, or from a newer app version.
    if (!isEntry[kind]?.(data)) continue
    if (kind === 'reminder') all.reminders.push(data as Reminder)
    else if (kind === 'block') all.blocks.push(data as TimeBlock)
    else if (kind === 'checklist') all.checklists.push(data as Checklist)
    else if (kind === 'checks') all.checks.push(data as DayChecks)
  }
  return all
}
