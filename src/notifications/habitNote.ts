import type { ChecklistItem, DayChecks } from '../calendar/types.ts'
import { amountOn, countsUp } from '../checklists/checklist.ts'
import type { SnoozeNote } from './snooze.ts'

/** A habit to note down from its reminder, and the day it is for. */
export interface HabitNote {
  id: string
  day: string
}

/** What was pressed on a notification. */
export interface Pressed {
  /** The button that notes this habit down. */
  habit?: HabitNote
  /** The reminder of the line about this day. */
  line?: string
  /** The button that puts this alert off. */
  snooze?: SnoozeNote
}

/** A reminder for the desktop app to show, with what each press on it means. */
export interface Shown extends Pick<Pressed, 'line'> {
  title: string
  body: string
  buttons: (Omit<Pressed, 'line'> & { text: string })[]
}

/** What the button on a habit's reminder can say. */
export const NOTE_BUTTONS = ['Done', 'One more'] as const
export type NoteButton = (typeof NOTE_BUTTONS)[number]

/** What it says for `habit`. */
export const noteButton = (habit: ChecklistItem): NoteButton =>
  countsUp(habit) ? 'One more' : 'Done'

/**
 * How much of `habit` is done on `day` once the button on its reminder was
 * pressed: one more of it, or all of it. Null when it was all done before, as
 * a notification can lie there long after that.
 */
export function amountNoted(
  checks: DayChecks[],
  habit: ChecklistItem,
  day: string,
): number | null {
  const goal = habit.track?.goal ?? 1
  const before = amountOn(checks, habit, day)
  if (before >= goal) return null
  return countsUp(habit) ? before + 1 : goal
}
