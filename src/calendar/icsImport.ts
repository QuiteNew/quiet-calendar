import ICAL from 'ical.js'
import type { Backup } from './backup.ts'
import { daysFrom, wholeDays } from './allDay.ts'
import { OWN_UID, looksLikeIcs } from './ics.ts'
import { repeatDays, type Repeat } from './recurrence.ts'
import { MAX_DAYS_BEFORE, MAX_INTERVAL, isBlock, isReminder } from './shape.ts'
import { DAY_MS, addDays, dayKey, startOfDay, weekdayOf } from './dates.ts'
import { dayNumber, daysOfRule, type RepeatRule } from './repeatRule.ts'
import { deviceZone, momentIn, zoneFormat } from './timeZones.ts'
import type { Reminder, TimeBlock, Weekday } from './types.ts'

/** Notes longer than this are cut; some events carry whole web pages. */
const LONGEST_NOTE = 5000

/** What an .ics file holds, as a backup, with what isn't in it as it was. */
export interface IcsFile {
  backup: Backup
  /** Events for whole days without an alert, which won't notify. */
  silent: number
  /**
   * Events that repeat in a way this calendar can't, such as on two
   * dates a month or its last working day, which came in as single ones.
   */
  oneByOne: number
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
function parseComponent(text: string): ICAL.Component | null {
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
 * its entries. One this app exported gets its old id back. Two 32-bit hashes, as ids are short and one alone could meet
 * another in a calendar of many years.
 */
export function idFor(uid: string): string {
  if (uid.endsWith(OWN_UID)) {
    const id = uid.slice(0, -OWN_UID.length)
    // As long as the sync server takes them.
    if (id && id.length <= 100) return id
  }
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

/**
 * The event's place and description. Some calendars write those as HTML; a
 * note from here that has some in it was typed that way.
 */
function noteOf(event: ICAL.Component, uid: string): string | undefined {
  let note = textOf(event, 'description')
  if (
    !uid.endsWith(OWN_UID) &&
    /<(?:br|p|div|a|b|i|ul|li|span|html)\b[^>]*>/i.test(note)
  ) {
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

/** Minutes before the start of each of the event's alarms; less than 0 after. */
function alarmsOf(event: ICAL.Component): number[] {
  return event.getAllSubcomponents('valarm').flatMap((alarm) => {
    const trigger = alarm.getFirstProperty('trigger')
    const value = trigger?.getFirstValue()
    if (!(value instanceof ICAL.Duration)) return []
    if (String(trigger?.getParameter('related')).toUpperCase() === 'END') {
      return []
    }
    return [Math.round(-value.toSeconds() / 60)]
  })
}

/** The two latest of some alarms, the last one first. */
const latestTwo = (before: number[]) =>
  [...new Set(before)].sort((a, b) => a - b).slice(0, 2)

/** Minutes before the start of the event's latest two alarms ahead of it. */
const alertsOf = (event: ICAL.Component) =>
  latestTwo(alarmsOf(event).filter((x) => x >= 0))

/**
 * The days and times of the latest two alarms of an event for whole days, up
 * to the end of its first day.
 */
function alertsOnOf(event: ICAL.Component) {
  const day = 24 * 60
  return latestTwo(
    alarmsOf(event).filter((x) => x > -day && x <= MAX_DAYS_BEFORE * day),
  ).map(dayAndTime)
}

/** Minutes before the first midnight of an event as a day and a time. */
function dayAndTime(before: number): NonNullable<TimeBlock['alertOn']> {
  const day = 24 * 60
  const daysBefore = Math.ceil(before / day)
  const minutes = daysBefore * day - before
  const pad = (n: number) => String(n).padStart(2, '0')
  const time = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
  return { daysBefore, time }
}

/**
 * How often a reminder this app exported is sent again, which it writes as
 * alarms after the start, the same number of minutes apart.
 */
function followUpOf(event: ICAL.Component, uid: string) {
  if (!uid.endsWith(OWN_UID)) return undefined
  const after = event.getAllSubcomponents('valarm').flatMap((alarm) => {
    const value = alarm.getFirstPropertyValue('trigger')
    const minutes =
      value instanceof ICAL.Duration ? Math.round(value.toSeconds() / 60) : 0
    return minutes > 0 ? [minutes] : []
  })
  if (after.length === 0) return undefined
  return { everyMinutes: Math.min(...after), times: after.length }
}

/** When the event last changed, which tells which of two versions is newer. */
function changedAt(event: ICAL.Component): number {
  const at = event.getFirstPropertyValue('last-modified')
  const ms = at instanceof ICAL.Time ? at.toUnixTime() * 1000 : 0
  return ms > 0 && ms <= Date.now() ? ms : 0
}

/** An event of the file, with its start and end as moments. */
interface Event {
  component: ICAL.Component
  uid: string
  start: Date
  end: Date
  allDay: boolean
}

type Entry =
  { kind: 'reminder'; entry: Reminder } | { kind: 'block'; entry: TimeBlock }

/**
 * One event as an entry: a time block, all day for one of whole days, or a
 * reminder when it takes no time. Null if the calendar couldn't hold it.
 */
function entryFrom(
  { component: event, uid, allDay }: Event,
  id: string,
  start: Date,
  end: Date,
  repeat: Repeat = {},
): Entry | null {
  const year = start.getFullYear()
  if (!(year >= 1970 && end.getFullYear() <= 9999)) return null
  const base = {
    id,
    title: textOf(event, 'summary').replace(/\s+/g, ' ') || 'Untitled',
    description: noteOf(event, uid),
    // Its time was worked out for this device, whatever zone it came in.
    zone: deviceZone(),
    updatedAt: changedAt(event),
    ...repeat,
  }
  if (allDay) {
    // One without an end is for a single day.
    const days = wholeDays(start, Math.max(1, daysFrom(start, end)))
    if (Number.isNaN(+days.start) || Number.isNaN(+days.end)) return null
    const [alertOn, alertOnEarlier] = alertsOnOf(event)
    const entry = {
      ...base,
      start: days.start.toISOString(),
      end: days.end.toISOString(),
      allDay: true,
      alertOn,
      alertOnEarlier,
    }
    return isBlock(entry) ? { kind: 'block', entry } : null
  }
  if (end <= start) {
    if (Number.isNaN(start.getTime())) return null
    const entry = {
      ...base,
      at: start.toISOString(),
      followUp: followUpOf(event, uid),
    }
    return isReminder(entry) ? { kind: 'reminder', entry } : null
  }
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null
  const [alertMinutesBefore, alertEarlier] = alertsOf(event)
  const entry = {
    ...base,
    start: start.toISOString(),
    end: end.toISOString(),
    alertMinutesBefore,
    alertEarlier,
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
    // Birthdays go back further than the calendar does.
    year >= 1900 &&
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

/** An id for one time of a repeating event, by when it was meant to be. */
const occurrenceId = (uid: string, at: number) => idFor(`${uid} ${at}`)

/** Every time in the event's properties called `name`, as moments. */
function timesOf(
  event: ICAL.Component,
  name: 'recurrence-id' | 'exdate' | 'rdate',
  zones: Zones,
): { date: Date; wholeDay: boolean }[] {
  return event.getAllProperties(name).flatMap((property) => {
    const tzid = property.getParameter('tzid')
    const zone = typeof tzid === 'string' ? tzid : undefined
    return property.getValues().flatMap((value) => {
      const time = value instanceof ICAL.Period ? value.start : value
      if (!(time instanceof ICAL.Time)) return []
      return [{ date: momentOf(time, zone, zones), wholeDay: time.isDate }]
    })
  })
}

const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']

/** The event's repeat rule, or null for ones by the hour or by week number. */
function ruleOf(recur: ICAL.Recur): RepeatRule | null {
  const numbers = (part: string) => recur.getComponent(part).map(Number)
  if (!FREQUENCIES.includes(recur.freq)) return null
  if (numbers('BYWEEKNO').length > 0) return null
  // The same hour as the start says nothing new; several are several events.
  if (['BYHOUR', 'BYMINUTE', 'BYSECOND'].some((x) => numbers(x).length > 1)) {
    return null
  }
  const names = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
  return {
    freq: recur.freq as RepeatRule['freq'],
    interval: recur.interval,
    count: recur.count || null,
    weekStart: recur.wkst - 1,
    byMonth: numbers('BYMONTH'),
    byMonthDay: numbers('BYMONTHDAY'),
    byYearDay: numbers('BYYEARDAY'),
    byDay: recur.getComponent('BYDAY').map((x) => ({
      weekday: names.indexOf(String(x).slice(-2)),
      nth: Number(String(x).slice(0, -2) || 0),
    })),
    bySetPos: numbers('BYSETPOS'),
  }
}

/** The rules of a repeating event. Throws for one that can't be followed. */
function rulesOf(
  event: Event,
): { rule: RepeatRule; until: ICAL.Time | null }[] {
  return event.component.getAllProperties('rrule').map((property) => {
    const recur = property.getFirstValue()
    const rule = recur instanceof ICAL.Recur ? ruleOf(recur) : null
    if (!rule) throw new RangeError('A repeat rule this calendar cannot follow')
    return { rule, until: (recur as ICAL.Recur).until ?? null }
  })
}

/** The moments `rules` mean between `from` and `to`. */
function ruleMoments(
  event: Event,
  rules: ReturnType<typeof rulesOf>,
  zones: Zones,
  from: Date,
  to: Date,
): Date[] {
  const { time, tzid } = timeOf(event.component, 'dtstart')!
  const start = dayNumber(time.year, time.month - 1, time.day)
  // A day more on both sides, as days start at other moments elsewhere.
  const around = (d: Date, by: number) =>
    dayNumber(d.getFullYear(), d.getMonth(), d.getDate()) + by
  return rules.flatMap(({ rule, until }) => {
    // A day alone, as Outlook writes it, means until that day is over.
    const last = !until
      ? Infinity
      : until.isDate
        ? addDays(
            new Date(until.year, until.month - 1, until.day),
            1,
          ).getTime() - 1
        : momentOf(until, tzid, zones).getTime()
    return daysOfRule(rule, start, around(from, -1), around(to, 1))
      .map((day) => {
        const date = new Date(day * 86_400_000)
        const at = time.clone()
        at.year = date.getUTCFullYear()
        at.month = date.getUTCMonth() + 1
        at.day = date.getUTCDate()
        return momentOf(at, tzid, zones)
      })
      .filter((d) => d >= from && d <= to && d.getTime() <= last)
  })
}

/** The times left out of a repeating event, as a check for one of them. */
function leftOut(event: Event, changed: number[], zones: Zones) {
  const out = timesOf(event.component, 'exdate', zones)
  const moments = new Set([
    ...changed,
    ...out.filter((x) => !x.wholeDay).map((x) => x.date.getTime()),
  ])
  const days = new Set(out.filter((x) => x.wholeDay).map((x) => dayKey(x.date)))
  return {
    has: (d: Date) => moments.has(d.getTime()) || days.has(dayKey(d)),
    days: [
      ...new Set([...[...moments].map((ms) => dayKey(new Date(ms))), ...days]),
    ].sort(),
  }
}

/** The furthest a number of times is followed to find the last one. */
const LONGEST_YEARS = 100

/**
 * The last day a rule means, undefined if it has no end, or null if there is
 * none to be found.
 */
function lastDay(
  event: Event,
  { rule, until }: ReturnType<typeof rulesOf>[number],
  zones: Zones,
): string | null | undefined {
  if (rule.count === null && !until) return undefined
  const years = (d: Date, n: number) =>
    new Date(d.getFullYear() + n, d.getMonth(), d.getDate())
  let from = event.start
  let to = years(from, LONGEST_YEARS)
  if (until) {
    const { tzid } = timeOf(event.component, 'dtstart')!
    const end = momentOf(until, tzid, zones)
    // Up to the end of a day here, it is that day, whatever happens on it.
    const wholeDay =
      until.isDate || (end.getHours() === 23 && end.getMinutes() === 59)
    if (wholeDay && rule.count === null) return dayKey(end)
    to = addDays(end, 1)
    // Every rule without a count is on some day of its last two years.
    if (rule.count === null && years(end, -2) > from) from = years(end, -2)
  }
  const all = ruleMoments(event, [{ rule, until }], zones, from, to)
  // More times than could be followed.
  if (!until && all.length < rule.count!) return null
  return all.length > 0 ? dayKey(all.at(-1)!) : null
}

/**
 * The event as one repeating entry, if it repeats as entries here do: on
 * weekdays or every few days, with a last day or without. Null otherwise.
 */
function weeklyEntry(
  event: Event,
  changed: number[],
  zones: Zones,
): Entry | null {
  const rules = rulesOf(event)
  if (rules.length !== 1 || event.component.hasProperty('rdate')) return null
  const { rule } = rules[0]
  const n = rule.interval
  const plain =
    (rule.freq === 'WEEKLY' ||
      (rule.freq === 'DAILY' && (n === 1 || rule.byDay.length === 0))) &&
    n <= MAX_INTERVAL &&
    [rule.byMonth, rule.byMonthDay, rule.byYearDay, rule.bySetPos].every(
      (x) => x.length === 0,
    )
  if (!plain || (!event.allDay && usualLength(event) > DAY_MS)) return null
  // All its weekdays, in the weeks up to the next ones it is on.
  const week = addDays(startOfDay(event.start), 7 * n)
  const first = ruleMoments(event, rules, zones, event.start, week).filter(
    (d) => d < week,
  )
  const until = lastDay(event, rules[0], zones)
  if (first.length === 0 || until === null) return null
  // One that ends keeps a first time the rule doesn't mean.
  if (until && dayKey(first[0]) !== dayKey(event.start)) return null
  const daily = rule.freq === 'DAILY' && n > 1
  const repeat: Repeat = {
    ...(daily
      ? { every: 'day' }
      : { days: [...new Set(first.map(weekdayOf))].sort() as Weekday[] }),
    ...(n > 1 ? { interval: n } : {}),
    ...(until ? { until } : {}),
  }
  // Weeks that start on Sunday there can be other ones than here.
  if (n > 1 && !daily) {
    const to = new Date(addDays(startOfDay(first[0]), 7 * n * 4).getTime() - 1)
    const there = ruleMoments(event, rules, zones, first[0], to).map(dayKey)
    const here = repeatDays(repeat, first[0], first[0], to).map(dayKey)
    if (there.join() !== here.join()) return null
  }
  const skipped = leftOut(event, changed, zones).days
  // A time by this device's clock may not exist on its first day, when the
  // clocks go forward over it. Entries repeat at the time they start, so this
  // one starts on the next day that has it.
  const { time, tzid } = timeOf(event.component, 'dtstart')!
  const byThisClock = !tzid && time.zone !== ICAL.Timezone.utcTimezone
  const next = addDays(week, 7 * n)
  const later = ruleMoments(event, rules, zones, first[0], next)
  const start =
    (byThisClock &&
      later.find((d) => event.allDay || d.getHours() === time.hour)) ||
    first[0]
  const end = new Date(start.getTime() + usualLength(event))
  return entryFrom(event, idFor(event.uid), start, end, {
    ...repeat,
    ...(skipped.length > 0 ? { skipped } : {}),
  })
}

/** Which weekday of the month a rule names, as an entry says it, if it does. */
function weekdayOfRule(rule: RepeatRule): Repeat['by'] {
  if (rule.byDay.length !== 1) return undefined
  // "The 1st Monday", or "of the Mondays, the 1st".
  const place = rule.byDay[0].nth || rule.bySetPos[0]
  return place ? (place < 0 ? 'last' : 'weekday') : undefined
}

/** How many years a rule is compared over, so that a leap year is in it. */
const YEARS_COMPARED = 5

/**
 * The event as one entry that repeats every month or year, on its date or on
 * a weekday such as the first Monday, if that means the same days. Rules can say the same in many ways, so the days
 * themselves are compared. Null otherwise.
 */
function dateEntry(
  event: Event,
  changed: number[],
  zones: Zones,
): Entry | null {
  const rules = rulesOf(event)
  if (rules.length !== 1 || event.component.hasProperty('rdate')) return null
  const { rule } = rules[0]
  if (rule.freq !== 'MONTHLY' && rule.freq !== 'YEARLY') return null
  const n = rule.interval
  if (n > MAX_INTERVAL) return null
  if (!event.allDay && usualLength(event) > DAY_MS) return null
  // Birthdays can be from before the calendar begins.
  const begin = new Date(1970, 0, 1)
  const early = event.start < begin
  const from = early ? begin : event.start
  const years =
    YEARS_COMPARED * (rule.freq === 'YEARLY' ? n : Math.ceil(n / 12))
  // To the end of a month, as its last day may count at any time of day.
  const to = new Date(
    new Date(from.getFullYear() + years, from.getMonth() + 1).getTime() - 1,
  )
  const moments = ruleMoments(event, rules, zones, from, to)
  const meant = moments.map(dayKey)
  if (!early && meant[0] !== dayKey(event.start)) return null

  // An early one starts on its own date, not on the last day of a shorter
  // month before it.
  const by = weekdayOfRule(rule)
  const start = by
    ? moments[0]
    : moments.find((d) => d.getDate() === event.start.getDate())
  if (!start) return null
  const until = lastDay(event, rules[0], zones)
  if (until === null) return null
  const wanted = meant.slice(moments.indexOf(start)).join()
  // Every month, but only in April, is every year. The rule's own word comes
  // first, as either fits one that ends after a single time.
  const own = rule.freq === 'YEARLY' ? 'year' : 'month'
  const units: Repeat['every'][] =
    n === 1 ? [own, own === 'year' ? 'month' : 'year'] : [own]
  const repeat = units
    .map((every): Repeat => ({
      every,
      ...(by ? { by } : {}),
      ...(n > 1 ? { interval: n } : {}),
      ...(until ? { until } : {}),
    }))
    .find((x) => repeatDays(x, start, start, to).map(dayKey).join() === wanted)
  if (!repeat) return null
  const skipped = leftOut(event, changed, zones).days
  const end = new Date(start.getTime() + usualLength(event))
  return entryFrom(event, idFor(event.uid), start, end, {
    ...repeat,
    ...(skipped.length > 0 ? { skipped } : {}),
  })
}

/**
 * How long a repeating event takes, in ms: by the clock on the wall, so that
 * one first held on a night the clocks change keeps its usual length.
 */
function usualLength(event: Event): number {
  const from = timeOf(event.component, 'dtstart')!
  const to = timeOf(event.component, 'dtend')
  if (!to || to.tzid !== from.tzid || to.time.zone !== from.time.zone) {
    return event.end.getTime() - event.start.getTime()
  }
  const wall = ({ year, month, day, hour, minute, second }: ICAL.Time) =>
    Date.UTC(year, month - 1, day, hour, minute, second)
  return wall(to.time) - wall(from.time)
}

/** How far back and ahead of today single times of an event are brought in. */
export const YEARS_BACK = 1
export const YEARS_AHEAD = 2

/** The single times of a repeating event around today, without those left out. */
function occurrences(
  event: Event,
  changed: number[],
  zones: Zones,
  now: Date,
): Date[] {
  const inYears = (n: number) =>
    new Date(now.getFullYear() + n, now.getMonth(), now.getDate())
  const [from, to] = [inYears(-YEARS_BACK), inYears(YEARS_AHEAD)]
  const out = leftOut(event, changed, zones)
  const all = [
    event.start,
    ...ruleMoments(event, rulesOf(event), zones, from, to),
    ...timesOf(event.component, 'rdate', zones).map((x) => x.date),
  ].filter((d) => d >= from && d <= to && !out.has(d))
  return [...new Map(all.map((d) => [d.getTime(), d])).values()]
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
    const zone = parseComponent(zoneText)
    const name = zone && textOf(zone, 'tzid')
    if (name) zones.set(name, new ICAL.Timezone(zone))
  }

  const reminders = new Map<string, Reminder>()
  const blocks = new Map<string, TimeBlock>()
  let silent = 0
  let oneByOne = 0
  let unread = 0
  /** Counts an event for whole days that won't notify. */
  const countSilent = (event: Event) => {
    if (event.allDay && alertsOnOf(event.component).length === 0) silent++
  }
  const keep = (made: Entry | null) => {
    if (made?.kind === 'reminder') reminders.set(made.entry.id, made.entry)
    else if (made) blocks.set(made.entry.id, made.entry)
    return made !== null
  }

  /** Repeating events, and by their id the times changed or taken out. */
  const series: Event[] = []
  const changed = new Map<string, number[]>()
  for (const eventText of events) {
    try {
      const component = parseComponent(eventText)
      const span = component && spanOf(component, zones)
      if (!component || !span) {
        unread++
        continue
      }
      // Some calendars give no id; the whole event stands in for it.
      const uid = textOf(component, 'uid') || eventText
      const event = { component, uid, ...span }
      const cancelled =
        textOf(component, 'status').toUpperCase() === 'CANCELLED'

      const original = timesOf(component, 'recurrence-id', zones)[0]
      if (original) {
        const at = original.date.getTime()
        changed.set(uid, [...(changed.get(uid) ?? []), at])
        if (cancelled) continue
        const { start, end } = span
        if (!keep(entryFrom(event, occurrenceId(uid, at), start, end))) unread++
      } else if (cancelled) continue
      else if (
        component.hasProperty('rrule') ||
        component.hasProperty('rdate')
      ) {
        series.push(event)
      } else if (!keep(entryFrom(event, idFor(uid), span.start, span.end))) {
        unread++
      } else countSilent(event)
    } catch {
      // A value the library can't take, or a time that doesn't exist.
      unread++
    }
  }

  for (const event of series) {
    try {
      const without = changed.get(event.uid) ?? []
      const repeating =
        weeklyEntry(event, without, zones) ?? dateEntry(event, without, zones)
      if (repeating) {
        if (!keep(repeating)) unread++
        else countSilent(event)
        continue
      }
      let any = false
      for (const start of occurrences(event, without, zones, now)) {
        const at = start.getTime()
        const end = new Date(at + usualLength(event))
        any =
          keep(entryFrom(event, occurrenceId(event.uid, at), start, end)) || any
      }
      if (!any) continue
      oneByOne++
      countSilent(event)
    } catch {
      unread++
    }
  }
  if (reminders.size + blocks.size === 0) {
    return unread > 0
      ? 'None of the events in this file could be read.'
      : series.length > 0
        ? 'The events in this file were over more than a year ago.'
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
    silent,
    oneByOne,
    unread,
  }
}
