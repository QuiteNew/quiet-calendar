import { dayKey } from '../calendar/dates.ts'
import { isDayKey } from '../calendar/shape.ts'

/*
 * A stretch of focus with a break after it. Nothing counts down: it is kept as
 * the moment it was started, so it goes on by the clock while the page is
 * reloaded or the app closed, and every open tab shows the same.
 */

/** How long to focus and how long the break after it is, in minutes. */
export interface FocusLengths {
  work: number
  rest: number
}

export interface Focus extends FocusLengths {
  id: string
  /** The day it was started on, as a local date (2026-12-30). */
  day: string
  /** What it is for, when it was started from a time block. */
  title?: string
  /** How much of it was over, in ms, when it last went on. */
  done: number
  /** When it last went on, in ms. Missing while it is paused. */
  since?: number
  /** Whether its minutes were noted down; see log.ts. */
  noted?: true
}

export const USUAL_LENGTHS: FocusLengths = { work: 25, rest: 5 }
/** The most minutes each can be. A break of none leaves it out. */
export const LONGEST: FocusLengths = { work: 240, rest: 60 }

const MINUTE = 60_000

export const isLength = (part: keyof FocusLengths, minutes: unknown) =>
  Number.isInteger(minutes) &&
  (minutes as number) >= (part === 'work' ? 1 : 0) &&
  (minutes as number) <= LONGEST[part]

export const started = (
  id: string,
  { work, rest }: FocusLengths,
  title: string | undefined,
  now: number,
): Focus => ({
  id,
  day: dayKey(new Date(now)),
  work,
  rest,
  ...(title && { title }),
  done: 0,
  since: now,
})

/** How much of it is over at `now`, in ms, break included. */
const elapsed = ({ done, since }: Focus, now: number) =>
  // The clock may have been set back.
  done + (since === undefined ? 0 : Math.max(0, now - since))

export const paused = (focus: Focus, now: number): Focus => ({
  ...focus,
  done: elapsed(focus, now),
  since: undefined,
})

export const resumed = (focus: Focus, now: number): Focus =>
  focus.since === undefined ? { ...focus, since: now } : focus

/** When the stretch and the break end, in ms, or null while it is paused. */
export function focusEnds({ work, rest, done, since }: Focus) {
  if (since === undefined) return null
  const end = since - done + work * MINUTE
  return { work: end, rest: end + rest * MINUTE }
}

export interface FocusNow {
  part: keyof FocusLengths
  /** How much of this part is left and how long all of it is, in ms. */
  left: number
  of: number
}

/** Where `focus` is at `now`, or null once the break is over as well. */
export function focusAt(focus: Focus, now: number): FocusNow | null {
  const work = focus.work * MINUTE
  const rest = focus.rest * MINUTE
  const over = elapsed(focus, now)
  if (over < work) return { part: 'work', left: work - over, of: work }
  if (over < work + rest) {
    return { part: 'rest', left: work + rest - over, of: rest }
  }
  return null
}

/** How many whole minutes of `focus` were spent focusing by `now`. */
export const minutesFocused = (focus: Focus, now: number): number =>
  Math.min(focus.work, Math.floor(elapsed(focus, now) / MINUTE))

/** "24:59", counting a second that has begun, so it starts at the full time. */
export function timeLeft(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  const rest = String(seconds % 60).padStart(2, '0')
  return `${Math.floor(seconds / 60)}:${rest}`
}

/** What is kept on the device: the lengths picked last, and what is on. */
export interface SavedFocus {
  lengths: FocusLengths
  focus: Focus | null
}

/** Reads what was saved, leaving out what is damaged. */
export function readFocus(saved: string | null): SavedFocus {
  let kept: Record<string, unknown> = {}
  try {
    kept = Object(JSON.parse(saved ?? '{}'))
  } catch {
    // Starts over with the usual lengths.
  }
  const haveLengths = (x: unknown): x is FocusLengths => {
    const { work, rest } = Object(x) as Record<string, unknown>
    return isLength('work', work) && isLength('rest', rest)
  }
  const isFocus = (x: unknown): x is Focus => {
    const { id, day, title, done, since, noted } = Object(x) as Record<
      string,
      unknown
    >
    return (
      haveLengths(x) &&
      typeof id === 'string' &&
      isDayKey(day) &&
      (title === undefined || typeof title === 'string') &&
      Number.isFinite(done) &&
      (done as number) >= 0 &&
      (since === undefined || Number.isFinite(since)) &&
      (noted === undefined || noted === true)
    )
  }
  return {
    lengths: haveLengths(kept.lengths) ? kept.lengths : USUAL_LENGTHS,
    focus: isFocus(kept.focus) ? kept.focus : null,
  }
}
