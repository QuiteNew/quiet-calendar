/** The parts of a repeat rule of an .ics file that say which days it means. */
export interface RepeatRule {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'
  interval: number
  count: number | null
  /** The day weeks start on, 0 for Sunday, which "every 2 weeks" goes by. */
  weekStart: number
  byMonth: number[]
  byMonthDay: number[]
  byYearDay: number[]
  /** Weekdays, 0 for Sunday, with which one of the month or year: -1 is last. */
  byDay: { weekday: number; nth: number }[]
  bySetPos: number[]
}

/** A day as a count of days since 1970, which has no clock changes in it. */
export const dayNumber = (year: number, month: number, day: number) =>
  Math.round(Date.UTC(year, month, day) / 86_400_000)

const partsOf = (day: number) => {
  const d = new Date(day * 86_400_000)
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    date: d.getUTCDate(),
    weekday: d.getUTCDay(),
  }
}

/** The number of the period `day` is in: which day, week, month or year. */
function periodOf(rule: RepeatRule, day: number) {
  const { year, month, weekday } = partsOf(day)
  switch (rule.freq) {
    case 'DAILY':
      return day
    case 'WEEKLY':
      // The week is counted by its first day.
      return Math.floor((day - ((weekday - rule.weekStart + 7) % 7)) / 7)
    case 'MONTHLY':
      return year * 12 + month
    case 'YEARLY':
      return year
  }
}

/** The first and last day of period `n`; `day` is a day of the first one. */
function daysOfPeriod(rule: RepeatRule, n: number, day: number) {
  switch (rule.freq) {
    case 'DAILY':
      return [n, n]
    case 'WEEKLY': {
      const first = day - ((partsOf(day).weekday - rule.weekStart + 7) % 7)
      const from = first + (n - periodOf(rule, day)) * 7
      return [from, from + 6]
    }
    case 'MONTHLY':
      return [
        dayNumber(Math.floor(n / 12), n % 12, 1),
        dayNumber(Math.floor(n / 12), (n % 12) + 1, 1) - 1,
      ]
    case 'YEARLY':
      return [dayNumber(n, 0, 1), dayNumber(n + 1, 0, 1) - 1]
  }
}

/** Whether `value`, or its place from the end as a negative, is in `list`. */
const isIn = (list: number[], value: number, length: number) =>
  list.includes(value) || list.includes(value - length - 1)

/** Whether `day` is one the rule means, apart from its interval and count. */
function matches(rule: RepeatRule, start: number, day: number): boolean {
  const { year, month, date, weekday } = partsOf(day)
  if (rule.byMonth.length > 0 && !rule.byMonth.includes(month + 1)) return false
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const yearLength = leap ? 366 : 365
  const monthLength =
    month === 1 ? (leap ? 29 : 28) : [3, 5, 8, 10].includes(month) ? 30 : 31
  const yearDay = day - dayNumber(year, 0, 1) + 1

  if (rule.byYearDay.length > 0 && !isIn(rule.byYearDay, yearDay, yearLength)) {
    return false
  }
  if (rule.byMonthDay.length > 0 && !isIn(rule.byMonthDay, date, monthLength)) {
    return false
  }
  if (rule.byDay.length > 0) {
    // "The 2nd Monday" is of the month, or of the year in a yearly rule
    // that names no month.
    const ofYear = rule.freq === 'YEARLY' && rule.byMonth.length === 0
    const place = ofYear ? yearDay : date
    const length = ofYear ? yearLength : monthLength
    const nth = Math.ceil(place / 7)
    const fromEnd = -Math.ceil((length - place + 1) / 7)
    return rule.byDay.some(
      (x) =>
        x.weekday === weekday &&
        (x.nth === 0 || x.nth === nth || x.nth === fromEnd),
    )
  }
  if (rule.byMonthDay.length > 0 || rule.byYearDay.length > 0) return true

  // Nothing says which day of the period, so it is the one of the start.
  const first = partsOf(start)
  if (rule.freq === 'WEEKLY') return weekday === first.weekday
  if (rule.freq === 'MONTHLY') return date === first.date
  if (rule.freq === 'YEARLY') {
    const sameMonth = rule.byMonth.length > 0 || month === first.month
    return sameMonth && date === first.date
  }
  return true
}

/**
 * The days a rule means from its `start` to `last`, in order, leaving out
 * those before `from`. It goes through the calendar period by period, so no
 * rule, however odd, keeps it going past the last day.
 */
export function daysOfRule(
  rule: RepeatRule,
  start: number,
  from: number,
  last: number,
): number[] {
  const days: number[] = []
  const interval = Math.max(1, Math.floor(rule.interval) || 1)
  const first = periodOf(rule, start)
  let n = first
  // Without a count nothing depends on the periods before `from`.
  if (rule.count === null && from > start) {
    const skipped = Math.floor((periodOf(rule, from) - first) / interval)
    n += Math.max(0, skipped) * interval
  }
  let counted = 0
  for (; ; n += interval) {
    const [begin, end] = daysOfPeriod(rule, n, start)
    if (begin > last) return days
    let found: number[] = []
    for (let day = begin; day <= end; day++) {
      if (matches(rule, start, day)) found.push(day)
    }
    if (rule.bySetPos.length > 0) {
      found = found.filter((_, i) => isIn(rule.bySetPos, i + 1, found.length))
    }
    for (const day of found) {
      if (day < start) continue
      if (day > last) return days
      if (rule.count !== null && ++counted > rule.count) return days
      if (day >= from) days.push(day)
    }
  }
}
