import { DAY_MS, addDays, fromDayKey, weekdayOf } from './dates.ts'
import {
  everyOf,
  isRepeating,
  repeatDays,
  type Repeat,
  weekdayPlace,
} from './recurrence.ts'
import type { CalendarData, Reminder, TimeBlock } from './types.ts'

const FREQ = { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }
const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']

/** Ends the ids of events this app writes, so it knows them again. */
export const OWN_UID = '@quiet-calendar'

const pad = (n: number) => String(n).padStart(2, '0')

/** 20261218T093000Z, a moment in UTC. */
function utc(d: Date): string {
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  )
}

/**
 * 20261218T093000: the date of `day` with the time of `at`, `plus` minutes
 * later, as a wall-clock time with no time zone ("floating"). It is reckoned
 * by the clock alone, also on a day the clocks change.
 */
function floating(day: Date, at: Date, plus = 0): string {
  const wall = Date.UTC(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    at.getHours(),
    at.getMinutes() + plus,
  )
  return utc(new Date(wall)).slice(0, -1)
}

/** 20261218, a day alone, as events for whole days have it. */
const dateOnly = (d: Date) => floating(d, d).slice(0, 8)

/**
 * Escapes text for a property value. Line breaks of any kind become \n, and
 * other control characters, which a calendar file can't hold, are left out.
 */
export function escapeText(text: string): string {
  return (
    text
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r\n|\r|\n/g, '\\n')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000a-\u001f\u007f]/g, '')
  )
}

/**
 * Splits a line longer than 75 bytes into a first line and continuation lines
 * that start with a space, never cutting a character in two.
 */
export function foldLine(line: string): string {
  const bytes = (s: string) => new TextEncoder().encode(s).length
  const parts: string[] = []
  let current = ''
  for (const char of line) {
    // Continuation lines lose one byte to the leading space.
    const limit = parts.length === 0 ? 75 : 74
    if (bytes(current + char) > limit) {
      parts.push(current)
      current = ''
    }
    current += char
  }
  parts.push(current)
  return parts.join('\r\n ')
}

/** An alarm `minutes` before (or, when negative, after) the event starts. */
function alarm(minutes: number, title: string): string[] {
  const trigger = minutes > 0 ? `-PT${minutes}M` : `PT${Math.abs(minutes)}M`
  return [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `TRIGGER:${trigger}`,
    `DESCRIPTION:${escapeText(title)}`,
    'END:VALARM',
  ]
}

/** The first day an entry repeats on, whether or not that one is skipped. */
function firstDay({ days, every, by, interval }: Repeat, at: Date): Date {
  const within = addDays(at, 7 * (interval ?? 1))
  return repeatDays({ days, every, by, interval }, at, at, within)[0] ?? at
}

/**
 * The part of a rule that says it is on the date of `start`, or on its
 * weekday, such as the first Monday of the month. A calendar leaves
 * out months without that date, so from the 29th on it says the last of the
 * dates up to it that the month has.
 */
function dateRule({ every, by }: Repeat, start: Date): string {
  if (every === 'day') return ''
  const date = start.getDate()
  const place = weekdayPlace(by, start)
  const month = every === 'year' ? `;BYMONTH=${start.getMonth() + 1}` : ''
  if (place) return `${month};BYDAY=${place}${BYDAY[weekdayOf(start)]}`
  if (date <= 28) return `${month};BYMONTHDAY=${date}`
  const dates = [28, 29, 30, 31].filter((d) => d <= date)
  return `${month};BYMONTHDAY=${dates.join(',')};BYSETPOS=-1`
}

/**
 * When an entry happens: its start, the end for a block, and for a repeating
 * entry its rule and the skipped days. A weekly rule picks its days by
 * the start's own clock, so a repeating entry is written in floating local
 * time; in UTC, an entry early in the morning could land on the day before.
 */
function timing(
  entry: Repeat & { allDay?: boolean },
  start: Date,
  end?: Date,
): string[] {
  const { allDay } = entry
  if (allDay && !isRepeating(entry)) {
    return [
      `DTSTART;VALUE=DATE:${dateOnly(start)}`,
      `DTEND;VALUE=DATE:${dateOnly(end!)}`,
    ]
  }
  if (!isRepeating(entry)) {
    return [`DTSTART:${utc(start)}`, ...(end ? [`DTEND:${utc(end)}`] : [])]
  }
  const every = everyOf(entry)
  const first = firstDay(entry, start)
  // In floating time like the start, up to the end of the last day.
  const until = entry.until
    ? `;UNTIL=${entry.until.replaceAll('-', '')}${allDay ? '' : 'T235959'}`
    : ''
  // Weeks here are counted from Monday.
  const n = entry.interval ?? 1
  const interval = n === 1 ? '' : `;INTERVAL=${n}${every ? '' : ';WKST=MO'}`
  const by = every
    ? dateRule(entry, start)
    : `;BYDAY=${entry.days!.map((d) => BYDAY[d]).join(',')}`
  const minutes = end ? (end.getTime() - start.getTime()) / 60_000 : 0
  const days = end ? Math.round((minutes * 60_000) / DAY_MS) : 0
  // A day alone, or a time of it.
  const of = allDay ? ';VALUE=DATE' : ''
  const on = (day: Date) => (allDay ? dateOnly(day) : floating(day, start))
  return [
    `DTSTART${of}:${on(first)}`,
    ...(allDay
      ? [`DTEND${of}:${on(addDays(first, days))}`]
      : end
        ? [`DTEND:${floating(first, start, minutes)}`]
        : []),
    `RRULE:FREQ=${FREQ[every ?? 'week']}${interval}${by}${until}`,
    // Skipped days, at the time the entry would have started.
    ...(entry.skipped?.length
      ? [
          `EXDATE${of}:${entry.skipped.map((day) => on(fromDayKey(day))).join(',')}`,
        ]
      : []),
  ]
}

/** How many minutes before it starts a block alerts; less than 0 is after. */
function alertBefore(b: TimeBlock): number | undefined {
  if (!b.allDay) return b.alertMinutesBefore
  if (!b.alertOn) return undefined
  const [h, m] = b.alertOn.time.split(':').map(Number)
  return b.alertOn.daysBefore * 24 * 60 - h * 60 - m
}

function blockEvent(b: TimeBlock, stamp: string): string[] {
  const before = alertBefore(b)
  return [
    'BEGIN:VEVENT',
    `UID:${escapeText(b.id)}${OWN_UID}`,
    `DTSTAMP:${stamp}`,
    ...timing(b, new Date(b.start), new Date(b.end)),
    `SUMMARY:${escapeText(b.title)}`,
    ...(b.description ? [`DESCRIPTION:${escapeText(b.description)}`] : []),
    ...(before != null ? alarm(before, b.title) : []),
    'END:VEVENT',
  ]
}

function reminderEvent(r: Reminder, stamp: string): string[] {
  const every = r.followUp?.everyMinutes ?? 0
  const again = every > 0 ? (r.followUp?.times ?? 0) : 0
  return [
    'BEGIN:VEVENT',
    `UID:${escapeText(r.id)}${OWN_UID}`,
    `DTSTAMP:${stamp}`,
    ...timing(r, new Date(r.at)),
    `SUMMARY:${escapeText(r.title)}`,
    ...(r.description ? [`DESCRIPTION:${escapeText(r.description)}`] : []),
    // The reminder itself, then one alarm for each time it is sent again.
    ...Array.from({ length: again + 1 }, (_, k) =>
      alarm(-k * every, r.title),
    ).flat(),
    'END:VEVENT',
  ]
}

/**
 * The calendar as an iCalendar (.ics) file, for opening in other calendar
 * apps. Time blocks become events with their alert, and reminders become
 * events with no length that alarm when they go off. Repeating ones of both
 * kinds repeat as they do here, without their skipped days.
 */
export function makeIcs(data: CalendarData, now = new Date()): string {
  const stamp = utc(now)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Quiet Calendar//EN',
    'CALSCALE:GREGORIAN',
    ...data.blocks.flatMap((b) => blockEvent(b, stamp)),
    ...data.reminders.flatMap((r) => reminderEvent(r, stamp)),
    'END:VCALENDAR',
  ]
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

/** The file's text, also when an older program didn't write it as UTF-8. */
export function decodeIcs(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

export const looksLikeIcs = (text: string) =>
  /^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text)
