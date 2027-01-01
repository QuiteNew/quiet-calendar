import { addDays, dayKey, formatTime, shortDay, startOfDay } from './dates.ts'
import {
  blockTimes,
  blocksAround,
  isRepeating,
  type Repeat,
} from './recurrence.ts'
import type { TimeBlock } from './types.ts'

/** How far ahead the times of something that repeats are looked through. */
const DAYS_AHEAD = 92

interface Time {
  start: Date
  end: Date
}

/** A time of another block that runs into the one being made. */
export interface Overlap extends Time {
  title: string
  id: string
}

/** What is known of a block while its sheet is being filled in. */
export type Draft = Pick<TimeBlock, 'start' | 'end'> & Repeat

const meet = (a: Time, b: Time) => a.start < b.end && b.start < a.end

/**
 * `blocks` without the one whose sheet is open, or when that is for a single
 * day of it, without that day.
 */
export const besides = (
  blocks: TimeBlock[],
  id: string | undefined,
  onlyOn?: Date,
): TimeBlock[] =>
  blocks.flatMap((b) => {
    if (b.id !== id) return [b]
    if (!onlyOn) return []
    return [{ ...b, skipped: [...(b.skipped ?? []), dayKey(onlyOn)] }]
  })

/**
 * The times `others` have from `from` to `to`, by start. What is all day, like
 * a birthday or a holiday, doesn't take the hours of its days.
 */
const timesOf = (others: TimeBlock[], from: Date, to: Date): Overlap[] =>
  blocksAround(others, +from, +to)
    .filter((b) => !b.allDay)
    .flatMap((b) =>
      blockTimes(b, from, to).map((time) => ({
        ...time,
        id: b.id,
        title: b.title,
      })),
    )
    .sort((a, b) => +a.start - +b.start)

/**
 * What `draft` runs into, by start. One that repeats is looked through for
 * three months, from now on or from when it begins.
 */
export function overlapsOf(
  draft: Draft,
  others: TimeBlock[],
  now: Date,
): Overlap[] {
  const [start, end] = [new Date(draft.start), new Date(draft.end)]
  if (!(end > start)) return []
  const repeating = isRepeating(draft)
  const from = repeating && start < now ? startOfDay(now) : start
  const to = repeating ? addDays(from, DAYS_AHEAD) : end
  const own = blockTimes({ ...draft, id: '', title: '' }, from, to)
  const last = own.at(-1)
  if (!last) return []
  const found: Overlap[] = []
  let next = 0
  for (const time of timesOf(others, own[0].start, last.end)) {
    // Its own times come one after the other, so those over by now are done
    // with. None is longer than the day between two of them.
    while (next < own.length && own[next].end <= time.start) next++
    if (next < own.length && meet(own[next], time)) found.push(time)
  }
  return found
}

/**
 * When the same length of time is free next on the day of `draft`, or null
 * when nothing is left of it, or it is over.
 */
export function nextFree(
  draft: Draft,
  others: TimeBlock[],
  now: Date,
): Date | null {
  const [start, end] = [new Date(draft.start), new Date(draft.end)]
  const length = +end - +start
  const midnight = addDays(startOfDay(start), 1)
  if (!(length > 0) || start < now) return null
  const until = end <= midnight ? midnight : addDays(midnight, 1)
  let at = start
  for (const time of timesOf(others, start, until)) {
    if (meet({ start: at, end: new Date(+at + length) }, time)) at = time.end
  }
  return at < midnight && +at + length <= +until ? at : null
}

const quoted = (title: string) => `“${title}”`

/** Says what it runs into: "Overlaps with “Gym”, 7:00 PM – 8:00 PM." */
export function overlapLabel(found: Overlap[], repeating: boolean): string {
  const [first] = found
  if (!first) return ''
  const time = `${formatTime(first.start)} – ${formatTime(first.end)}`
  if (repeating) {
    const more = found.length - 1
    const also =
      more === 0
        ? ''
        : `, and ${more === 1 ? 'once more' : `${more} more times`} within three months`
    return `Overlaps with ${quoted(first.title)} on ${shortDay(dayKey(first.start))}, ${time}${also}.`
  }
  const titles = [...new Map(found.map((x) => [x.id, x.title])).values()]
  if (titles.length === 1) return `Overlaps with ${quoted(titles[0])}, ${time}.`
  const [one, two, ...rest] = titles
  return rest.length === 0
    ? `Overlaps with ${quoted(one)} and ${quoted(two)}.`
    : `Overlaps with ${quoted(one)}, ${quoted(two)} and ${rest.length} more.`
}
