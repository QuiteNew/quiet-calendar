import { timingSafeEqual } from 'node:crypto'
import { isDayKey, isEntry } from '../src/calendar/shape.ts'
import type { Checklist, DayChecks } from '../src/calendar/types.ts'
import {
  HABITS,
  recordFor,
  setAmount,
  toggleCheck,
} from '../src/checklists/checklist.ts'
import { amountNoted } from '../src/notifications/habitNote.ts'
import type { Store } from './store.ts'

/**
 * Whether `body` comes from a browser that is subscribed here. The worker that
 * shows pushed reminders has no token, as that is kept by the page, but both
 * it and the server know the secret of its subscription. The push service in
 * between never sees it.
 */
export function fromSubscriber(store: Store, body: unknown): boolean {
  const { endpoint, auth } = Object(body) as Record<string, unknown>
  if (typeof auth !== 'string') return false
  const known = store.subscriptions().find((x) => x.endpoint === endpoint)
  if (!known) return false
  const [a, b] = [Buffer.from(known.auth), Buffer.from(auth)]
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Notes a habit down, as the button on its reminder does in the app. The
 * devices get it with their next sync. Returns whether the habit is there.
 */
export function noteHabit(store: Store, given: unknown, now: number): boolean {
  const { id, day } = Object(given) as Record<string, unknown>
  if (!isDayKey(day)) return false
  let habits: Checklist | undefined
  const checks: DayChecks[] = []
  for (const { kind, data } of store.currentEntries()) {
    if (!isEntry[kind]?.(data)) continue
    if (kind === 'checks') checks.push(data as DayChecks)
    else if (kind === 'checklist' && (data as Checklist).id === HABITS) {
      habits = data as Checklist
    }
  }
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
