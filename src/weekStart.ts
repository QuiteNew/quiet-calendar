import { setFirstWeekday } from './calendar/dates'
import { keepNativeCopy } from './nativeCopy'
import { readLocally, saveLocally } from './localSave'

export type WeekStart = 'monday' | 'sunday'

export const WEEK_START_KEY = 'quiet-calendar:week-start'

/**
 * The day weeks start on: the one picked in Settings, or else the one the
 * device's language uses, or Monday when it doesn't say.
 */
export function savedWeekStart(): WeekStart {
  const saved = readLocally(WEEK_START_KEY)
  if (saved === 'monday' || saved === 'sunday') return saved
  try {
    // getWeekInfo isn't in every browser yet; firstDay 7 means Sunday.
    const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number }
    }
    return locale.getWeekInfo?.().firstDay === 7 ? 'sunday' : 'monday'
  } catch {
    return 'monday'
  }
}

/** Makes the calendar's weeks start on `day`. */
export function applyWeekStart(day: WeekStart): void {
  setFirstWeekday(day === 'sunday' ? 6 : 0)
}

/** Switches the day weeks start on and remembers it. */
export function chooseWeekStart(day: WeekStart): void {
  saveLocally(WEEK_START_KEY, day)
  keepNativeCopy(WEEK_START_KEY, day)
  applyWeekStart(day)
}

export const WEEK_NUMBERS_KEY = 'quiet-calendar:week-numbers'

/** Whether the weeks show their number. They don't until it is asked for. */
export const savedWeekNumbers = (): boolean =>
  readLocally(WEEK_NUMBERS_KEY) === 'on'

export function chooseWeekNumbers(on: boolean): void {
  const value = on ? 'on' : 'off'
  saveLocally(WEEK_NUMBERS_KEY, value)
  keepNativeCopy(WEEK_NUMBERS_KEY, value)
}
