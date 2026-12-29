import type {
  Checklist,
  DayChecks,
  Reminder,
  TimeBlock,
} from '../src/calendar/types.ts'
import {
  blocksHere,
  deviceZone,
  remindersHere,
} from '../src/calendar/timeZones.ts'
import { notifications } from '../src/notifications/missed.ts'
import { isEntry } from '../src/calendar/shape.ts'
import {
  alertsBetween,
  inTime,
  type Alert,
  type Lists,
} from '../src/notifications/schedule.ts'
import {
  clockKey,
  lookFrom,
  readShown,
  type Shown,
} from '../src/notifications/zoneChange.ts'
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
 * browser, using the same schedule as the apps and the clock of the device
 * each browser is on. One that didn't say goes by the server's time zone (the
 * TZ setting).
 */
export async function pushDueAlerts(
  store: Store,
  now: number,
  deliver: Deliver,
): Promise<void> {
  const last = Number(store.getSetting(LAST_CHECK_KEY)) || now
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

  // Worked out for all before the first is sent, as sending takes its time.
  const outgoing = subscriptions.map((subscription) => {
    const clock = subscription.clock ?? {
      zone: deviceZone(),
      keep: false,
      home: deviceZone(),
    }
    const state = readState(store.pushState(subscription.endpoint), now)
    const due = inZone(clock.zone, () => {
      const from = lookFrom(last, state.zone, clock)
      return alertsBetween(
        remindersHere(reminders, clock),
        blocksHere(blocks, clock),
        Math.max(from, now - TOO_LATE_MS),
        now,
        lists,
      )
        .filter((alert) => inTime(alert, now))
        .map((alert) => ({ alert, key: clockKey(alert.key) }))
        .filter(({ key }) => !(key in state.shown))
    })
    if (due.length > 0 || state.zone !== clock.zone) {
      for (const { key } of due) state.shown[key] = now
      store.setPushState(
        subscription.endpoint,
        JSON.stringify({ zone: clock.zone, shown: state.shown }),
      )
    }
    const alerts = notifications(
      due.map((x) => x.alert),
      now,
    )
    return { subscription, alerts }
  })

  for (const { subscription, alerts } of outgoing) {
    for (const alert of alerts) {
      try {
        const alive = await deliver(subscription, alert)
        if (alive) continue
        store.removeSubscription(subscription.endpoint)
        break
      } catch (error) {
        console.error(
          `Push to ${new URL(subscription.endpoint).host} failed:`,
          error,
        )
      }
    }
  }
}

/** The zone a browser was in at the last look, and what it got lately. */
function readState(
  saved: string | null,
  now: number,
): { zone: string | null; shown: Shown } {
  try {
    const { zone, shown } = Object(JSON.parse(saved ?? '{}'))
    return {
      zone: typeof zone === 'string' ? zone : null,
      shown: readShown(JSON.stringify(shown ?? {}), now),
    }
  } catch {
    return { zone: null, shown: {} }
  }
}

/**
 * Runs `work` as if this computer were set to `zone`, since times of day are
 * reckoned by its clock. Nothing else runs in between, as `work` doesn't
 * wait for anything. Taking TZ away wouldn't bring the old zone back, so it
 * is set by name.
 */
function inZone<T>(zone: string, work: () => T): T {
  const before = deviceZone()
  if (zone === before) return work()
  process.env.TZ = zone
  try {
    return work()
  } finally {
    process.env.TZ = before
  }
}
