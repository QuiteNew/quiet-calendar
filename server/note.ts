import { randomUUID, timingSafeEqual } from 'node:crypto'
import { isDayKey } from '../src/calendar/shape.ts'
import { deviceZone } from '../src/calendar/timeZones.ts'
import type { Reminder } from '../src/calendar/types.ts'
import {
  HABITS,
  recordFor,
  setAmount,
  toggleCheck,
} from '../src/checklists/checklist.ts'
import { amountNoted } from '../src/notifications/habitNote.ts'
import { entryOf, inMinutes, readSnooze } from '../src/notifications/snooze.ts'
import { calendarIn } from './calendar.ts'
import type { PushSubscriptionData } from './push.ts'
import type { Store } from './store.ts'

/**
 * The browser subscribed here that `body` comes from, if any. The worker that
 * shows pushed reminders has no token, as that is kept by the page, but both
 * it and the server know the secret of its subscription. The push service in
 * between never sees it.
 */
export function subscriberOf(
  store: Store,
  body: unknown,
): PushSubscriptionData | null {
  const { endpoint, auth } = Object(body) as Record<string, unknown>
  if (typeof auth !== 'string') return null
  const known = store.subscriptions().find((x) => x.endpoint === endpoint)
  if (!known) return null
  const [a, b] = [Buffer.from(known.auth), Buffer.from(auth)]
  return a.length === b.length && timingSafeEqual(a, b) ? known : null
}

/**
 * Notes a habit down, as the button on its reminder does in the app. The
 * devices get it with their next sync. Returns whether the habit is there.
 */
export function noteHabit(store: Store, given: unknown, now: number): boolean {
  const { id, day } = Object(given) as Record<string, unknown>
  if (!isDayKey(day)) return false
  const { checklists, checks } = calendarIn(store)
  const habits = checklists.find((x) => x.id === HABITS)
  const habit = habits?.items.find((x) => x.id === id)
  if (!habit) return false
  const amount = amountNoted(checks, habit, day)
  if (amount === null) return true
  const record = recordFor(
    habit.track
      ? setAmount(checks, habit, day, amount, now)
      : toggleCheck(checks, HABITS, day, habit.id, now),
    HABITS,
    day,
  )!
  store.apply([
    {
      id: record.id,
      kind: 'checks',
      data: record,
      updatedAt: record.updatedAt!,
      deleted: false,
    },
  ])
  return true
}

/**
 * Puts an alert off, as Snooze does in the app: with a one-off reminder that
 * says the same. It goes by `zone`, the one of the browser it was pressed in.
 * Returns whether what the alert was about is still there.
 */
export function snoozeAlert(
  store: Store,
  given: unknown,
  zone: string | undefined,
  now: number,
): boolean {
  const note = readSnooze(given)
  const entry = note && entryOf(note.key, calendarIn(store))
  if (!entry) return false
  const reminder: Reminder = {
    ...entry,
    id: randomUUID(),
    at: inMinutes(note.minutes, now).toISOString(),
    zone: zone ?? deviceZone(),
    snoozed: note.key,
    updatedAt: now,
  }
  store.apply([
    {
      id: reminder.id,
      kind: 'reminder',
      data: reminder,
      updatedAt: now,
      deleted: false,
    },
  ])
  return true
}
