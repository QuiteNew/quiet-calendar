import { effortLabel } from '../energy/effort.ts'
import { daysFrom, lastDayOf } from './allDay.ts'
import { formatTime, startOfDay, yearIfOther } from './dates.ts'
import type { QuickEntry } from './quickAdd.ts'
import { firstOf } from './quickLines.ts'
import { isRepeating } from './recurrence.ts'
import { everyLabel, untilLabel } from './repeatLabel.ts'

/** Says in words what was understood of a typed line. */
export function describe(entry: QuickEntry): string {
  const takes = effortLabel(entry.effort)
  const counted = entry.countdown ? ', counting down the days' : ''
  return describeTime(entry) + (takes && `, ${takes}`) + counted
}

function describeTime(entry: QuickEntry): string {
  const date = (d: Date) =>
    d.toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: yearIfOther(d),
    })
  const first = firstOf(entry)
  // The weekdays don't say when it starts, if that isn't today, and nor does
  // every other of anything.
  const later = (entry.days || entry.interval) && startOfDay(first) > new Date()
  const end = (later ? `, from ${date(first)}` : '') + untilLabel(entry.until)
  const again = isRepeating(entry) && everyLabel(entry, first)
  if (entry.kind === 'block' && entry.allDay) {
    const days = daysFrom(entry.start, entry.end)
    if (again) {
      const long = days > 1 ? ` for ${days} days` : ''
      return `All day ${again}${long}${end}`
    }
    return days > 1
      ? `All day from ${date(entry.start)} to ${date(lastDayOf(entry.end))}`
      : `All day on ${date(entry.start)}`
  }
  if (entry.kind === 'block') {
    const times = `${formatTime(entry.start)} – ${formatTime(entry.end)}`
    return again
      ? `Time block ${again}, ${times}${end}`
      : `Time block on ${date(entry.start)}, ${times}`
  }
  if (again) return `Reminder ${again} at ${formatTime(entry.at)}${end}`
  return `Reminder on ${date(entry.at)} at ${formatTime(entry.at)}`
}
