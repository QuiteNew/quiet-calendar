import type { Checklist, ChecklistItem, ListTimes } from '../calendar/types.ts'
import { emptyList } from './checklist.ts'

/*
 * A checklist is one entry with all its items on it, and the servers keep the
 * newest version of an entry. So that items added or changed on two devices
 * before they synced don't replace each other, a list says when each part of
 * it was changed, as a day's ticks do in mergeChecks.ts.
 */

type Times = Omit<ListTimes, 'of'>

/** The parts of a list by name, each as text to compare and put back. */
type Parts = Map<string, string>

/** When its items were last put in another order. */
const ORDER = 'order'
/** What only makes sense together: when the list runs. */
const RUNS = ['kind', 'from', 'to', 'block'] as const

/** What isn't a part like the others. */
const APART = ['id', 'items', 'updatedAt', 'times']

/** `value` as text, the same whatever order its fields are in. */
const asText = (value: unknown): string =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : v,
  )

function partsOf(list: Checklist): Parts {
  const parts: Parts = new Map()
  const runs: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(list)) {
    if (value === undefined || APART.includes(key)) continue
    if ((RUNS as readonly string[]).includes(key)) runs[key] = value
    else parts.set(`list ${key}`, asText(value))
  }
  parts.set('runs', asText(runs))
  for (const { doneOn, ...item } of list.items) {
    parts.set(`item ${item.id}`, asText(item))
    // Ticking a step of a goal and renaming it are two changes.
    if (doneOn) parts.set(`done ${item.id}`, asText(doneOn))
  }
  return parts
}

const isTime = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v)

/**
 * When the parts of `list` were changed. One last changed by an app from
 * before these times counts as changed as a whole.
 */
function timesOf(list: Checklist): Times {
  const t = list.times as Partial<ListTimes> | null | undefined
  const sound =
    t &&
    t.of === list.updatedAt &&
    isTime(t.base) &&
    typeof t.parts === 'object' &&
    t.parts !== null
  if (!sound) return { base: list.updatedAt ?? 0, parts: {} }
  return t as ListTimes
}

function timeOf(times: Times, part: string): number {
  const t = Object.hasOwn(times.parts, part) ? times.parts[part] : undefined
  return isTime(t) ? t : times.base
}

const idsOf = (list: Checklist) => list.items.map((x) => x.id)

/** Whether the items on both lists come in another order on each. */
function reordered(a: Checklist, b: Checklist): boolean {
  const [inA, inB] = [new Set(idsOf(a)), new Set(idsOf(b))]
  const common = idsOf(b).filter((x) => inA.has(x))
  return idsOf(a)
    .filter((x) => inB.has(x))
    .some((x, i) => x !== common[i])
}

/** Whether two versions of a list are the same, whenever they were changed. */
export function sameList(a: Checklist, b: Checklist): boolean {
  const [pa, pb] = [partsOf(a), partsOf(b)]
  return (
    pa.size === pb.size &&
    [...pa].every(([part, text]) => pb.get(part) === text) &&
    asText(idsOf(a)) === asText(idsOf(b))
  )
}

/**
 * `next` as a change made here at `at` to `old`, noting which parts of it are
 * new. A list that is always there starts out empty rather than not at all.
 */
export function changedList(
  old: Checklist | undefined,
  next: Checklist,
  at: number,
): Checklist {
  const from = old ?? emptyList(next.id) ?? undefined
  const before = old ? timesOf(old) : { base: 0, parts: {} }
  const was: Parts = from ? partsOf(from) : new Map()
  const is = partsOf(next)
  const parts = { ...before.parts }
  for (const part of new Set([...was.keys(), ...is.keys()])) {
    if (was.get(part) !== is.get(part)) parts[part] = at
  }
  // Taking a step off doesn't untick it: changed afterwards on another
  // device, it comes back as it is there.
  for (const part of was.keys()) {
    if (part.startsWith('done ') && !is.has(`item ${part.slice(5)}`)) {
      delete parts[part]
    }
  }
  if (from && reordered(from, next)) parts[ORDER] = at
  return {
    ...next,
    updatedAt: at,
    times: { of: at, base: before.base, parts },
  }
}

/**
 * Two versions of a list put together, each part as the one that changed it
 * last has it. Which of them is `a` makes no difference, so every device
 * comes to the same. The change time is the newer one's.
 */
export function mergeLists(a: Checklist, b: Checklist): Checklist {
  const [ta, tb] = [timesOf(a), timesOf(b)]
  const [pa, pb] = [partsOf(a), partsOf(b)]
  const base = Math.max(ta.base, tb.base)
  const merged: Parts = new Map()
  const parts: Record<string, number> = {}
  const all = new Set([
    ...pa.keys(),
    ...pb.keys(),
    // Items taken off entirely are only named here.
    ...Object.keys(ta.parts),
    ...Object.keys(tb.parts),
    ORDER,
  ])
  for (const part of all) {
    const [at, bt] = [timeOf(ta, part), timeOf(tb, part)]
    if (Math.max(at, bt) !== base) parts[part] = Math.max(at, bt)
    const [x, y] = [pa.get(part), pb.get(part)]
    // Changed at the very same moment, being there wins over not being there.
    const text = at !== bt ? (at > bt ? x : y) : (x ?? '') > (y ?? '') ? x : y
    if (text !== undefined) merged.set(part, text)
  }

  const has = (id: string) => merged.has(`item ${id}`)
  const [ia, ib] = [idsOf(a).filter(has), idsOf(b).filter(has)]
  const [ao, bo] = [timeOf(ta, ORDER), timeOf(tb, ORDER)]
  const aFirst =
    ao !== bo
      ? ao > bo
      : ia.length !== ib.length
        ? ia.length > ib.length
        : asText(ia) > asText(ib)
  // What the one order doesn't have goes to the end, as when it was added.
  const ids = new Set(aFirst ? [...ia, ...ib] : [...ib, ...ia])

  const read = (part: string) => JSON.parse(merged.get(part)!)
  const about: Record<string, unknown> = {}
  for (const part of merged.keys()) {
    if (part.startsWith('list ')) about[part.slice(5)] = read(part)
  }
  const updatedAt = Math.max(a.updatedAt ?? 0, b.updatedAt ?? 0)
  return {
    id: a.id,
    ...about,
    ...read('runs'),
    items: [...ids].map((id): ChecklistItem => {
      const item = read(`item ${id}`)
      return merged.has(`done ${id}`)
        ? { ...item, doneOn: read(`done ${id}`) }
        : item
    }),
    updatedAt,
    times: { of: updatedAt, base, parts },
  }
}

/** `list` with another change time, its parts' times still holding. */
export const stampedList = (list: Checklist, updatedAt: number): Checklist => ({
  ...list,
  updatedAt,
  times: { ...timesOf(list), of: updatedAt },
})
