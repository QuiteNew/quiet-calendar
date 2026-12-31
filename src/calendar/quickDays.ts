import { daysFrom, wholeDays } from './allDay.ts'
import { startOfDay } from './dates.ts'
import type { QuickEntry } from './quickAdd.ts'
import { isRepeating } from './recurrence.ts'
import { MAX_REPEATING_DAYS } from './shape.ts'

/** Reads a line that says a time, as typed at `now`. */
type Read = (text: string, now: Date) => QuickEntry | null

/** Added to a line without a time, to read its day: still to come today. */
const LAST_MINUTE = '23:59'

/** Words between two days, and those that don't say a day by themselves. */
const BETWEEN = /^(to|until|till|through|-|–)$/i
const SMALL = /^(at|on|for|from|to|until|till|the|-|–)$/i

/** "24-28" or "24th-28th", the days of a month named beside it. */
const DATES =
  /^(\d{1,2})(?:st|nd|rd|th|\.)?[-–](\d{1,2})(?:st|nd|rd|th|\.)?,?$/i
const DATE = /^\d{1,2}(?:st|nd|rd|th|\.)?,?$/i

const AMOUNTS = 'a two three four five six seven eight nine ten'.split(' ')

/** Several days in a row, and the line with only the first of them left. */
interface Span {
  days: number
  rest: string[]
  /** Whether it says how many days, instead of the last one. */
  counted?: boolean
}

/**
 * Reads a line about whole days, such as "holiday dec 24 all day", "trip fri to
 * mon", "conference jan 9-11" or "camping fri for 3 days", with `read` for the
 * rest of it. Null for one that has a time, or says neither.
 */
export function readWholeDays(
  text: string,
  now: Date,
  read: Read,
): QuickEntry | null {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const at = words.findIndex(
    (w, i) =>
      /^all-?day,?$/i.test(w) ||
      (/^all$/i.test(w) && /^day,?$/i.test(words[i + 1] ?? '')),
  )
  const said = words.filter(
    (_, i) => at < 0 || i < at || i > at + (/^all$/i.test(words[at]) ? 1 : 0),
  )
  const span = spanIn(said, now, read)
  if (at < 0 && !span) return null
  const line = (span?.rest ?? said).join(' ')
  // With a time as well, that is when it is.
  if (read(line, now)) return null
  const entry = read(`${line} ${LAST_MINUTE}`, now)
  if (entry?.kind !== 'reminder') return null

  const days = span?.days ?? 1
  if (span && isRepeating(entry)) {
    // In "every mon from jan 4 to jun 28" the last day is that of the whole.
    const often =
      entry.every === 'year' || (entry.every === 'month' && span.counted)
    if (!often || days > MAX_REPEATING_DAYS) return null
  }
  const { at: first, ...named } = entry
  const { start, end } = wholeDays(first, days)
  if (!(end.getFullYear() <= 9999)) return null
  return { ...named, kind: 'block', allDay: true, start, end }
}

/** The day that `words` say and nothing else, as said at `now`, or null. */
function dayIn(words: string[], now: Date, read: Read): Date | null {
  if (words.every((w) => SMALL.test(w))) return null
  const entry = read(`x ${words.join(' ')} ${LAST_MINUTE}`, now)
  return entry?.kind === 'reminder' &&
    entry.title === 'X' &&
    !entry.effort &&
    !isRepeating(entry)
    ? startOfDay(entry.at)
    : null
}

/** The first days in a row that `words` say, or null. */
function spanIn(words: string[], now: Date, read: Read): Span | null {
  /** From the day in `from` to the next one that `to` says. */
  const between = (from: string[], to: string[]): number | null => {
    const first = dayIn(from, now, read)
    const last = first && dayIn(to, first, read)
    return last && last >= first ? daysFrom(first, last) + 1 : null
  }
  /** The line with `said` in place of the words from `start` up to `end`. */
  const withOnly = (said: string[], start: number, end: number) => [
    ...words.slice(0, start),
    ...said,
    ...words.slice(end),
  ]
  for (let i = 0; i < words.length; i++) {
    if (BETWEEN.test(words[i])) {
      // The most words that say a day on each side: "24 dec 2026", "fri".
      for (let before = Math.min(3, i); before > 0; before--) {
        const from = words.slice(i - before, i)
        if (!dayIn(from, now, read)) continue
        for (let after = 3; after > 0; after--) {
          const end = i + 1 + after
          const to = words.slice(i + 1, end)
          const days = to.length === after ? between(from, to) : null
          if (days) return { days, rest: withOnly(from, i - before, end) }
        }
        break
      }
    }

    // "24-28", or the same with "to" in between.
    const apart =
      DATE.test(words[i]) &&
      BETWEEN.test(words[i + 1] ?? '') &&
      DATE.test(words[i + 2] ?? '')
    const said = apart ? `${words[i]}-${words[i + 2]}` : words[i]
    const dates = DATES.exec(said)
    if (dates) {
      const [, first, last] = dates
      const next = i + (apart ? 3 : 1)
      const isYear = (w = '') => /^\d{4}$/.test(w)
      // "Jan 9-11", or "9-11 jan" unless a date follows: "9-11 jan 5".
      for (const [at, start, end] of [
        [i - 1, i - 1, next],
        [next, i, next + 1],
      ]) {
        const month = words[at] ?? ''
        if (!/^[a-z]{3,}\.?,?$/i.test(month)) continue
        if (at === next && DATE.test(words[end] ?? '')) continue
        const year = isYear(words[end]) ? [words[end]] : []
        const days = between([month, first, ...year], [month, last, ...year])
        if (!days) continue
        const only = [month, first, ...year]
        return { days, rest: withOnly(only, start, end + year.length) }
      }
    }

    // "Fri-mon" or "24.12.-28.12."
    const ends = words[i].split(/[-–]/)
    if (ends.length === 2 && ends[0] && ends[1]) {
      const days = between([ends[0]], [ends[1]])
      if (days) return { days, rest: withOnly([ends[0]], i, i + 1) }
    }

    // "For 3 days", beside a day.
    const unit = /^(day|week)s?,?$/i.exec(words[i + 2] ?? '')?.[1]
    if (/^for$/i.test(words[i]) && unit) {
      const many = words[i + 1].toLowerCase()
      const n = /^\d{1,3}$/.test(many) ? +many : AMOUNTS.indexOf(many) + 1
      const days = /^week$/i.test(unit) ? n * 7 : n
      const rest = withOnly([], i, i + 3)
      const hasDay = rest.some((_, k) =>
        [1, 2, 3].some((m) => dayIn(rest.slice(k, k + m), now, read)),
      )
      if (days > 0 && hasDay) return { days, rest, counted: true }
    }
  }
  return null
}
