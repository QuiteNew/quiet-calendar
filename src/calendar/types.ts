/** A one-off reminder at a specific moment. */
export interface Reminder {
  id: string
  title: string
  /** ISO 8601 timestamp. */
  at: string
  /** ISO 8601 timestamp of when the reminder went off, once it has. */
  notifiedAt?: string
}

/** A block of time reserved for something. */
export interface TimeBlock {
  id: string
  title: string
  /** ISO 8601 timestamp. */
  start: string
  /** ISO 8601 timestamp, after `start`. */
  end: string
}

export interface CalendarData {
  reminders: Reminder[]
  blocks: TimeBlock[]
}
