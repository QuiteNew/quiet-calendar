import type { Reminder, TimeBlock } from '../calendar/types.ts'
import { planNativeSchedule } from './nativePlan.ts'
import type { Lists } from './schedule.ts'

/** The parts of Capacitor's LocalNotifications the scheduler uses. */
export interface NotificationApi {
  checkPermissions(): Promise<{ display: string }>
  getPending(): Promise<{ notifications: { id: number }[] }>
  cancel(options: { notifications: { id: number }[] }): Promise<void>
  schedule(options: { notifications: Scheduled[] }): Promise<unknown>
}

export interface Scheduled {
  id: number
  title: string
  body: string
  schedule: { at: Date; allowWhileIdle: boolean }
}

export interface Calendar {
  reminders: Reminder[]
  blocks: TimeBlock[]
  lists: Lists
}

/** Turns an alert's key into the whole number id Android needs (FNV-1a). */
export function notificationId(key: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash & 0x7fffffff
}

/** Replaces what Android holds with the plan for `calendar` from `now`. */
async function reschedule(
  api: NotificationApi,
  calendar: Calendar,
  now: number,
) {
  const { display } = await api.checkPermissions()
  if (display !== 'granted') return

  const pending = await api.getPending()
  if (pending.notifications.length > 0) {
    await api.cancel({
      notifications: pending.notifications.map((n) => ({ id: n.id })),
    })
  }

  const { reminders, blocks, lists } = calendar
  const { alerts, nudgeAt } = planNativeSchedule(reminders, blocks, now, lists)
  const notifications: Scheduled[] = alerts.map((a) => ({
    id: notificationId(a.key),
    title: a.title,
    body: a.body,
    schedule: { at: new Date(a.at), allowWhileIdle: true },
  }))
  if (nudgeAt !== null) {
    notifications.push({
      id: notificationId('open-the-app'),
      title: 'Open Quiet Calendar',
      body: 'Open the app so your reminders keep coming after the next few days.',
      schedule: { at: new Date(nudgeAt), allowWhileIdle: true },
    })
  }
  if (notifications.length === 0) return
  await api.schedule({ notifications })
}

/**
 * Returns a function that brings Android's notifications in line with the
 * calendar as `latest` gives it. Calls never overlap: two at once could each
 * cancel what they saw and schedule their own plan, and the one finishing
 * last, possibly made from older data, would win. A call made while one is
 * running is folded into a single run after it, with the data as it is then.
 */
export function nativeScheduler(
  api: NotificationApi,
  latest: () => Calendar,
  now: () => number = Date.now,
): () => Promise<void> {
  let running: Promise<void> | null = null
  let again = false

  async function run() {
    do {
      again = false
      try {
        await reschedule(api, latest(), now())
      } catch (error) {
        console.error(error)
      }
    } while (again)
  }

  return () => {
    if (running) {
      again = true
      return running
    }
    running = run().finally(() => {
      running = null
    })
    return running
  }
}
