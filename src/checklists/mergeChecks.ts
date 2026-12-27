import type { DayChecks, TickTimes } from '../calendar/types.ts'

/*
 * A day's ticks on a list are one record, and the servers keep the newest
 * version of a record. So that ticks made on two devices before they synced
 * don't replace each other, a record says when each item on it was changed,
 * and a device that gets a version unlike its own puts the two together.
 */

type Times = Omit<TickTimes, 'of'>

const isTime = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v)

/**
 * When the items of `record` were changed. One last changed by an app from
 * before these times, or with times that make no sense, counts as changed as
 * a whole.
 */
function timesOf(record: DayChecks): Times {
  const t = record.times as Partial<TickTimes> | null | undefined
  const sound =
    t &&
    t.of === record.updatedAt &&
    isTime(t.base) &&
    typeof t.items === 'object' &&
    t.items !== null
  if (!sound) return { base: record.updatedAt ?? 0, items: {} }
  return t as TickTimes
}

/** When `item` was last changed, as far as `times` tells. */
function timeOf(times: Times, item: string): number {
  const t = Object.hasOwn(times.items, item) ? times.items[item] : undefined
  return isTime(t) ? t : times.base
}

const amountIn = (record: DayChecks, item: string) =>
  record.amounts && Object.hasOwn(record.amounts, item)
    ? record.amounts[item]
    : 0

const textIn = (record: DayChecks, item: string) =>
  record.texts && Object.hasOwn(record.texts, item) ? record.texts[item] : ''

/** Any fixed order does, for every device to pick the same. */
const longerFirst = (a: string, b: string) =>
  b.length - a.length || (a < b ? -1 : a > b ? 1 : 0)

/** The items ticked, counted or written down on `record`. */
const itemsIn = (record: DayChecks) => [
  ...record.done,
  ...Object.keys(record.amounts ?? {}),
  ...Object.keys(record.texts ?? {}),
]

const sameItem = (a: DayChecks, b: DayChecks, item: string) =>
  a.done.includes(item) === b.done.includes(item) &&
  amountIn(a, item) === amountIn(b, item) &&
  textIn(a, item) === textIn(b, item)

/** Whether two versions of a day say the same, whenever it was noted. */
export const sameTicks = (a: DayChecks, b: DayChecks): boolean =>
  !!a.rest === !!b.rest &&
  [...itemsIn(a), ...itemsIn(b)].every((x) => sameItem(a, b, x))

/** The times for `next`, made here from `old` and stamped just now. */
export function timesAfter(
  old: DayChecks | undefined,
  next: DayChecks,
): TickTimes {
  const before = old ? timesOf(old) : { base: 0, items: {} }
  const from = old ?? {
    ...next,
    done: [],
    amounts: undefined,
    texts: undefined,
    rest: undefined,
  }
  const at = next.updatedAt ?? 0
  const items = { ...before.items }
  for (const x of [...itemsIn(from), ...itemsIn(next)]) {
    if (!sameItem(from, next, x)) items[x] = at
  }
  const rest = !!from.rest === !!next.rest ? before.rest : at
  return {
    of: at,
    base: before.base,
    items,
    ...(rest === undefined ? {} : { rest }),
  }
}

/**
 * Two versions of a day put together: each item as the one that changed it
 * last has it. Which of them is `a` makes no difference, so every device
 * comes to the same. The change time is the newer one's.
 */
export function mergeChecks(a: DayChecks, b: DayChecks): DayChecks {
  const [ta, tb] = [timesOf(a), timesOf(b)]
  const base = Math.max(ta.base, tb.base)
  const done: string[] = []
  const amounts: Record<string, number> = {}
  const texts: Record<string, string> = {}
  const items: Record<string, number> = {}
  const all = new Set([
    ...itemsIn(a),
    ...itemsIn(b),
    ...Object.keys(ta.items),
    ...Object.keys(tb.items),
  ])
  for (const x of all) {
    const [at, bt] = [timeOf(ta, x), timeOf(tb, x)]
    // Changed at the very same moment, being done, the larger amount and the
    // longer text win.
    const from =
      at !== bt
        ? [at > bt ? a : b]
        : a.done.includes(x) === b.done.includes(x)
          ? [a, b]
          : [a.done.includes(x) ? a : b]
    if (from[0].done.includes(x)) done.push(x)
    const amount = Math.max(...from.map((r) => amountIn(r, x)))
    if (amount > 0) amounts[x] = amount
    const text = from.map((r) => textIn(r, x)).sort(longerFirst)[0]
    if (text) texts[x] = text
    if (Math.max(at, bt) !== base) items[x] = Math.max(at, bt)
  }
  const [ar, br] = [ta.rest ?? ta.base, tb.rest ?? tb.base]
  const rest = ar === br ? a.rest || b.rest : ar > br ? a.rest : b.rest
  const restAt = Math.max(ar, br)
  const updatedAt = Math.max(a.updatedAt ?? 0, b.updatedAt ?? 0)
  const both: DayChecks = {
    ...a,
    done,
    amounts,
    texts,
    rest,
    updatedAt,
    times: {
      of: updatedAt,
      base,
      items,
      ...(restAt === base ? {} : { rest: restAt }),
    },
  }
  if (Object.keys(amounts).length === 0) delete both.amounts
  if (Object.keys(texts).length === 0) delete both.texts
  if (!rest) delete both.rest
  return both
}

/** `record` with another change time, its items' times still holding. */
export const stamped = (record: DayChecks, updatedAt: number): DayChecks => ({
  ...record,
  updatedAt,
  times: { ...timesOf(record), of: updatedAt },
})

/** How long the times are kept: long after every device has synced the day. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000

/**
 * The records without the times of those changed long ago. With years of
 * ticks they would take more room than the ticks.
 */
export function withoutOldTimes(
  checks: DayChecks[],
  now = Date.now(),
): DayChecks[] {
  return checks.map((record) => {
    if (!record.times || (record.updatedAt ?? 0) > now - KEEP_MS) return record
    const plain = { ...record }
    delete plain.times
    return plain
  })
}
