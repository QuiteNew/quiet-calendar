import { addDays, formatTime, startOfDay } from '../calendar/dates.ts'
import { readLocally, saveLocally } from '../localSave.ts'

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
