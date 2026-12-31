import { daysLong, wholeDays } from './allDay.ts'
import type { Reminder, TimeBlock } from './types.ts'

/**
 * The time zone this device is set to, such as Europe/Berlin. It comes from
 * the device's own clock settings; the app never asks where it is.
 */
export const deviceZone = (): string =>
  new Intl.DateTimeFormat().resolvedOptions().timeZone

/** One formatter per time zone, or null for names the device doesn't know. */
const zoneFormats = new Map<string, Intl.DateTimeFormat | null>()
export function zoneFormat(name: string): Intl.DateTimeFormat | null {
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

/** What the clocks in `format`'s time zone show at `moment`, as if in UTC. */
export function wallIn(format: Intl.DateTimeFormat, moment: number): number {
  const parts: Record<string, number> = {}
  for (const p of format.formatToParts(moment)) parts[p.type] = Number(p.value)
  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  )
}

/** The moment clocks in `format`'s time zone show the time `wall`, in ms. */
export function momentIn(format: Intl.DateTimeFormat, wall: number): number {
  // The offset just before a change of the clocks may not be the one after.
  const first = wall - (wallIn(format, wall) - wall)
  return wall - (wallIn(format, first) - first)
}

/** The moment this device's own clock shows the time `wall`, in ms. */
export function momentHere(wall: number): number {
  const w = new Date(wall)
  return new Date(
    w.getUTCFullYear(),
    w.getUTCMonth(),
    w.getUTCDate(),
    w.getUTCHours(),
    w.getUTCMinutes(),
    w.getUTCSeconds(),
  ).getTime()
}

/** Which clock entries go by. */
export interface Clock {
  /** The time zone the device is set to now. */
  zone: string
  /** Entries keep the time on the clock when the time zone changes. */
  keep: boolean
  /** The zone of entries that don't say, from before entries had one. */
  home: string
}

/** `iso` moved to the moment this clock shows what `format`'s showed at it. */
function sameTimeHere(iso: string, format: Intl.DateTimeFormat): string {
  const moment = Date.parse(iso)
  if (Number.isNaN(moment)) return iso
  const here = momentHere(wallIn(format, moment))
  return here === moment ? iso : new Date(here).toISOString()
}

/** `list` itself if `move` changes none of its entries. */
function mapChanged<T>(list: T[], move: (entry: T) => T): T[] {
  const moved = list.map(move)
  return moved.some((x, i) => x !== list[i]) ? moved : list
}

/** The format of the zone `entry` was made in, or null if that is this one. */
function madeElsewhere(entry: { zone?: string }, clock: Clock) {
  const zone = entry.zone ?? clock.home
  return zone === clock.zone ? null : zoneFormat(zone)
}

/**
 * Reminders as they go off here. A time set as 8:00 stays 8:00 after the
 * device's time zone changed, if entries are to keep it; the entries as
 * saved don't change, so devices in different places can sync them.
 */
export const remindersHere = (list: Reminder[], clock: Clock): Reminder[] =>
  mapChanged(list, (r) => {
    const format = clock.keep && madeElsewhere(r, clock)
    const at = format ? sameTimeHere(r.at, format) : r.at
    return at === r.at ? r : { ...r, at, zone: clock.zone }
  })

/**
 * Time blocks as they happen here, each as long as it was. One for whole days
 * is on the same dates everywhere, whatever the others do.
 */
export const blocksHere = (list: TimeBlock[], clock: Clock): TimeBlock[] =>
  mapChanged(list, (b) => {
    const format = (clock.keep || b.allDay) && madeElsewhere(b, clock)
    if (format && b.allDay) {
      const first = new Date(sameTimeHere(b.start, format))
      const { start, end } = wholeDays(first, daysLong(b))
      const here = { start: start.toISOString(), end: end.toISOString() }
      return here.start === b.start && here.end === b.end
        ? b
        : { ...b, ...here, zone: clock.zone }
    }
    const start = format ? sameTimeHere(b.start, format) : b.start
    if (start === b.start) return b
    const length = Date.parse(b.end) - Date.parse(b.start)
    const end = new Date(Date.parse(start) + length).toISOString()
    return { ...b, start, end, zone: clock.zone }
  })

/**
 * The zone an entry is in after a change: this device's when its time was
 * set here, or the one it had when only something else about it changed.
 */
export const zoneAfter = (
  before: { time: string; zone?: string },
  time: string,
): string | undefined =>
  Date.parse(before.time) === Date.parse(time) ? before.zone : deviceZone()
