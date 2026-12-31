import { addDays, formatTime, startOfDay } from '../calendar/dates.ts'
import { formatDuration } from '../calendar/day.ts'
import type { Checklist, Reminder, TimeBlock } from '../calendar/types.ts'
import { LINE, STREAKS } from '../checklists/checklist.ts'
import { readLocally, saveLocally } from '../localSave.ts'
import type { Alert } from './schedule.ts'

/** How many minutes an alert can be put off. */
export const SNOOZE_LENGTHS = [5, 10, 15, 30, 60, 120]

const USUAL = 10
const KEY = 'quiet-calendar:snooze'

/** The minutes picked last on this device, which Snooze then takes. */
export function savedSnooze(): number {
  const saved = Number(readLocally(KEY))
  return SNOOZE_LENGTHS.includes(saved) ? saved : USUAL
}

export function keepSnooze(minutes: number): void {
  saveLocally(KEY, String(minutes))
}

/** The moment an alert put off by `minutes` comes again. */
export const inMinutes = (minutes: number, now = Date.now()) =>
  new Date(now + minutes * 60_000)

/** What the button says that puts an alert off by `minutes`. */
export const snoozeLabel = (minutes: number) =>
  `Snooze ${formatDuration(minutes)}`

/** An alert put off from its notification. */
export interface SnoozeNote {
  /** The alert's own key, which says which entry it was about. */
  key: string
  minutes: number
}

/** `given` from a notification or an address as a note, or null if it is none. */
export function readSnooze(given: unknown): SnoozeNote | null {
  const { key, minutes } = Object(given) as Record<string, unknown>
  return typeof key === 'string' && SNOOZE_LENGTHS.includes(minutes as number)
    ? { key, minutes: minutes as number }
    : null
}

/** The kind and id of the entry that the alert with this key is about. */
function aboutOf(key: string) {
  const about = /^(?:(block|checklist|habit|focus):)?(.+)@[^@]*$/s.exec(key)
  if (!about) return null
  const [, kind = 'reminder', id] = about
  return { kind, id }
}

/**
 * Whether the notification with this key has a button to put it off. The end of
 * a stretch of focus, the warning about streaks and the reminder of the line
 * are about right now, and one for many missed alerts is about none of them.
 */
export function canSnooze(key: string): boolean {
  const about = aboutOf(key)
  return (
    !!about && about.kind !== 'focus' && ![STREAKS, LINE].includes(about.id)
  )
}

/** What the entry an alert was about says now, or null if it is gone. */
export function entryOf(
  key: string,
  {
    reminders,
    blocks,
    checklists,
  }: {
    reminders: Reminder[]
    blocks: TimeBlock[]
    checklists: Checklist[]
  },
): Alert['entry'] | null {
  const about = aboutOf(key)
  if (!about) return null
  const { kind, id } = about
  const isIt = (x: { id: string }) => x.id === id
  const entry: Alert['entry'] | undefined =
    kind === 'reminder'
      ? reminders.find(isIt)
      : kind === 'block'
        ? blocks.find(isIt)
        : kind === 'checklist'
          ? checklists.find(isIt)
          : checklists.flatMap((x) => x.items).find(isIt)
  if (!entry) return null
  const { title, description, followUp } = entry
  return { title, description, followUp }
}

/**
 * Later parts of the day to put an alert off to, seen from `now`. After
 * midnight the next morning is still today's.
 */
export function laterTimes(now: Date): { label: string; at: Date }[] {
  const today = startOfDay(now)
  const at = (day: Date, hour: number) =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour)
  const night = now.getHours() < 5
  const evening = at(today, 18)
  const morning = at(night ? today : addDays(today, 1), 9)
  return [
    // Within the hour, one of the lengths does as well.
    ...(!night && now < at(today, 17)
      ? [{ label: `This evening at ${formatTime(evening)}`, at: evening }]
      : []),
    {
      label: `${night ? 'This morning' : 'Tomorrow'} at ${formatTime(morning)}`,
      at: morning,
    },
  ]
}
