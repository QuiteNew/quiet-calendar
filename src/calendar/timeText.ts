import { formatTime } from './dates.ts'

const pad = (n: number) => String(n).padStart(2, '0')

/** "17:30" as this device writes it: "5:30 PM" or "17:30". */
export const showTime = (time: string): string =>
  time ? formatTime(new Date(`2000-01-01T${time}`)) : ''

/** Whether this device writes times with AM and PM. */
export const usesHalves = (): boolean =>
  !!new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions()
    .hour12

/**
 * A time as typed, such as "9", "930", "17:30", "17.30" or "5:30 pm", as
 * "17:30", or null if it isn't one yet. Where times have an AM and a PM, one
 * typed without either is in the same half of the day as `now`, the time in
 * the field before.
 */
export function readTime(
  typed: string,
  now = '',
  halves = usesHalves(),
): string | null {
  // Some languages put a narrow space before PM.
  const text = typed.toLowerCase().replace(/[\s\u202f\u00a0]+/g, '')
  const m = /^(\d{1,2})(?:[:.h]?(\d{2}))?([ap])?\.?m?\.?$/.exec(text)
  if (!m) return null
  let hour = Number(m[1])
  const minute = Number(m[2] ?? 0)
  const half = m[3]
  if (minute > 59 || hour > 23) return null
  if (half) {
    if (hour < 1 || hour > 12) return null
    hour = (hour % 12) + (half === 'p' ? 12 : 0)
  } else if (halves && hour >= 1 && hour <= 12 && !/^0/.test(m[1])) {
    hour = (hour % 12) + (now >= '12' ? 12 : 0)
  }
  return `${pad(hour)}:${pad(minute)}`
}

/** Every quarter of an hour in a day, to pick from. */
export const QUARTERS = Array.from(
  { length: 96 },
  (_, i) => `${pad(Math.floor(i / 4))}:${pad((i % 4) * 15)}`,
)
