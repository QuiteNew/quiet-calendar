import type {
  Checklist,
  DayChecks,
  Reminder,
  TimeBlock,
} from '../src/calendar/types.ts'
import { notifications } from '../src/notifications/missed.ts'
import { isEntry } from '../src/calendar/shape.ts'
import {
  alertsBetween,
  type Alert,
  type Lists,
} from '../src/notifications/schedule.ts'
import type { PushSubscriptionData } from './push.ts'
import type { Store } from './store.ts'

/** Alerts missed by more than this while the server was down are skipped. */
const TOO_LATE_MS = 24 * 60 * 60 * 1000
const LAST_CHECK_KEY = 'push-last-check'

/** Sends one alert to one browser; resolves false when it is gone for good. */
export type Deliver = (
  subscription: PushSubscriptionData,
  alert: Alert,
) => Promise<boolean>

/**
 * Pushes every alert that came due since the last check to every subscribed
 * browser, using the same schedule as the apps. Times of day for repeating
 * reminders follow the server's time zone (the TZ setting).
 */
export async function pushDueAlerts(
  store: Store,
  now: number,
  deliver: Deliver,
): Promise<void> {
  const last = Number(store.getSetting(LAST_CHECK_KEY)) || now
  const from = Math.max(last, now - TOO_LATE_MS)
  store.setSetting(LAST_CHECK_KEY, String(now))

  const subscriptions = store.subscriptions()
  if (subscriptions.length === 0) return

  const reminders: Reminder[] = []
  const blocks: TimeBlock[] = []
  const lists: Lists = { checklists: [], checks: [] }
  for (const { kind, data } of store.currentEntries()) {
    // Kept before the server checked entries, or from a newer app version.
    if (!isEntry[kind]?.(data)) continue
    if (kind === 'reminder') reminders.push(data as Reminder)
    else if (kind === 'block') blocks.push(data as TimeBlock)
    else if (kind === 'checklist') lists.checklists.push(data as Checklist)
    else if (kind === 'checks') lists.checks.push(data as DayChecks)
  }

  const due = alertsBetween(reminders, blocks, from, now, lists)
  for (const alert of notifications(due, now)) {
    for (const subscription of subscriptions) {
      try {
        const alive = await deliver(subscription, alert)
        if (!alive) store.removeSubscription(subscription.endpoint)
      } catch (error) {
        console.error(
          `Push to ${new URL(subscription.endpoint).host} failed:`,
          error,
        )
      }
    }
  }
}
