/** Monday = 0 … Sunday = 6. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

/** A notification you set yourself, once or on repeat. */
export interface Reminder {
  id: string
  title: string
  description?: string
  /**
   * ISO 8601 timestamp. For a one-off reminder, when it goes off. For a
   * repeating one, the first day it can go off and the time of day it uses.
   */
  at: string
  /** Weekdays to repeat on. Empty or missing means it goes off once. */
  days?: Weekday[]
  /** Send the notification again `times` more times, `everyMinutes` apart. */
  followUp?: { everyMinutes: number; times: number }
}

/** A block of time reserved for something. */
export interface TimeBlock {
  id: string
  title: string
  /** ISO 8601 timestamp. */
  start: string
  /** ISO 8601 timestamp, after `start`. */
  end: string
  /** Notify this many minutes before the block starts (0 = at the start). */
  alertMinutesBefore?: number
}

export interface CalendarData {
  reminders: Reminder[]
  blocks: TimeBlock[]
}
