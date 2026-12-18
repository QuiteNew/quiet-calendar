import { DAY_MS } from '../calendar/dates.ts'
import type { Reminder, TimeBlock } from '../calendar/types.ts'
import { alertsBetween, type Alert, type Lists } from './schedule.ts'

/** How far ahead notifications are handed to Android. */
export const LOOK_AHEAD_MS = 30 * DAY_MS
/** Android keeps a limited number of alarms per app; stay well below it. */
export const MAX_SCHEDULED = 200
/** How far past the plan to look for alerts that still need scheduling. */
const LATER_MS = 365 * DAY_MS

export interface NativePlan {
  /** Alerts to hand to Android, nearest first. */
  alerts: Alert[]
  /**
   * When to ask the user to open the app, because alerts after the plan can
   * only be scheduled by the app itself. Null when nothing comes after it.
   */
  nudgeAt: number | null
}

/**
 * Picks the alerts Android should hold: the next 30 days, at most 200. If
 * more come after that, the app needs opening again to schedule them, so the
 * plan also asks for a reminder to do that a day before it runs out.
 */
export function planNativeSchedule(
  reminders: Reminder[],
  blocks: TimeBlock[],
  now: number,
  lists?: Lists,
): NativePlan {
  const all = alertsBetween(reminders, blocks, now, now + LOOK_AHEAD_MS, lists)
  // One place is kept for the reminder to open the app.
  const alerts = all.slice(0, MAX_SCHEDULED - 1)
  const coveredUntil =
    all.length > alerts.length ? alerts.at(-1)!.at : now + LOOK_AHEAD_MS
  const more =
    all.length > alerts.length ||
    alertsBetween(
      reminders,
      blocks,
      coveredUntil,
      coveredUntil + LATER_MS,
      lists,
    ).length > 0
  if (!more) return { alerts, nudgeAt: null }
  const dayBefore = coveredUntil - DAY_MS
  return { alerts, nudgeAt: dayBefore > now ? dayBefore : coveredUntil }
}
