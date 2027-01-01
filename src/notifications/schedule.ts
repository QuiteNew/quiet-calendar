import { alertsBefore, alertsOn } from '../calendar/alertTimes.ts'
import { daysLong, lastDayOf } from '../calendar/allDay.ts'
import {
  addDays,
  dayKey,
  formatTime,
  isSameDay,
  shortDay,
  startOfDay,
} from '../calendar/dates.ts'
import { aheadLabel } from '../calendar/day.ts'
import { blockTimes, firingsBetween } from '../calendar/recurrence.ts'
import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  Reminder,
  TimeBlock,
} from '../calendar/types.ts'
import {
  LINE,
  STREAKS,
  amountOn,
  canTickAhead,
  isDone,
  isRestDay,
  itemsOn,
  spanOn,
} from '../checklists/checklist.ts'
import { isWanted, weekLabel } from '../checklists/perWeek.ts'
import { lineOn } from '../daily/dayLine.ts'
import { streakWarning, streaksAtRisk } from '../streaks/streaks.ts'
import { noteButton, type HabitNote, type NoteButton } from './habitNote.ts'

/** Checklists and what was ticked, for their daily reminders. */
export interface Lists {
  checklists: Checklist[]
  checks: DayChecks[]
}

const NO_LISTS: Lists = { checklists: [], checks: [] }

/** One notification to show. */
export interface Alert {
  /** Unique per firing, so the same alert is never shown twice. */
  key: string
  title: string
  body: string
  at: number
  /** What a snoozed copy takes over from the entry itself. */
  entry: Pick<Reminder, 'title' | 'description' | 'followUp'>
  /** For a habit's own reminder, what its button notes down and says. */
  habit?: HabitNote & { button: NoteButton }
  /** For the warning about streaks, the day they would end with. */
  streaks?: string
  /** For the reminder of the line about a day, that day. */
  line?: string
  /**
   * For a block that alerts twice, which time of it this is about: the later
   * alert says all there is to say, and takes the place of the earlier one.
   */
  of?: string
  /** For the end of a stretch of focus or of its break; see focusAlerts.ts. */
  focus?: true
}

/** A goal's reminder on `day`, if it is the deadline or the day before. */
function goalReminder(list: Checklist, day: string): Omit<Alert, 'at'> | null {
  const deadline = list.to!
  const dayBefore = dayKey(addDays(new Date(`${deadline}T12:00`), -1))
  if (day !== deadline && day !== dayBefore) return null
  const left = list.items.filter((x) => !x.until && !x.doneOn).length
  if (left === 0) return null
  const steps = left === 1 ? '1 step' : `${left} steps`
  return {
    key: `checklist:${list.id}@${day}`,
    title: list.title,
    body: `${steps} left, due ${day === deadline ? 'today' : 'tomorrow'}`,
    entry: { title: list.title },
  }
}

/** What a habit's reminder says: how far it has got, if it is counted. */
function habitProgress(habit: ChecklistItem, checks: DayChecks[], day: string) {
  if (!habit.track) {
    const week = weekLabel(checks, habit, day, day)
    return week ? `${week} so far` : 'Not done yet today'
  }
  const { goal, unit } = habit.track
  const amount = amountOn(checks, habit, day)
  return `${amount} of ${goal}${unit ? ` ${unit}` : ''} so far`
}

/**
 * A checklist's reminder on each day in (from, to] that the list runs and
 * still has something left to tick, saying how much, and those of its habits
 * at their own times until they are done. A goal reminds the day before its
 * deadline and on the day itself, while steps are left, and the list of a time
 * block the day before it starts, if that was picked.
 */
function checklistAlerts(
  { checklists, checks }: Lists,
  blocks: TimeBlock[],
  from: number,
  to: number,
): Alert[] {
  const alerts: Alert[] = []
  for (const list of checklists) {
    const timed =
      list.kind !== 'goal' && list.items.some((x) => x.reminders?.length)
    if (!list.remindAt && !timed) continue
    for (
      let day = startOfDay(new Date(from));
      day.getTime() <= to;
      day = addDays(day, 1)
    ) {
      const key = dayKey(day)
      /** The moment of a time of that day, or null when it isn't in range. */
      const momentOf = (time: string) => {
        const [h, m] = time.split(':').map(Number)
        const at = new Date(day).setHours(h, m, 0, 0)
        return at > from && at <= to ? at : null
      }
      const listAt = list.remindAt ? momentOf(list.remindAt) : null
      if (list.kind === 'goal') {
        const due = listAt === null ? null : goalReminder(list, key)
        if (due) alerts.push({ ...due, at: listAt! })
        continue
      }
      const ahead = list.remindBefore && canTickAhead(list, blocks)
      const about = ahead ? dayKey(addDays(day, 1)) : key
      const first = spanOn(list, about, blocks)?.first
      if (!first || isRestDay(checks, list.id, first)) continue
      // The day before is only before the first day of a trip.
      if (ahead && first !== about) continue
      const done = (x: ChecklistItem) => isDone(list, checks, x, first)
      const items = itemsOn(list, about, checks).filter(
        (x) => done(x) || isWanted(checks, x, about),
      )
      const left = items.filter((x) => !done(x))
      if (left.length === 0) continue
      if (listAt !== null) {
        const when = ahead ? 'for tomorrow' : 'today'
        alerts.push({
          key: `checklist:${list.id}@${key}`,
          title: list.title,
          body:
            left.length === items.length
              ? `${left.length === 1 ? '1 thing' : `${left.length} things`} to tick ${when}`
              : `${left.length} of ${items.length} still to tick ${when}`,
          at: listAt,
          entry: { title: list.title },
        })
      }
      for (const habit of left) {
        for (const time of new Set(habit.reminders)) {
          const at = momentOf(time)
          if (at === null) continue
          alerts.push({
            // Later times of the day are the same reminder sent again, so
            // after a night asleep only one of them shows.
            key: `habit:${habit.id}@${key}#${time.replace(':', '')}`,
            title: habit.title,
            body: habitProgress(habit, checks, key),
            at,
            entry: { title: habit.title },
            habit: { id: habit.id, day: key, button: noteButton(habit) },
          })
        }
      }
    }
  }
  return alerts
}

/** The warning about the streaks `day` would end, or null without any. */
function streakAlert(
  { checklists, checks }: Lists,
  blocks: TimeBlock[],
  day: string,
): Omit<Alert, 'at' | 'key'> | null {
  const streaks = streaksAtRisk(checklists, checks, blocks, day)
  if (streaks.length === 0) return null
  const { title, body } = streakWarning(streaks)
  return { title, body, entry: { title, description: body }, streaks: day }
}

/** The reminder to write the line about `day`, or null once there is one. */
function lineAlert(
  checks: DayChecks[],
  day: string,
): Omit<Alert, 'at' | 'key'> | null {
  if (lineOn(checks, day)) return null
  const title = 'One line about today'
  const body = 'What is worth remembering?'
  return { title, body, entry: { title, description: body }, line: day }
}

/**
 * What `alertOn` has to say about each day in (from, to], at the time set for
 * it on the list `id`. A day to come goes by how things are now, so a streak
 * is only warned about there if nothing is missing from it until then.
 */
function onceADay(
  id: string,
  { checklists }: Lists,
  from: number,
  to: number,
  alertOn: (day: string) => Omit<Alert, 'at' | 'key'> | null,
): Alert[] {
  const time = checklists.find((x) => x.id === id)?.remindAt
  if (!time) return []
  const [h, m] = time.split(':').map(Number)
  const alerts: Alert[] = []
  for (
    let day = startOfDay(new Date(from));
    day.getTime() <= to;
    day = addDays(day, 1)
  ) {
    const at = new Date(day).setHours(h, m, 0, 0)
    if (at <= from || at > to) continue
    const alert = alertOn(dayKey(day))
    // With its time, for one moved to later on the same day to come again.
    const key = `${id}@${dayKey(day)}#${time.replace(':', '')}`
    if (alert) alerts.push({ ...alert, key, at })
  }
  return alerts
}

/**
 * Whether there is still something to do about `alert`: the day after, a
 * streak it warned about is kept or lost, and "today" is another day.
 */
export function inTime(alert: Alert, now: number): boolean {
  const day = alert.streaks ?? alert.line
  return !day || day === dayKey(new Date(now))
}

/**
 * The alerts still worth showing among those that went off: a habit's
 * reminder says how far the habit is by now, and is gone once it is done, and
 * so are the warning about streaks and the reminder of the day's line.
 */
export function stillDue(
  alerts: Alert[],
  { checklists, checks }: Lists,
  blocks: TimeBlock[] = [],
  now = Date.now(),
) {
  return alerts.flatMap((alert): Alert[] => {
    if (alert.streaks) {
      const { streaks: day, key, at } = alert
      const left = streakAlert({ checklists, checks }, blocks, day)
      return left && inTime(alert, now) ? [{ ...left, key, at }] : []
    }
    if (alert.line) {
      const written = lineOn(checks, alert.line)
      return !written && inTime(alert, now) ? [alert] : []
    }
    if (!alert.habit) return [alert]
    const { id, day } = alert.habit
    const list = checklists.find((x) => x.items.some((y) => y.id === id))
    const habit = list?.items.find((x) => x.id === id)
    if (!list || !habit || isDone(list, checks, habit, day)) return []
    if (!isWanted(checks, habit, day)) return []
    return [
      {
        ...alert,
        title: habit.title,
        body: habitProgress(habit, checks, day),
        habit: { id, day, button: noteButton(habit) },
      },
    ]
  })
}

/** Ties the two alerts of a block for the same time of it together. */
const tied = (alerts: unknown[], { id }: TimeBlock, start: Date) =>
  alerts.length > 1 ? { of: `${id}@${+start}` } : {}

/** An alert of a block for whole days in (from, to], at a time it has. */
function allDayAlerts(
  block: TimeBlock,
  { daysBefore, time }: NonNullable<TimeBlock['alertOn']>,
  from: number,
  to: number,
): Alert[] {
  const [h, m] = time.split(':').map(Number)
  const first = startOfDay(new Date(from))
  const end = addDays(startOfDay(new Date(to)), daysBefore + 1)
  return blockTimes(block, first, end).flatMap((t) => {
    const at = addDays(t.start, -daysBefore).setHours(h, m, 0, 0)
    if (at <= from || at > to) return []
    const when =
      daysBefore === 0
        ? 'Today'
        : daysBefore === 1
          ? 'Tomorrow'
          : `In ${daysBefore} days, ${shortDay(dayKey(t.start))}`
    const last =
      daysLong(block) > 1 ? `, until ${shortDay(dayKey(lastDayOf(t.end)))}` : ''
    const { id, title, description } = block
    const note = description?.trim()
    return {
      key: `block:${id}@${at}`,
      title,
      body: when + last + (note ? ` · ${note}` : ''),
      at,
      entry: { title, description },
      ...tied(alertsOn(block), block, t.start),
    }
  })
}

/**
 * `alerts` without those that were put off, on this device or another: the
 * reminder made for that comes instead. A reminder that is sent again every few
 * minutes stops with it, and the new one goes on with that.
 */
export function notPutOff(alerts: Alert[], reminders: Reminder[]): Alert[] {
  // At the end of a reminder's key is how often it was sent before. After a
  // habit's it is the time of day, in four digits, and each is on its own.
  const once = (key: string) => key.replace(/#\d\d?$/, '')
  const putOff = new Set(
    reminders.flatMap((r) => (r.snoozed ? [once(r.snoozed)] : [])),
  )
  return alerts.filter((a) => !putOff.has(once(a.key)))
}

/** All alerts due in (from, to], oldest first. */
export function alertsBetween(
  reminders: Reminder[],
  blocks: TimeBlock[],
  from: number,
  to: number,
  lists: Lists = NO_LISTS,
): Alert[] {
  const alerts: Alert[] = []
  for (const r of reminders) {
    for (const f of firingsBetween(r, from, to)) {
      const time = formatTime(new Date(f.occurrence))
      alerts.push({
        key: `${r.id}@${f.occurrence}#${f.followUp}`,
        title: f.followUp > 0 ? `${r.title} (again)` : r.title,
        body: r.description?.trim() || `Reminder · ${time}`,
        at: f.at,
        entry: {
          title: r.title,
          description: r.description,
          followUp: r.followUp,
        },
      })
    }
  }
  for (const b of blocks) {
    if (b.allDay) {
      for (const on of alertsOn(b))
        alerts.push(...allDayAlerts(b, on, from, to))
      continue
    }
    for (const minutes of alertsBefore(b)) {
      const before = minutes * 60_000
      // Times starting in (from, to] once moved earlier by the alert.
      const times = blockTimes(
        b,
        new Date(from + before),
        new Date(to + before + 1),
      )
      for (const t of times) {
        const start = t.start.getTime()
        const at = start - before
        if (at <= from || at > to) continue
        const time = formatTime(t.start)
        const on = isSameDay(new Date(at), t.start)
          ? time
          : `${shortDay(dayKey(t.start))}, ${time}`
        const when =
          minutes === 0
            ? `Starting now · until ${formatTime(t.end)}`
            : `Starts in ${aheadLabel(minutes)} · ${on}`
        const note = b.description?.trim()
        alerts.push({
          key: `block:${b.id}@${at}`,
          title: b.title,
          body: note ? `${when} · ${note}` : when,
          at,
          entry: { title: b.title, description: b.description },
          ...tied(alertsBefore(b), b, t.start),
        })
      }
    }
  }
  alerts.push(...checklistAlerts(lists, blocks, from, to))
  alerts.push(
    ...onceADay(STREAKS, lists, from, to, (day) =>
      streakAlert(lists, blocks, day),
    ),
    ...onceADay(LINE, lists, from, to, (day) => lineAlert(lists.checks, day)),
  )
  return notPutOff(alerts, reminders).sort((a, b) => a.at - b.at)
}
