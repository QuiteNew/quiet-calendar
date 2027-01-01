import { withoutOldTimes } from '../checklists/mergeChecks.ts'
import { dayKey, fromDayKey } from './dates.ts'
import { isRepeating } from './recurrence.ts'
import { isRecent } from './bin.ts'
import type {
  Binned,
  CalendarData,
  Checklist,
  ChecklistItem,
  DayChecks,
  Reminder,
  SyncKind,
  TimeBlock,
} from './types.ts'

/*
 * Checks that an entry read from outside, from a backup file or another
 * device, has every field the app relies on, of the right type. Without
 * them a single damaged entry could stop the calendar from opening.
 */

/** A send-again interval longer than a day is refused, as in the form. */
export const MAX_FOLLOW_UP_MINUTES = 24 * 60
const DAY_MS = 24 * 60 * 60 * 1000

/** The longest something that repeats can be when it is for whole days. */
export const MAX_REPEATING_DAYS = 31
/** The longest before a time block that the form lets it alert, a year. */
export const MAX_ALERT_MINUTES = 365 * 24 * 60
/** The longest before an all-day block that its alert can be. */
export const MAX_DAYS_BEFORE = 28

type Fields = Record<string, unknown>

const isObject = (v: unknown): v is Fields =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0
const isTime = (v: unknown): v is string =>
  typeof v === 'string' && Number.isFinite(Date.parse(v))
const isWhole = (v: unknown, min: number, max: number) =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max
const isMinutes = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0
const isYesNo = (v: unknown) => typeof v === 'boolean'
const optional = (v: unknown, check: (v: unknown) => boolean) =>
  v === undefined || check(v)

/** The range of days the forms allow and entries from outside may use. */
export const FIRST_DAY = '1970-01-01'
export const LAST_DAY = '9999-12-31'

/** A real local date written as 2026-12-21, from 1970 on. */
export function isDayKey(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  return v >= FIRST_DAY && dayKey(fromDayKey(v)) === v
}

const isDayList = (v: unknown) => Array.isArray(v) && v.every(isDayKey)
const isWeekdays = (v: unknown) =>
  Array.isArray(v) && v.length <= 7 && v.every((d) => isWhole(d, 0, 6))
const isChangeTime = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const isNote = (v: unknown) => typeof v === 'string'

function isFollowUp(v: unknown) {
  return (
    isObject(v) &&
    isWhole(v.everyMinutes, 1, MAX_FOLLOW_UP_MINUTES) &&
    isWhole(v.times, 1, 10)
  )
}

/** A time of day written as 21:00. */
const isClockTime = (v: unknown) =>
  typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

const isAlertOn = (v: unknown) =>
  isObject(v) &&
  isWhole(v.daysBefore, 0, MAX_DAYS_BEFORE) &&
  isClockTime(v.time)

/** The most days, weeks, months or years between two times of an entry. */
export const MAX_INTERVAL = 99
const isInterval = (v: unknown) => isWhole(v, 1, MAX_INTERVAL)

export function isReminder(v: unknown): v is Reminder {
  return (
    isObject(v) &&
    isText(v.id) &&
    isText(v.title) &&
    isTime(v.at) &&
    optional(v.description, isNote) &&
    optional(v.days, isWeekdays) &&
    // One only a newer version knows is kept, and shows once.
    optional(v.every, isText) &&
    optional(v.by, isText) &&
    optional(v.interval, isInterval) &&
    optional(v.until, isDayKey) &&
    optional(v.skipped, isDayList) &&
    optional(v.followUp, isFollowUp) &&
    // One only a newer version knows counts as not said.
    optional(v.effort, isText) &&
    optional(v.colour, isText) &&
    optional(v.countdown, isYesNo) &&
    optional(v.zone, isText) &&
    optional(v.snoozed, isText) &&
    optional(v.updatedAt, isChangeTime)
  )
}

export function isBlock(v: unknown): v is TimeBlock {
  if (
    !isObject(v) ||
    !isText(v.id) ||
    !isText(v.title) ||
    !isTime(v.start) ||
    !isTime(v.end) ||
    !optional(v.description, isNote) ||
    !optional(v.days, isWeekdays) ||
    !optional(v.every, isText) ||
    !optional(v.by, isText) ||
    !optional(v.interval, isInterval) ||
    !optional(v.until, isDayKey) ||
    !optional(v.skipped, isDayList) ||
    !optional(v.alertMinutesBefore, isMinutes) ||
    !optional(v.alertEarlier, isMinutes) ||
    !optional(v.allDay, isYesNo) ||
    !optional(v.alertOn, isAlertOn) ||
    !optional(v.alertOnEarlier, isAlertOn) ||
    !optional(v.streak, isYesNo) ||
    !optional(v.rewards, isRewards) ||
    !optional(v.standsFor, isText) ||
    !optional(v.effort, isText) ||
    !optional(v.colour, isText) ||
    !optional(v.countdown, isYesNo) ||
    !optional(v.zone, isText) ||
    !optional(v.updatedAt, isChangeTime)
  ) {
    return false
  }
  const length = Date.parse(v.end) - Date.parse(v.start)
  // Whole days can be an hour longer, when the clocks change in them.
  const longest = v.allDay ? (MAX_REPEATING_DAYS + 0.5) * DAY_MS : DAY_MS
  return length > 0 && (!isRepeating(v) || length <= longest)
}

/** The highest goal a habit can have for a day. */
export const MAX_HABIT_GOAL = 1000
/** And one in stars, which all have to be seen. */
export const MAX_STARS = 10

/** The most times a day a habit can remind. */
export const MAX_HABIT_REMINDERS = 8

const isTrack = (v: unknown) =>
  isObject(v) &&
  isText(v.as) &&
  isWhole(v.goal, 1, MAX_HABIT_GOAL) &&
  optional(v.unit, isNote)

const isAmounts = (v: unknown) =>
  isObject(v) &&
  Object.values(v).every((n) => typeof n === 'number' && n >= 0 && n < Infinity)

const isTexts = (v: unknown) => isObject(v) && Object.values(v).every(isText)

/** Every day of the week is a habit for all days. */
export const MAX_PER_WEEK = 6

const isPerWeek = (v: unknown) => isWhole(v, 1, MAX_PER_WEEK)

const isEarlier = (v: unknown) =>
  Array.isArray(v) &&
  v.every(
    (x) =>
      isObject(x) &&
      optional(x.days, isWeekdays) &&
      optional(x.perWeek, isPerWeek) &&
      isDayKey(x.until),
  )

const isRewards = (v: unknown) =>
  Array.isArray(v) &&
  v.every(
    (x) =>
      isObject(x) &&
      isText(x.id) &&
      isText(x.text) &&
      Number.isInteger(x.at) &&
      (x.at as number) > 0 &&
      isDayKey(x.since) &&
      optional(x.taken, isDayKey),
  )

const isPauses = (v: unknown) =>
  Array.isArray(v) &&
  v.every((x) => isObject(x) && isDayKey(x.from) && optional(x.until, isDayKey))

function isItem(v: unknown): v is ChecklistItem {
  return (
    isObject(v) &&
    isText(v.id) &&
    isText(v.title) &&
    isDayKey(v.since) &&
    optional(v.until, isDayKey) &&
    optional(v.doneOn, isDayKey) &&
    optional(v.track, isTrack) &&
    optional(
      v.reminders,
      (x) =>
        Array.isArray(x) &&
        x.length <= MAX_HABIT_REMINDERS &&
        x.every(isClockTime),
    ) &&
    optional(v.colour, isText) &&
    optional(v.days, isWeekdays) &&
    optional(v.perWeek, isPerWeek) &&
    optional(v.earlier, isEarlier) &&
    optional(v.pauses, isPauses) &&
    optional(v.streak, isYesNo) &&
    optional(v.rewards, isRewards)
  )
}

const KINDS = ['forever', 'period', 'goal', 'block']

export function isChecklist(v: unknown): v is Checklist {
  return (
    isObject(v) &&
    isText(v.id) &&
    isText(v.title) &&
    KINDS.includes(v.kind as string) &&
    // A period and a goal are shown by their first and last day.
    (v.kind === 'forever' || v.kind === 'block'
      ? optional(v.from, isDayKey) && optional(v.to, isDayKey)
      : isDayKey(v.from) && isDayKey(v.to)) &&
    optional(v.block, isText) &&
    optional(v.remindAt, isClockTime) &&
    optional(v.remindBefore, isYesNo) &&
    optional(v.streak, isYesNo) &&
    Array.isArray(v.items) &&
    v.items.every(isItem) &&
    optional(v.updatedAt, isChangeTime)
  )
}

export function isChecks(v: unknown): v is DayChecks {
  return (
    isObject(v) &&
    isText(v.checklist) &&
    isDayKey(v.day) &&
    v.id === `${v.checklist}@${v.day}` &&
    Array.isArray(v.done) &&
    v.done.every(isText) &&
    optional(v.amounts, isAmounts) &&
    optional(v.texts, isTexts) &&
    optional(v.rest, isYesNo) &&
    optional(v.updatedAt, isChangeTime)
  )
}

/** The check for each kind of entry that syncs. */
export const isEntry: Record<SyncKind, (v: unknown) => boolean> = {
  reminder: isReminder,
  block: isBlock,
  checklist: isChecklist,
  checks: isChecks,
}

const isBinned = (v: unknown): v is Binned =>
  isObject(v) &&
  isChangeTime(v.at) &&
  optional(v.stamp, isChangeTime) &&
  (v.kind === 'item'
    ? isItem(v.entry) && isText(v.list)
    : ['reminder', 'block', 'checklist'].includes(v.kind as string) &&
      isEntry[v.kind as SyncKind](v.entry))

const isDeletion = (v: unknown) =>
  isObject(v) &&
  isText(v.id) &&
  (v.kind as string) in isEntry &&
  isChangeTime(v.updatedAt)

/**
 * Follow-ups further apart than the form now allows were saved by older
 * versions. Such a reminder keeps going off, only without them.
 */
function withoutBadFollowUp(r: unknown) {
  if (isReminder(r) || !isObject(r)) return r
  const rest = { ...r }
  delete rest.followUp
  return isReminder(rest) ? rest : r
}

/**
 * The calendar as saved on this device, with anything damaged left out: an
 * entry the app couldn't show, kept from before backups and sync were
 * checked, would otherwise stop it from opening every time.
 */
export function savedData(saved: unknown, now = Date.now()): CalendarData {
  const s = isObject(saved) ? saved : {}
  const keep = <T>(v: unknown, check: (x: unknown) => boolean) =>
    (Array.isArray(v) ? v.filter(check) : []) as T[]
  const bin = keep<Binned>(s.bin, isBinned).filter((x) => isRecent(x, now))
  return {
    reminders: keep<unknown>(s.reminders, isObject)
      .map(withoutBadFollowUp)
      .filter(isReminder),
    blocks: keep(s.blocks, isBlock),
    checklists: keep(s.checklists, isChecklist),
    checks: withoutOldTimes(keep(s.checks, isChecks)),
    unsynced: keep(s.unsynced, isText),
    deleted: keep(s.deleted, isDeletion),
    ...(bin.length > 0 && { bin }),
  }
}
