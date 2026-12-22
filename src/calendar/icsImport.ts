import ICAL from 'ical.js'
import type { Backup } from './backup.ts'
import { ALL_DAY_HOUR, looksLikeIcs } from './ics.ts'
import { isBlock, isReminder } from './shape.ts'
import type { Reminder, TimeBlock } from './types.ts'

/** Notes longer than this are cut; some events carry whole web pages. */
const LONGEST_NOTE = 5000

/** What an .ics file holds, as a backup, with what isn't in it as it was. */
export interface IcsFile {
  backup: Backup
  /** Events for whole days, which became reminders at ALL_DAY_HOUR. */
  allDay: number
  /** Repeating events, which are left out. */
  repeating: number
  /** Events that couldn't be read. */
  unread: number
}

/**
 * The file's events and time zones, each as text of its own, so one that is
 * damaged doesn't take the others with it.
 */
function componentsIn(text: string): { events: string[]; zones: string[] } {
  const events: string[] = []
  const zones: string[] = []
  let open: { name: string; lines: string[] } | null = null
  // Long lines go on in the next one, after a space or a tab.
  const lines = text.replace(/\r\n?|\n/g, '\n').replace(/\n[ \t]/g, '')
  for (const line of lines.split('\n')) {
    const begin = /^BEGIN:(VEVENT|VTIMEZONE)\s*$/i.exec(line)
    if (begin) open = { name: begin[1].toUpperCase(), lines: [] }
    if (!open) continue
    if (line.trim()) open.lines.push(line)
    if (new RegExp(`^END:${open.name}\\s*$`, 'i').test(line)) {
      const list = open.name === 'VEVENT' ? events : zones
      list.push(open.lines.join('\r\n'))
      open = null
    }
  }
  return { events, zones }
}

/** Reads one event or time zone, or null if it is damaged. */
function component(text: string): ICAL.Component | null {
  try {
    // A day alone should say it's one; some programs leave that out.
    const marked = text.replace(
      /^(DTSTART|DTEND):(?=\d{8}\s*$)/gim,
      '$1;VALUE=DATE:',
    )
    return new ICAL.Component(ICAL.parse(marked) as unknown[])
  } catch {
    return null
  }
}

/** One formatter per time zone, or null for names the device doesn't know. */
const zoneFormats = new Map<string, Intl.DateTimeFormat | null>()
function zoneFormat(name: string): Intl.DateTimeFormat | null {
  let format = zoneFormats.get(name)
  if (format === undefined) {
    try {
      format = new Intl.DateTimeFormat('en-US', {
        timeZone: name,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      })
    } catch {
      format = null
    }
    zoneFormats.set(name, format)
  }
  return format
}

/** The moment clocks in `format`'s time zone show the time `wall`, in ms. */
function momentIn(format: Intl.DateTimeFormat, wall: number): number {
  const offsetAt = (moment: number) => {
    const parts: Record<string, number> = {}
    for (const p of format.formatToParts(moment))
      parts[p.type] = Number(p.value)
    const shown = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    )
    return shown - moment
  }
  // The offset just before a change of the clocks may not be the one after.
  const first = wall - offsetAt(wall)
  return wall - offsetAt(first)
}

type Zones = Map<string, ICAL.Timezone>

/**
 * The moment of a time in the file. Its zone is looked up by name where the
 * device knows it, also inside names like /mozilla.org/x/Europe/Berlin, and
 * otherwise by the rules the file gives for it. A time without a zone is
 * the device's own.
 */
export function momentOf(
  time: ICAL.Time,
  tzid: string | undefined,
  zones: Zones,
): Date {
  if (time.isDate) return new Date(time.year, time.month - 1, time.day)
  if (time.zone === ICAL.Timezone.utcTimezone) {
    return new Date(time.toUnixTime() * 1000)
  }
  if (tzid) {
    const wall = Date.UTC(
      time.year,
      time.month - 1,
      time.day,
      time.hour,
      time.minute,
      time.second,
    )
    const inside = /[A-Za-z_]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?$/.exec(tzid)?.[0]
    const format = zoneFormat(tzid) ?? (inside ? zoneFormat(inside) : null)
    if (format) return new Date(momentIn(format, wall))
    const zone = zones.get(tzid)
    if (zone) {
      const own = time.clone()
      own.zone = zone
      return new Date(own.toUnixTime() * 1000)
    }
  }
  return new Date(
    time.year,
    time.month - 1,
    time.day,
    time.hour,
    time.minute,
    time.second,
  )
}

/**
 * An id made from the event's own, so the same file brought in again finds
 * its entries. Two 32-bit hashes, as ids are short and one alone could meet
 * another in a calendar of many years.
 */
export function idFor(uid: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < uid.length; i++) {
    const c = uid.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a =
    Math.imul(a ^ (a >>> 16), 2246822507) ^
    Math.imul(b ^ (b >>> 13), 3266489909)
  b =
    Math.imul(b ^ (b >>> 16), 2246822507) ^
    Math.imul(a ^ (a >>> 13), 3266489909)
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0')
  return `ics-${hex(a)}${hex(b)}`
}

const textOf = (event: ICAL.Component, name: string) =>
  String(event.getFirstPropertyValue(name) ?? '').trim()

/** The event's place and description; some calendars write those as HTML. */
function noteOf(event: ICAL.Component): string | undefined {
  let note = textOf(event, 'description')
  if (/<(?:br|p|div|a|b|i|ul|li|span|html)\b[^>]*>/i.test(note)) {
    note = note
      .replace(/<br\s*\/?>|<\/(?:p|div|li)>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  }
  const all = [textOf(event, 'location'), note].filter(Boolean).join('\n')
  return all.slice(0, LONGEST_NOTE) || undefined
}

/** Minutes before the start of the event's latest alarm ahead of it. */
function alertOf(event: ICAL.Component): number | undefined {
  const before = event.getAllSubcomponents('valarm').flatMap((alarm) => {
    const trigger = alarm.getFirstProperty('trigger')
    const value = trigger?.getFirstValue()
    if (!(value instanceof ICAL.Duration)) return []
    if (String(trigger?.getParameter('related')).toUpperCase() === 'END') {
      return []
    }
    const minutes = Math.round(-value.toSeconds() / 60)
    return minutes >= 0 ? [minutes] : []
  })
  return before.length > 0 ? Math.min(...before) : undefined
}

/** When the event last changed, which tells which of two versions is newer. */
function changedAt(event: ICAL.Component): number {
  const at = event.getFirstPropertyValue('last-modified')
  const ms = at instanceof ICAL.Time ? at.toUnixTime() * 1000 : 0
  return ms > 0 && ms <= Date.now() ? ms : 0
}

type Entry =
  { kind: 'reminder'; entry: Reminder } | { kind: 'block'; entry: TimeBlock }

/**
 * One event as an entry: a time block, or a reminder when it takes no time
 * or is for whole days. Null if the calendar couldn't hold it.
 */
function entryFrom(
  event: ICAL.Component,
  id: string,
  start: Date,
  end: Date,
  allDay: boolean,
): Entry | null {
  const base = {
    id,
    title: textOf(event, 'summary').replace(/\s+/g, ' ') || 'Untitled',
    description: noteOf(event),
    updatedAt: changedAt(event),
  }
  if (allDay || end <= start) {
    const at = new Date(start)
    if (allDay) at.setHours(ALL_DAY_HOUR)
    if (Number.isNaN(at.getTime())) return null
    const entry = { ...base, at: at.toISOString() }
    return isReminder(entry) ? { kind: 'reminder', entry } : null
  }
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null
  const entry = {
    ...base,
    start: start.toISOString(),
    end: end.toISOString(),
    alertMinutesBefore: alertOf(event),
  }
  return isBlock(entry) ? { kind: 'block', entry } : null
}

/**
 * Whether a date or time as written in the file exists. The library turns a
 * 30th of February into the 2nd of March, and month 13 into another year.
 */
function isReal(written: string): boolean {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d):(\d\d)Z?)?$/.exec(written)
  if (!m) return false
  const [year, month, day, hour, minute, second] = m
    .slice(1)
    .map((x) => Number(x ?? 0))
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    year >= 1970 &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    hour <= 24 &&
    minute <= 59 &&
    second <= 60
  )
}

/** The start or end of an event, with the name of its time zone. */
function timeOf(event: ICAL.Component, name: 'dtstart' | 'dtend') {
  const property = event.getFirstProperty(name)
  const time = property?.getFirstValue()
  if (!(time instanceof ICAL.Time)) return null
  if (!isReal(String(property!.toJSON()[3]))) {
    throw new RangeError(`No such time in ${name}`)
  }
  const tzid = property!.getParameter('tzid')
  return { time, tzid: typeof tzid === 'string' ? tzid : undefined }
}

/** The event's start and end as moments, or null without a start. */
function spanOf(event: ICAL.Component, zones: Zones) {
  const from = timeOf(event, 'dtstart')
  if (!from) return null
  const start = momentOf(from.time, from.tzid, zones)
  const to = timeOf(event, 'dtend')
  const length = event.getFirstPropertyValue('duration')
  const end = to
    ? momentOf(to.time, to.tzid, zones)
    : length instanceof ICAL.Duration
      ? new Date(start.getTime() + length.toSeconds() * 1000)
      : start
  return { start, end, allDay: from.time.isDate }
}

/**
 * Reads an .ics file from another calendar. Returns what it holds, or a
 * message saying why it can't be read.
 */
export function readIcs(text: string, now = new Date()): IcsFile | string {
  if (!looksLikeIcs(text)) return "This isn't a calendar file."
  const { events, zones: zoneTexts } = componentsIn(text)
  const zones: Zones = new Map()
  for (const zoneText of zoneTexts) {
    const zone = component(zoneText)
    const name = zone && textOf(zone, 'tzid')
    if (name) zones.set(name, new ICAL.Timezone(zone))
  }

  const reminders = new Map<string, Reminder>()
  const blocks = new Map<string, TimeBlock>()
  let allDay = 0
  let repeating = 0
  let unread = 0
  for (const eventText of events) {
    try {
      const event = component(eventText)
      const span = event && spanOf(event, zones)
      if (!event || !span) {
        unread++
        continue
      }
      if (textOf(event, 'status').toUpperCase() === 'CANCELLED') continue
      if (event.hasProperty('rrule') || event.hasProperty('recurrence-id')) {
        repeating++
        continue
      }
      // Some calendars give no id; the start and title stand in for it.
      const uid = textOf(event, 'uid') || eventText
      const made = entryFrom(
        event,
        idFor(uid),
        span.start,
        span.end,
        span.allDay,
      )
      if (!made) {
        unread++
        continue
      }
      if (span.allDay) allDay++
      if (made.kind === 'reminder') reminders.set(made.entry.id, made.entry)
      else blocks.set(made.entry.id, made.entry)
    } catch {
      // A value the library can't take, such as a date of 20269999.
      unread++
    }
  }
  if (reminders.size + blocks.size === 0) {
    return repeating > 0
      ? "This file only has repeating events, which can't be brought in yet."
      : 'There are no events in this file.'
  }
  return {
    backup: {
      app: 'quiet-calendar',
      version: 2,
      exportedAt: now.toISOString(),
      parts: [
        ...(reminders.size > 0 ? (['reminders'] as const) : []),
        ...(blocks.size > 0 ? (['blocks'] as const) : []),
      ],
      reminders: [...reminders.values()],
      blocks: [...blocks.values()],
    },
    allDay,
    repeating,
    unread,
  }
}
