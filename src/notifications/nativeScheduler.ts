import type { Reminder, TimeBlock } from '../calendar/types.ts'
import type { Focus } from '../focus/focus.ts'
import { focusAlerts } from '../focus/focusAlerts.ts'
import {
  NOTE_BUTTONS,
  type HabitNote,
  type NoteButton,
  type Pressed,
} from './habitNote.ts'
import { planNativeSchedule } from './nativePlan.ts'
import type { Lists } from './schedule.ts'
import { SNOOZE_LENGTHS, canSnooze, snoozeLabel } from './snooze.ts'
import { clockKey } from './zoneChange.ts'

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
  /** Which buttons it has; see ACTION_TYPES. */
  actionTypeId?: string
  /** What they do, or the day whose line it reminds of. */
  extra?: Partial<HabitNote> & Omit<Pressed, 'habit'>
}

/** What Android calls the presses of the buttons; MainActivity knows them. */
const NOTE_ACTION = 'note'
const SNOOZE_ACTION = 'snooze'

const typeOf = (button: NoteButton | undefined, minutes: number) =>
  `${button ?? 'Alert'} ${minutes}`

/**
 * All the buttons a notification can have, told to Android once before anything
 * is scheduled: a habit's own or none, and Snooze for each length it can take.
 */
export const ACTION_TYPES = [undefined, ...NOTE_BUTTONS].flatMap((button) =>
  SNOOZE_LENGTHS.map((minutes) => ({
    id: typeOf(button, minutes),
    actions: [
      ...(button ? [{ id: NOTE_ACTION, title: button }] : []),
      { id: SNOOZE_ACTION, title: snoozeLabel(minutes) },
    ],
  })),
)

/** What a press means, from what Android says about it. */
export function pressedOnAndroid(
  action: string,
  extra: Scheduled['extra'],
): Pressed {
  const { id, day, line, snooze } = extra ?? {}
  if (action === NOTE_ACTION) return id && day ? { habit: { id, day } } : {}
  return action === SNOOZE_ACTION ? { snooze } : { line }
}

export interface Calendar {
  reminders: Reminder[]
  blocks: TimeBlock[]
  lists: Lists
  focus: Focus | null
  /** How long Snooze takes, in minutes. */
  snooze: number
}

/** Where the plan last handed to Android is kept, also over a restart. */
export interface Memory {
  read(): string | null
  write(text: string): void
}

/** How long an alert that rang is remembered; see zoneChange.ts. */
const REMEMBER_MS = 2 * 86_400_000

/** The alerts of the last plan that have rung since, by clock key. */
function rungSince(memory: Memory, now: number): Record<string, number> {
  try {
    const plan = Object.entries(Object(JSON.parse(memory.read() ?? '{}')))
    return Object.fromEntries(
      plan.filter(
        (x): x is [string, number] =>
          typeof x[1] === 'number' && x[1] <= now && x[1] > now - REMEMBER_MS,
      ),
    )
  } catch {
    return {}
  }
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
  memory: Memory,
) {
  const { display } = await api.checkPermissions()
  if (display !== 'granted') return

  const pending = await api.getPending()
  if (pending.notifications.length > 0) {
    await api.cancel({
      notifications: pending.notifications.map((n) => ({ id: n.id })),
    })
  }

  const { reminders, blocks, lists, focus, snooze: minutes } = calendar
  const plan = planNativeSchedule(reminders, blocks, now, lists)
  const { nudgeAt } = plan
  // After a trip west the clock shows the same hours again. What rang in them
  // the first time isn't scheduled for the second.
  const rung = rungSince(memory, now)
  const alerts = [
    ...focusAlerts(focus).filter((a) => a.at > now),
    ...plan.alerts,
  ].filter((a) => !(clockKey(a.key) in rung))
  const planned = Object.fromEntries(alerts.map((a) => [clockKey(a.key), a.at]))
  memory.write(JSON.stringify({ ...planned, ...rung }))
  const notifications: Scheduled[] = alerts.map((a) => ({
    id: notificationId(a.key),
    title: a.title,
    body: a.body,
    schedule: { at: new Date(a.at), allowWhileIdle: true },
    ...(canSnooze(a.key) && {
      actionTypeId: typeOf(a.habit?.button, minutes),
      extra: {
        ...(a.habit && { id: a.habit.id, day: a.habit.day }),
        snooze: { key: a.key, minutes },
      },
    }),
    ...(a.line && { extra: { line: a.line } }),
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
  memory: Memory,
  now: () => number = Date.now,
): () => Promise<void> {
  let running: Promise<void> | null = null
  let again = false

  async function run() {
    do {
      again = false
      try {
        await reschedule(api, latest(), now(), memory)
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
