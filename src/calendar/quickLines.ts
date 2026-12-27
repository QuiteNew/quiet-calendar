import { addDays, dayKey } from './dates.ts'
import { parseQuickEntry, type QuickEntry } from './quickAdd.ts'
import { isRepeating, repeatDays } from './recurrence.ts'

/** One of several lines typed at once, and the entry it makes. */
export interface QuickLine {
  /** The line as it was typed. */
  text: string
  /** Missing when it can't be one, with what is wrong in `problem`. */
  entry?: QuickEntry
  problem?: string
}

/** When the entry is first on, whichever kind it is. */
export const firstOf = (entry: QuickEntry): Date =>
  entry.kind === 'block' ? entry.start : entry.at

/** Whether its last day comes before it was ever on. */
function neverIsOn(entry: QuickEntry): boolean {
  if (!isRepeating(entry) || !entry.until) return false
  const first = firstOf(entry)
  if (entry.until < dayKey(first)) return true
  // Its first time is in the weeks up to the next one it is on, or never.
  const soon = addDays(first, 7 * (entry.interval ?? 1))
  return repeatDays(entry, first, first, soon).length === 0
}

/**
 * Reads several lines, each like the ones typed in the form. One that says no
 * time gets `time`, such as 09:00, on the day it says or the next one to come.
 * Empty lines and the dashes and boxes of a pasted list are left out.
 */
export function parseLines(
  text: string,
  time: string,
  now = new Date(),
): QuickLine[] {
  return text
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*•–]\s+)?(?:\[[ xX]?\]\s*)?/, ''))
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const entry =
        parseQuickEntry(line, now) ?? parseQuickEntry(`${line} ${time}`, now)
      if (!entry) return { text: line, problem: 'Say what it is as well.' }
      if (neverIsOn(entry)) {
        return { text: line, problem: 'Its last day is before it starts.' }
      }
      return { text: line, entry }
    })
}
