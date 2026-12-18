import { addDays, startOfDay, weekdayOf } from './dates.ts'
import { isRepeating } from './recurrence.ts'
import type { CalendarData, Reminder, TimeBlock } from './types.ts'

const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']

const pad = (n: number) => String(n).padStart(2, '0')

/** 20261218T093000Z, a moment in UTC. */
function utc(d: Date): string {
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  )
}

/** 20261218T093000, a wall-clock time with no time zone ("floating"). */
function local(d: Date): string {
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
    `T${pad(d.getHours())}${pad(d.getMinutes())}00`
  )
}

/** Escapes text for a property value. */
export function escapeText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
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

function blockEvent(b: TimeBlock, stamp: string): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:${b.id}@quiet-calendar`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${utc(new Date(b.start))}`,
    `DTEND:${utc(new Date(b.end))}`,
    `SUMMARY:${escapeText(b.title)}`,
    ...(b.description ? [`DESCRIPTION:${escapeText(b.description)}`] : []),
    ...(b.alertMinutesBefore != null
      ? alarm(b.alertMinutesBefore, b.title)
      : []),
    'END:VEVENT',
  ]
}

/** The first day on or after `at` that is one of `days`, at the same time. */
function firstOccurrence(at: Date, days: number[]): Date {
  for (let i = 0; i < 7; i++) {
    const day = addDays(startOfDay(at), i)
    if (days.includes(weekdayOf(day))) {
      day.setHours(at.getHours(), at.getMinutes(), 0, 0)
      return day
    }
  }
  return at
}

/** A skipped day such as 2026-12-21 at the time of `at`, in floating time. */
function skippedAt(day: string, at: Date): string {
  const [y, m, d] = day.split('-').map(Number)
  return local(new Date(y, m - 1, d, at.getHours(), at.getMinutes()))
}

function reminderEvent(r: Reminder, stamp: string): string[] {
  const at = new Date(r.at)
  // A weekly rule picks its days by the start's own clock, so a repeating
  // reminder is written in floating local time; in UTC, a reminder early in
  // the morning could land on the day before.
  const start = isRepeating(r)
    ? `DTSTART:${local(firstOccurrence(at, r.days!))}`
    : `DTSTART:${utc(at)}`
  const every = r.followUp?.everyMinutes ?? 0
  const again = every > 0 ? (r.followUp?.times ?? 0) : 0
  return [
    'BEGIN:VEVENT',
    `UID:${r.id}@quiet-calendar`,
    `DTSTAMP:${stamp}`,
    start,
    ...(isRepeating(r)
      ? [`RRULE:FREQ=WEEKLY;BYDAY=${r.days!.map((d) => BYDAY[d]).join(',')}`]
      : []),
    // Skipped days, at the time the reminder would have gone off.
    ...(isRepeating(r) && r.skipped?.length
      ? [`EXDATE:${r.skipped.map((day) => skippedAt(day, at)).join(',')}`]
      : []),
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
 * events with no length that alarm when they go off, repeating weekly ones
 * included.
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
