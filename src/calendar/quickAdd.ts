import { effortAt } from '../energy/effort.ts'
import { addDays, dayKey, startOfDay, weekdayOf } from './dates.ts'
import { readWholeDays } from './quickDays.ts'
import { MAX_INTERVAL } from './shape.ts'
import type { Repeat } from './recurrence.ts'
import type { Effort, Weekday } from './types.ts'

/** What a typed line like "dentist tue 4pm" turns into. */
export type QuickEntry = Omit<Repeat, 'skipped'> & {
  title: string
  effort?: Effort
  countdown?: boolean
} & (
    | { kind: 'reminder'; at: Date }
    | { kind: 'block'; start: Date; end: Date; allDay?: boolean }
  )

const DAY_NAMES = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
]
const MONTH_NAMES = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]

/**
 * Index of the name that `word` starts, at least three letters long. It can be
 * cut short with a dot, as in "dec.".
 */
function nameIndex(names: string[], text: string): number | null {
  const word = text.replace(/\.$/, '')
  if (word.length < 3) return null
  const i = names.findIndex((name) => name.startsWith(word))
  return i === -1 ? null : i
}

const weekday = (word: string) => nameIndex(DAY_NAMES, word) as Weekday | null
const month = (word: string) => nameIndex(MONTH_NAMES, word)

/**
 * Minutes after midnight for "4pm", "4:30pm", "16:30" or "9.00". A bare "4"
 * only counts when `bare` is set, as in the "9-11" of a range, so numbers in
 * titles are left alone.
 */
function clock(text: string, bare = false): number | null {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?(am|pm)?$/.exec(text)
  if (!m) return null
  const [, h, min, ampm] = m
  if (!bare && !ampm && min === undefined) return null
  let hour = Number(h)
  const minute = Number(min ?? 0)
  if (minute > 59) return null
  if (ampm) {
    if (hour < 1 || hour > 12) return null
    hour = (hour % 12) + (ampm === 'pm' ? 12 : 0)
  } else if (hour > 23) return null
  return hour * 60 + minute
}

/** Start and end for "9-11", "7-8pm", "9:30-11" or "2pm-4pm". */
function range(text: string): [number, number] | null {
  const parts = text.split(/[-–]/)
  if (parts.length !== 2) return null
  const end = clock(parts[1], true)
  let start = clock(parts[0], true)
  if (start === null || end === null) return null
  // In "7-8pm" the 7 is in the evening too.
  const pm = /pm$/.test(parts[1]) && !/[ap]m$/.test(parts[0])
  if (pm && start < 12 * 60 && start + 12 * 60 < end) start += 12 * 60
  return [start, end]
}

/**
 * The next `day` of `month` from today on. A 29th of February can be up to
 * eight years away.
 */
function calendarDate(month: number, day: number, now: Date): Date | null {
  for (let ahead = 0; ahead <= 8; ahead++) {
    const d = exactDate(now.getFullYear() + ahead, month, day)
    if (d && d >= startOfDay(now)) return d
  }
  return null
}

/** A real date in a year the calendar takes, or null. */
function exactDate(year: number, month: number, day: number): Date | null {
  if (year < 1970 || year > 9999) return null
  const d = new Date(year, month, day)
  return d.getMonth() === month && d.getDate() === day ? d : null
}

/** Whether this device writes the day before the month, as in 24/12. */
const dayFirst = () => {
  const parts = new Intl.DateTimeFormat().formatToParts(new Date(2026, 11, 24))
  const at = (type: string) => parts.findIndex((p) => p.type === type)
  return at('day') < at('month')
}

/** Written with a slash these are amounts or a saying, not dates. */
const NOT_DATES = new Set(['1/2', '1/3', '2/3', '1/4', '3/4', '24/7'])

/**
 * The date in "2026-12-24", "24.12.", "24.12.2026", "24/12" or "12/24/2026".
 * With slashes the order is the device's, unless only the other one fits.
 * "24.12" without the last dot could be a time and isn't read as a date.
 */
function writtenDate(
  text: string,
  now: Date,
  daysFirst: () => boolean,
): Date | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text)
  if (iso) return exactDate(+iso[1], +iso[2] - 1, +iso[3])
  const m =
    /^(\d{1,2})\.(\d{1,2})\.(\d{4})?$/.exec(text) ??
    /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(text)
  if (!m || NOT_DATES.has(text)) return null
  let [day, month] = [+m[1], +m[2]]
  if (
    text.includes('/') &&
    (day > 12 || month > 12 ? month > 12 : !daysFirst())
  )
    [day, month] = [month, day]
  return m[3]
    ? exactDate(+m[3], month - 1, day)
    : calendarDate(month - 1, day, now)
}

/**
 * The end of "june", "june 2027" or "2027" and how many words it takes, or
 * null. A month without a year is the next one to end.
 */
function endOfPeriod(
  words: string[],
  at: number,
  now: Date,
): { day: Date; words: number } | null {
  const yearIn = (text = '') => {
    const year = /^\d{4}$/.test(text) ? Number(text) : 0
    return year >= now.getFullYear() ? year : null
  }
  const only = yearIn(words[at])
  if (only) return { day: new Date(only, 11, 31), words: 1 }
  const m = month(words[at] ?? '')
  if (m === null) return null
  const year = yearIn(words[at + 1])
  const next = now.getFullYear() + (m < now.getMonth() ? 1 : 0)
  return { day: new Date(year ?? next, m + 1, 0), words: year ? 2 : 1 }
}

/** The weekdays in "mon wed", "mon and thu" or "mon, wed", and where they end. */
function weekdaysAt(words: string[], at: number) {
  const days: Weekday[] = []
  let end = at
  for (; end < words.length; end++) {
    const d = weekday(words[end])
    if (d !== null) days.push(d)
    else if (words[end] !== 'and' || days.length === 0) break
  }
  return { days: [...new Set(days)].sort(), end }
}

const PLACES = ['first', 'second', 'third', 'fourth']

/** 2 for "2nd" or "second", -1 for "last", or null. */
function place(word: string): number | null {
  if (word === 'last') return -1
  const n = ORDINAL.test(word) ? parseInt(word) : PLACES.indexOf(word) + 1
  return n > 0 ? n : null
}

const EVERY_DAY: Weekday[] = [0, 1, 2, 3, 4, 5, 6]

/** How often something repeats, as "every" goes on to say. */
interface Often {
  every?: Repeat['every']
  interval?: number
  days?: Weekday[]
  /** Where the words that say so end. */
  end: number
}

/**
 * What follows "every" at `words[at]` in "every other week on mon", "every 3
 * days", "every other tue" or "every 2nd month", or null.
 */
function apartAt(words: string[], at: number): Often | null {
  const word = words[at] ?? ''
  const count = word === 'other' ? 2 : word === 'a' ? null : amount(word)
  const nameless = /^(day|week)$/.test(word)
  const ordinal = place(word) ?? 0
  const n = nameless ? 1 : (count ?? (ordinal > 1 ? ordinal : 0))
  if (n < 1 || n > MAX_INTERVAL) return null
  const named = nameless ? at : at + 1
  const interval = n > 1 ? n : undefined
  const unit = /^(day|week|month|year)s?$/.exec(words[named] ?? '')?.[1]
  if (unit === 'week') {
    const on = words[named + 1] === 'on' ? named + 2 : named + 1
    const { days, end } = weekdaysAt(words, on)
    return { interval, days, end: days.length > 0 ? end : named + 1 }
  }
  if (unit === 'day' && n === 1) return { days: EVERY_DAY, end: named + 1 }
  if (unit) return { interval, every: unit as Repeat['every'], end: named + 1 }
  // "Every other tue" or "every 2nd tue", but "every 2 tue" is a slip.
  if (count !== null && word !== 'other') return null
  const { days, end } = weekdaysAt(words, named)
  return days.length > 0 && n > 1 ? { interval, days, end } : null
}

/** "The first Monday" of each month, or of one month each year. */
interface Nth {
  place: number
  weekday: Weekday
  month: number | null
}

/**
 * "The first monday", "last fri of the month" or "4th thu of november" at
 * `words[at]`, where that ends, and whether it says "of the month" or
 * "of every month" as well, or null.
 */
function nthAt(
  words: string[],
  at: number,
): { nth: Nth; end: number; of: 'month' | 'every' | null } | null {
  const from = words[at] === 'the' ? at + 1 : at
  const which = place(words[from] ?? '')
  const day = weekday(words[from + 1] ?? '')
  if (which === null || which > 4 || day === null) return null
  const nth: Nth = { place: which, weekday: day, month: null }
  const [of, a, b] = words.slice(from + 2, from + 5)
  if (of !== 'of') return { nth, end: from + 2, of: null }
  if (b === 'month' && /^(the|every|each)$/.test(a)) {
    return { nth, end: from + 5, of: a === 'the' ? 'month' : 'every' }
  }
  const named = month(a ?? '')
  if (named === null) return { nth, end: from + 2, of: null }
  return { nth: { ...nth, month: named }, end: from + 4, of: 'month' }
}

/** The first day from `from` on that is such a weekday of its month. */
function nextNth({ place, weekday, month }: Nth, from: Date) {
  const by = place < 0 ? 'last' : 'weekday'
  for (let day = startOfDay(from); ; day = addDays(day, 1)) {
    if (month !== null && day.getMonth() !== month) continue
    if (weekdayOf(day) !== weekday) continue
    const inWeeks = Math.ceil(day.getDate() / 7)
    const isLast = addDays(day, 7).getMonth() !== day.getMonth()
    if (by === 'last' ? isLast : inWeeks === place) return { day, by } as const
  }
}

/** The day in "24", "24th" or "24.", or null. */
function dayNumber(text: string): number | null {
  const m = /^(\d{1,2})(st|nd|rd|th|\.)?$/.exec(text)
  return m ? +m[1] : null
}

const ORDINAL = /^\d{1,2}(st|nd|rd|th|\.)$/

/** The next date in "dec 24", "24th december" or "24. dec", or null. */
function namedDate(a: string, b: string, now: Date): Date | null {
  const [m, d] = month(a) !== null ? [a, b] : [b, a]
  const [inMonth, day] = [month(m), dayNumber(d)]
  return inMonth === null || day === null
    ? null
    : calendarDate(inMonth, day, now)
}

const NUMBERS = 'one two three four five six seven eight nine ten'.split(' ')

/** The amount in "3", "a" or "three", or null. */
function amount(text: string): number | null {
  if (/^\d{1,6}$/.test(text)) return Number(text)
  if (text === 'a' || text === 'an') return 1
  const i = NUMBERS.indexOf(text)
  return i === -1 ? null : i + 1
}

const MINUTES = /^(m|mins?|minutes?)$/
const HOURS = /^(h|hrs?|hours?)$/

/**
 * A length of time starting at `words[at]`, such as "20 min", "1h30", "1.5
 * hours", "an hour and a half" or "2 hours 15 minutes": its minutes and how
 * many words it takes, or null.
 */
function lengthAt(
  words: string[],
  at: number,
): { minutes: number; words: number } | null {
  const word = (i: number) => words[at + i] ?? ''
  const found = (minutes: number, count: number) =>
    minutes > 0 ? { minutes: Math.round(minutes), words: count } : null

  if (word(0) === 'half' && word(1) === 'an' && word(2) === 'hour') {
    return found(30, 3)
  }
  const tight = /^(\d+(?:[.,]\d+)?)h(?:(\d{1,2})m?(?:in)?)?$/.exec(word(0))
  const short = /^(\d{1,3})(m|mins?)$/.exec(word(0))
  // "500m" is how far, not how long.
  if (short && (short[2] !== 'm' || +short[1] <= 180))
    return found(+short[1], 1)

  let minutes: number
  let count: number
  if (tight) {
    minutes = Number(tight[1].replace(',', '.')) * 60 + Number(tight[2] ?? 0)
    count = 1
    if (tight[2]) return found(minutes, count)
  } else {
    const n = /^\d+[.,]\d+$/.test(word(0))
      ? Number(word(0).replace(',', '.'))
      : amount(word(0))
    if (n === null) return null
    if (MINUTES.test(word(1))) return found(n, 2)
    if (!HOURS.test(word(1))) return null
    minutes = n * 60
    count = 2
  }
  // What comes after the hours.
  if (word(count) === 'and' && word(count + 1) === 'a') {
    if (word(count + 2) === 'half') return found(minutes + 30, count + 3)
  }
  const more = /^(\d{1,2})(?:m|mins?)$/.exec(word(count))
  if (more) return found(minutes + Number(more[1]), count + 1)
  if (/^\d{1,2}$/.test(word(count)) && MINUTES.test(word(count + 1))) {
    return found(minutes + Number(word(count)), count + 2)
  }
  return found(minutes, count)
}

/** The day `count` of `unit` after `now`, or null for units that aren't days. */
function daysAhead(count: number, unit: string, now: Date): Date | null {
  const today = startOfDay(now)
  let day: Date
  if (/^days?$/.test(unit)) day = addDays(today, count)
  else if (/^weeks?$/.test(unit)) day = addDays(today, count * 7)
  else if (/^months?$/.test(unit)) {
    // A month after the 31st is the last day of a shorter month.
    const last = new Date(now.getFullYear(), now.getMonth() + count + 1, 0)
    day = new Date(last)
    day.setDate(Math.min(now.getDate(), last.getDate()))
  } else return null
  return day.getFullYear() <= 9999 ? day : null
}

const atTime = (day: Date, minutes: number) => {
  const d = new Date(day)
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
  return d
}

/**
 * The words that say to count down the days, given those `used` for when it is:
 * "exam jan 14 9am countdown" or "countdown to the exam jan 14 9am". In "new
 * year countdown dec 31" and "countdown fri 8pm" it is part of the title.
 */
function countdownAt(words: string[], used: Set<number>): number[] {
  const i = words.findIndex(
    (w, k) => w === 'countdown' || (w === 'count' && words[k + 1] === 'down'),
  )
  if (i < 0) return []
  const next = i + (words[i] === 'count' ? 2 : 1)
  const leads = i === 0 && words[next] === 'to'
  const follows = used.has(i - 1) && (next === words.length || used.has(next))
  if (!leads && !follows) return []
  const end = leads ? next + 1 : next
  const hasTitle = words.some((_, k) => !used.has(k) && (k < i || k >= end))
  return hasTitle ? Array.from({ length: end - i }, (_, k) => i + k) : []
}

/** Small words that belong to a date or time next to them, not the title. */
const LINKS = new Set([
  'at',
  'on',
  'for',
  'from',
  'to',
  'until',
  'till',
  '-',
  '–',
  'the',
])

/**
 * Reads a short line about something at a time or for whole days, such as "dentist
 * tue 4pm" or "trip fri to mon", or gives null when it is neither.
 */
export const parseQuickEntry = (
  text: string,
  now = new Date(),
  daysFirst = dayFirst,
): QuickEntry | null => {
  const read = (line: string, at: Date) => parseTimed(line, at, daysFirst)
  return readWholeDays(text, now, read) ?? read(text, now)
}

/**
 * Reads a short line like "dentist tue 4pm", "pilates every mon wed 8am",
 * "deep work tomorrow 9-11", "gym every tue thu 7-8pm" or "rent every month on
 * the 5th 9am" and returns the entry it describes, or null when
 * it has no title or no time. The words it understands are taken out and the
 * rest becomes the title.
 */
function parseTimed(
  text: string,
  now: Date,
  daysFirst: () => boolean,
): QuickEntry | null {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const lower = words.map((w) => w.toLowerCase().replace(/,$/, ''))
  const used = new Set<number>()
  const take = (...at: number[]) => at.forEach((i) => used.add(i))

  let day: Date | null = null
  let repeat: Weekday[] = []
  let every: Repeat['every']
  let interval: number | undefined
  let nth: Nth | null = null
  /** "Every 2 weeks", also when it doesn't say on which days. */
  let weeks = false
  /** Whether it says somewhere that it is every month or year. */
  const byDate =
    /\b(every|each) (\w+ )?(month|year)s?\b|\b(monthly|yearly|annually)\b/.test(
      lower.join(' '),
    )
  /** The last day, and the words that say it if they only mean that. */
  let until: { day: Date; at: number[]; before: Date | null } | null = null
  let start: number | null = null
  let end: number | null = null
  let inMinutes: number | null = null
  /** "For an hour", and where it says so: it only counts beside a time. */
  let lasts: { minutes: number; at: number[] } | null = null
  let effort: Effort | undefined
  let midnight = false
  let tonight = false
  // Whether the start time could be either half of the day: "7" or "7:30",
  // not "7am", "7pm" or "19:00".
  let either = false
  const couldBeEither = (text: string) => {
    const m = /^(\d{1,2})(?:[:.]\d{2})?$/.exec(text)
    return !!m && Number(m[1]) >= 1 && Number(m[1]) <= 11
  }

  /** Whether the title doesn't go on at `i`: the end, or more about when. */
  const pausesAt = (i: number) => {
    const w = lower[i]
    if (w === undefined || weekday(w) !== null || month(w) !== null) return true
    return (
      /^(today|tonight|tomorrow|every|daily|weekdays|next|this|on|in|for|from|to|until|till|-|–)$/.test(
        w,
      ) || writtenDate(w, now, daysFirst) !== null
    )
  }

  for (let i = 0; i < lower.length; i++) {
    const w = lower[i]
    const next = lower[i + 1] ?? ''
    const last = /^(until|till)$/.test(lower[i - 1] ?? '')
    const before: Date | null = day
    const says = /^(every|each)$/.test(w)
    const found = nthAt(lower, says ? i + 1 : i)
    const from = i
    const takeTo = (end: number) =>
      take(...Array.from({ length: end - from }, (_, k) => from + k))

    const takes = w === 'takes' ? effortAt(lower, i + 1) : null
    const after = takes ? (lower[takes.end] ?? '') : ''

    if (
      takes &&
      // Not in "takes a lot of courage", where it is part of the title.
      (pausesAt(takes.end) || after === 'at' || clock(after) !== null)
    ) {
      effort = takes.effort
      takeTo(takes.end)
      i = takes.end - 1
    } else if (w === 'today' || w === 'tonight') {
      day = startOfDay(now)
      tonight ||= w === 'tonight'
      take(i)
    } else if (w === 'day' && next === 'after' && lower[i + 2] === 'tomorrow') {
      day = addDays(startOfDay(now), 2)
      take(i, i + 1, i + 2)
      i += 2
    } else if (w === 'next' && /^(week|month)$/.test(next)) {
      day = daysAhead(1, next, now)
      take(i, i + 1)
    } else if (writtenDate(w, now, daysFirst)) {
      day = writtenDate(w, now, daysFirst)
      take(i)
    } else if (w === 'tomorrow') {
      day = addDays(startOfDay(now), 1)
      take(i)
    } else if (w === 'daily' || (w === 'every' && next === 'day')) {
      repeat = [0, 1, 2, 3, 4, 5, 6]
      take(i, w === 'every' ? i + 1 : i)
    } else if (w === 'weekdays' || (w === 'every' && next === 'weekday')) {
      repeat = [0, 1, 2, 3, 4]
      take(i, w === 'every' ? i + 1 : i)
    } else if (w === 'every' && next === 'weekend') {
      repeat = [5, 6]
      take(i, i + 1)
    } else if (
      found &&
      (says
        ? found.of !== null || Math.abs(found.nth.place) === 1
        : found.of === 'every' || byDate)
    ) {
      // "Every first monday", "the last friday of every month".
      nth = found.nth
      every = nth.month !== null || every === 'year' ? 'year' : 'month'
      takeTo(found.end)
      i = found.end - 1
    } else if (says && apartAt(lower, i + 1)) {
      const { end, days, ...often } = apartAt(lower, i + 1)!
      ;({ every, interval } = often)
      if (days) {
        repeat = days
        weeks = true
      }
      takeTo(end)
      i = end - 1
    } else if (/^(every|each)$/.test(w) && /^(month|year)$/.test(next)) {
      every = next as 'month' | 'year'
      take(i, i + 1)
      i++
    } else if (
      /^(weekly|monthly|yearly|annually)$/.test(w) &&
      // Not in "monthly report", where it is part of the title.
      (pausesAt(i + 1) || /^(at|the)$/.test(next) || clock(next) !== null)
    ) {
      if (w === 'weekly') {
        const { days, end } = weekdaysAt(lower, next === 'on' ? i + 2 : i + 1)
        repeat = days
        weeks = true
        if (days.length > 0) {
          takeTo(end)
          i = end - 1
        } else take(i)
      } else {
        every = w === 'monthly' ? 'month' : 'year'
        take(i)
      }
    } else if (w === 'every' && namedDate(next, lower[i + 2] ?? '', now)) {
      // "every dec 24": the date itself is read next.
      every = 'year'
      take(i)
    } else if (w === 'every' && ORDINAL.test(next) && dayNumber(next)! <= 31) {
      every = 'month'
      take(i)
    } else if (w === 'every') {
      // "every mon wed", "every mon and thu", "every mon, wed"
      const { days, end } = weekdaysAt(lower, i + 1)
      if (days.length > 0) {
        repeat = days
        takeTo(end)
        i = end - 1
      }
    } else if (weekday(w) !== null) {
      const ahead = (weekday(w)! - weekdayOf(now) + 7) % 7
      day = addDays(
        startOfDay(now),
        ahead === 0 && lower[i - 1] === 'next' ? 7 : ahead,
      )
      take(i, ...(/^(next|this)$/.test(lower[i - 1] ?? '') ? [i - 1] : []))
    } else if (
      (month(w) !== null && dayNumber(next) !== null) ||
      (dayNumber(w) !== null && month(next) !== null)
    ) {
      // "dec 24", "24. dec" or "24th december", with a year after it or not.
      const [m, d] = month(w) !== null ? [w, next] : [next, w]
      const year = /^\d{4}$/.test(lower[i + 2] ?? '') ? +lower[i + 2] : null
      const date = year
        ? exactDate(year, month(m)!, dayNumber(d)!)
        : calendarDate(month(m)!, dayNumber(d)!, now)
      // One that doesn't exist, like Feb 30, stays in the title to be seen.
      if (date) {
        day = date
        take(i, i + 1, ...(year ? [i + 2] : []))
        if (year) i += 2
      }
    } else if (last && endOfPeriod(lower, i, now)) {
      const { day: end, words } = endOfPeriod(lower, i, now)!
      const at = Array.from({ length: words }, (_, k) => i + k)
      until = { day: end, at, before }
      i += words - 1
    } else if (
      (w === 'the' && ORDINAL.test(next)) ||
      (every === 'month' && ORDINAL.test(w))
    ) {
      // "On the 5th": this month's, or the next one that has such a day.
      const at = w === 'the' ? i + 1 : i
      for (let ahead = 0; ahead < 12; ahead++) {
        const m = new Date(now.getFullYear(), now.getMonth() + ahead, 1)
        const d = exactDate(
          m.getFullYear(),
          m.getMonth(),
          dayNumber(lower[at])!,
        )
        if (!d || d < startOfDay(now)) continue
        day = d
        take(i, at)
        // "The 5th of every month", "every 5th of the month".
        const [of, which, unit] = lower.slice(at + 1, at + 4)
        if (
          of === 'of' &&
          unit === 'month' &&
          (/^(every|each)$/.test(which) || (every && which === 'the'))
        ) {
          every = 'month'
          take(at + 1, at + 2, at + 3)
          i = at + 3
        } else i = at
        break
      }
    } else if (
      w === 'in' &&
      amount(next) !== null &&
      daysAhead(amount(next)!, lower[i + 2] ?? '', now)
    ) {
      day = daysAhead(amount(next)!, lower[i + 2], now)
      take(i, i + 1, i + 2)
      i += 2
    } else if ((w === 'in' || w === 'for') && lengthAt(lower, i + 1)) {
      const { minutes, words } = lengthAt(lower, i + 1)!
      const at = Array.from({ length: words + 1 }, (_, k) => i + k)
      if (w === 'in') {
        inMinutes = minutes
        take(...at)
      } else lasts ??= { minutes, at }
      i += words
    } else if (
      /^(noon|midday|midnight)$/.test(w) &&
      (/^(at|by|from|to|until|till|-|–)$/.test(lower[i - 1] ?? '') ||
        pausesAt(i + 1))
    ) {
      const time = w === 'midnight' ? 0 : 12 * 60
      if (start === null) {
        start = time
        midnight = time === 0
      } else end ??= time
      take(i)
    } else if (
      /^(to|until|till|-|–)$/.test(next) &&
      clock(w) === null &&
      range(`${w}-${lower[i + 2] ?? ''}`) &&
      (lower[i - 1] === 'from' || pausesAt(i + 3))
    ) {
      // "From 9 to 5": the same as 9-5.
      ;[start, end] = range(`${w}-${lower[i + 2]}`)!
      either = couldBeEither(w) && !/[ap]m$/.test(lower[i + 2])
      take(i, i + 1, i + 2)
      i += 2
    } else if (range(w)) {
      ;[start, end] = range(w)!
      // "7-8pm" already moved the 7 to the evening, and "7-8am" keeps it
      // in the morning.
      const [from, to] = w.split(/[-–]/)
      either = couldBeEither(from) && !/[ap]m$/.test(to)
      take(i)
    } else {
      // "4pm" or "16:30", or "4 pm" written apart.
      const apart = /^(am|pm)$/.test(next) ? clock(w + next) : null
      const time = clock(w) ?? apart
      if (time === null) continue
      let last = apart !== null ? i + 1 : i
      take(i, last)
      if (start === null) {
        start = time
        either = apart === null && couldBeEither(w)
      } else end ??= time
      // "9am to 11am", "2pm - 4"
      const after = lower[last + 2] ?? ''
      const until = /^(to|until|till|-|–)$/.test(lower[last + 1] ?? '')
        ? (clock(after) ?? clock(after, true))
        : null
      if (until !== null) {
        end = until
        take(last + 1, last + 2)
        last += 2
      }
      i = last
    }
    // "Until friday" is the last day of something that repeats.
    if (last && day && day !== before) until = { day, at: [], before }
  }
  const repeats = every !== undefined || repeat.length > 0 || weeks
  if (until && repeats) {
    take(...until.at)
    if (until.at.length === 0) day = until.before
  }

  // A length needs a start and no other end. A day or more is left alone.
  if (lasts && (end !== null || (start === null && inMinutes === null))) {
    lasts = null
  }
  if (lasts && lasts.minutes >= 24 * 60) lasts = null
  if (lasts) take(...lasts.at)

  // Link words go with the date or time beside them: "at 4pm", "for fri".
  lower.forEach((w, i) => {
    // Not in "9am for 2 days" or "4pm for a friend", where it goes on.
    const goesOn = w === 'for' && amount(lower[i + 1] ?? '') !== null
    if (goesOn && !used.has(i + 1)) return
    if (LINKS.has(w) && (used.has(i + 1) || used.has(i - 1))) used.add(i)
  })

  const counted = countdownAt(lower, used)
  const often = repeats && every !== 'month' && every !== 'year'
  if (!often) take(...counted)

  // "Dentist, tue 4pm" goes on with when it is after the comma.
  const rest = words
    .filter((_, i) => !used.has(i))
    .join(' ')
    .replace(/,$/, '')
  const title = rest.charAt(0).toUpperCase() + rest.slice(1)
  if (!title) return null

  const named = {
    title,
    ...(effort ? { effort } : {}),
    ...(counted.length > 0 && !often ? { countdown: true } : {}),
  }
  if (inMinutes !== null) {
    const at = new Date(now.getTime() + inMinutes * 60_000)
    at.setSeconds(0, 0)
    if (Number.isNaN(at.getTime()) || at.getFullYear() > 9999) return null
    if (lasts) {
      const to = new Date(at.getTime() + lasts.minutes * 60_000)
      return { kind: 'block', ...named, start: at, end: to }
    }
    return { kind: 'reminder', ...named, at }
  }
  if (start === null) return null

  // "2pm to 4" means 4pm, and "10-2" ends at 2pm.
  if (end !== null && end <= start && end < 12 * 60 && end + 12 * 60 > start) {
    end += 12 * 60
  }

  // The same time twice, as in "4pm-4pm", is no stretch of time.
  if (end === start) end = null

  // "Tonight 7" is in the evening, and so is "today 7" said once 7 in the
  // morning is over, as long as the evening one is still to come.
  const over = (d: Date) => atTime(d, end ?? start!) <= now
  if (
    either &&
    (tonight ||
      (day?.getTime() === startOfDay(now).getTime() &&
        !repeats &&
        over(day) &&
        atTime(day, start + 12 * 60) > now))
  ) {
    start += 12 * 60
    // The end moves with it, past midnight for "tonight 11-1".
    if (end !== null) end = (end + 12 * 60) % (24 * 60)
  }

  // A repeating entry starts from the day given or today. Otherwise, with no day given, the
  // time is the next one to come: today or tomorrow.
  // "Friday midnight" is where Friday ends.
  let base = day ?? startOfDay(now)
  if (midnight && day) base = addDays(day, 1)
  const tooLate = atTime(startOfDay(now), start) <= now
  let by: Repeat['by']
  if (repeats) {
    base = day ?? startOfDay(now)
    if (nth && (every === 'month' || every === 'year'))
      ({ day: base, by } = nextNth(nth, base))
    else if (!every && repeat.length === 0)
      repeat = [weekdayOf(base) as Weekday]
    else if (interval && (!every || every === 'day')) {
      // The weeks or days between are counted from the next one to come.
      if (!day && tooLate) base = addDays(base, 1)
      while (!every && !repeat.includes(weekdayOf(base) as Weekday)) {
        base = addDays(base, 1)
      }
    }
  } else if (!day && atTime(base, start) <= now) base = addDays(base, 1)
  const again = {
    ...(every ? { every } : repeat.length > 0 ? { days: repeat } : {}),
    ...(by ? { by } : {}),
    ...(repeats && interval ? { interval } : {}),
    ...(until && repeats ? { until: dayKey(until.day) } : {}),
  }
  if (lasts) end = (start + lasts.minutes) % (24 * 60)

  if (end !== null) {
    const from = atTime(base, start)
    let to = atTime(base, end)
    if (to <= from) to = addDays(to, 1)
    return { kind: 'block', ...named, start: from, end: to, ...again }
  }
  return { kind: 'reminder', ...named, at: atTime(base, start), ...again }
}
