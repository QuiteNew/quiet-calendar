/** Monday = 0 … Sunday = 6. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

/** How much energy something takes. */
export type Effort = 'little' | 'some' | 'lot'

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
  /**
   * Repeats by the day, or every month or year on the date it starts on,
   * instead. In a month too short for that date it is on the last day.
   */
  every?: 'day' | 'month' | 'year'
  /**
   * Every month or year on the weekday it starts on instead of the date: the
   * same one of the month, such as the first Monday, or the last one.
   */
  by?: 'weekday' | 'last'
  /**
   * Repeats only every so many days, weeks, months or years, counted from the
   * one it starts in. Missing means every one.
   */
  interval?: number
  /** The last day a repeating one can be on, as a local date (2026-12-21). */
  until?: string
  /** Days a repeating reminder doesn't go off on, as local dates (2026-12-21). */
  skipped?: string[]
  /** Send the notification again `times` more times, `everyMinutes` apart. */
  followUp?: { everyMinutes: number; times: number }
  /** How much energy it takes, if that was said. */
  effort?: Effort
  /** Its own colour, one of COLOURS. The app's if missing. */
  colour?: string
  /** Whether the Today page counts down the days to it. */
  countdown?: boolean
  /**
   * The time zone its time was set in, such as Europe/Berlin, so the same
   * time on the clock can be found in another. Entries from before this was
   * noted have none.
   */
  zone?: string
  /** The key of the alert this puts off, which isn't sent again itself. */
  snoozed?: string
  /** When this was last changed, in ms. The newer change wins when syncing. */
  updatedAt?: number
}

/** A block of time reserved for something. */
export interface TimeBlock {
  id: string
  title: string
  /** A note shown with the block and in its alert. */
  description?: string
  /** ISO 8601 timestamp. */
  start: string
  /** ISO 8601 timestamp, after `start`. */
  end: string
  /**
   * For whole days, from the first midnight to the one its last day ends with.
   * It is on the same dates in every time zone.
   */
  allDay?: boolean
  /**
   * Weekdays to repeat on, at the same times and for the same length, from
   * the day of `start` on. Empty or missing means it happens once.
   */
  days?: Weekday[]
  /**
   * Repeats by the day, or every month or year on the date it starts on,
   * instead. In a month too short for that date it is on the last day.
   */
  every?: 'day' | 'month' | 'year'
  /**
   * Every month or year on the weekday it starts on instead of the date: the
   * same one of the month, such as the first Monday, or the last one.
   */
  by?: 'weekday' | 'last'
  /**
   * Repeats only every so many days, weeks, months or years, counted from the
   * one it starts in. Missing means every one.
   */
  interval?: number
  /** The last day a repeating one can be on, as a local date (2026-12-21). */
  until?: string
  /** Days a repeating block doesn't happen on, as local dates (2026-12-21). */
  skipped?: string[]
  /** Whether a repeating one is ticked off each time, to keep a streak. */
  streak?: boolean
  /** What that streak earns. */
  rewards?: Reward[]
  /**
   * The repeating block this one is in place of on a day changed by itself.
   * That one's checklists and streak go on with it.
   */
  standsFor?: string
  /** Notify this many minutes before the block starts (0 = at the start). */
  alertMinutesBefore?: number
  /** Notify as well this many minutes before, which is earlier. */
  alertEarlier?: number
  /** For one that is all day, when to notify instead: at a time, as 09:00. */
  alertOn?: { daysBefore: number; time: string }
  /** And an earlier time it notifies at as well. */
  alertOnEarlier?: { daysBefore: number; time: string }
  /** How much energy it takes, if that was said. */
  effort?: Effort
  /** Its own colour, one of COLOURS. The app's if missing. */
  colour?: string
  /** Whether the Today page counts down the days to it. */
  countdown?: boolean
  /**
   * The time zone its time was set in, such as Europe/Berlin, so the same
   * time on the clock can be found in another. Entries from before this was
   * noted have none.
   */
  zone?: string
  /** When this was last changed, in ms. The newer change wins when syncing. */
  updatedAt?: number
}

/** How a habit is tracked when it isn't simply ticked. */
export interface HabitTrack {
  /** What fills up. */
  as: 'bar' | 'ring' | 'ball' | 'glass' | 'stars'
  /** How many make it done for the day. */
  goal: number
  /** What is counted, such as glasses or pages. */
  unit?: string
}

/** Something to tick off on a checklist. */
export interface ChecklistItem {
  id: string
  title: string
  /** The first day it is on the list, as a local date (2026-12-18). */
  since: string
  /** The day it was taken off the list, if it was. Earlier days keep it. */
  until?: string
  /** On a goal checklist, the day it was done. */
  doneOn?: string
  /** For a habit that is counted towards a goal rather than ticked. */
  track?: HabitTrack
  /** For a habit, times of day, as 09:00, to be reminded until it is done. */
  reminders?: string[]
  /** For a habit, its own colour, one of COLOURS. The app's if missing. */
  colour?: string
  /** For a habit, the weekdays it is for (Monday = 0). Every day if missing. */
  days?: number[]
  /** For a habit, how many times a week it is for, on any days, up to 6. */
  perWeek?: number
  /**
   * What it was for before that was changed, oldest first, each up to the day
   * before `until`. Days gone by keep counting the way they did.
   */
  earlier?: { days?: number[]; perWeek?: number; until: string }[]
  /** False for a habit whose streak isn't shown or warned about. */
  streak?: boolean
  /** What its streak earns, or for something to avoid, the days since. */
  rewards?: Reward[]
  /** For a habit, the times it was put on hold, oldest first. */
  pauses?: Pause[]
}

/** Something to treat yourself to once a streak gets to a number. */
export interface Reward {
  id: string
  /** How many in a row earn it, or how many days since. */
  at: number
  text: string
  /** The day it was written down. A longer streak before that doesn't count. */
  since: string
  /** The day it was taken, once it was. */
  taken?: string
}

/** What the habit form sets besides the name. */
export type HabitFields = Pick<
  ChecklistItem,
  | 'track'
  | 'days'
  | 'perWeek'
  | 'colour'
  | 'reminders'
  | 'pauses'
  | 'streak'
  | 'rewards'
>

/** From one day up to the day before another, or until further notice. */
export interface Pause {
  from: string
  until?: string
}

/**
 * A list of things to tick off. One kept forever is ticked every day, each
 * item from the day it was added; one for a period only on the days from
 * `from` to `to`. A goal's items are each ticked once, by its deadline `to`.
 * One for a time block is ticked on each day the block happens.
 */
export interface Checklist {
  id: string
  title: string
  kind: 'forever' | 'period' | 'goal' | 'block'
  /** The first day of a period or goal, as a local date (2026-12-18). */
  from?: string
  /** The last day of a period, or a goal's deadline, included. */
  to?: string
  /** For a list that goes with a time block, the block's id. */
  block?: string
  /**
   * A time of day, as 21:00, for a reminder on each day the list runs while
   * something on it is still unticked.
   */
  remindAt?: string
  /**
   * For a list that goes with a time block: reminds the day before instead, to
   * pack for what starts tomorrow.
   */
  remindBefore?: boolean
  /** False when the streaks of its items aren't shown or warned about. */
  streak?: boolean
  items: ChecklistItem[]
  times?: ListTimes
  /** When this was last changed, in ms. The newer change wins when syncing. */
  updatedAt?: number
}

/** When each part of a checklist was changed, to put two devices' together. */
export interface ListTimes {
  /** The `updatedAt` these times are for, as in TickTimes. */
  of: number
  /** For every part not named here. */
  base: number
  /** By part, also for items no longer there. */
  parts: Record<string, number>
}

/** When each item on a day was changed, to put two devices' ticks together. */
export interface TickTimes {
  /**
   * The `updatedAt` these times are for. An app from before them changes the
   * record without them, which shows by the two no longer being the same.
   */
  of: number
  /** For every item not named here. */
  base: number
  /** By item, also for ones no longer ticked. */
  items: Record<string, number>
  /** For the day being a day off or not. */
  rest?: number
}

/** The items ticked on one checklist on one day. */
export interface DayChecks {
  /** The checklist and the day, as `every-day@2026-12-18`. */
  id: string
  checklist: string
  /** A local date, 2026-12-18. */
  day: string
  /** Ids of the items done. */
  done: string[]
  /** How far counted habits got, by their id. */
  amounts?: Record<string, number>
  /** What was written down that day, by the id of its place. */
  texts?: Record<string, string>
  /** A day off: what isn't ticked that day doesn't count as missed. */
  rest?: boolean
  times?: TickTimes
  /** When this was last changed, in ms. The newer change wins when syncing. */
  updatedAt?: number
}

export type EntryKind = 'reminder' | 'block'

/** Every kind of entry that syncs. */
export type SyncKind = EntryKind | 'checklist' | 'checks'

/** An entry deleted on this device that the sync server hasn't heard about. */
export interface Deletion {
  id: string
  kind: SyncKind
  updatedAt: number
}

export interface CalendarData {
  reminders: Reminder[]
  blocks: TimeBlock[]
  /** Ids added, changed or deleted here since the last sync. */
  unsynced: string[]
  /** Deletions not yet sent to the sync server. */
  deleted: Deletion[]
  checklists: Checklist[]
  /** What was ticked on each checklist, one record per checklist and day. */
  checks: DayChecks[]
  /** What was deleted lately, the latest first. Only kept on this device. */
  bin?: Binned[]
}

/** Something deleted that can still be put back. */
export type Binned = {
  /** When this device saw it go, in ms. */
  at: number
  /** The change time of its deletion, for a version after it. */
  stamp?: number
} & (
  | { kind: 'reminder'; entry: Reminder }
  | { kind: 'block'; entry: TimeBlock }
  | { kind: 'checklist'; entry: Checklist }
  /** An item or a habit, taken off the list with this id. */
  | { kind: 'item'; entry: ChecklistItem; list: string }
)
