import {
  HABITS,
  LINE,
  STREAKS,
  emptyList,
  withPauseOver,
} from '../checklists/checklist.ts'
import { dayKey } from './dates.ts'
import type { Binned, CalendarData, Checklist, ChecklistItem } from './types.ts'

/*
 * What was deleted stays on this device for a while, to put back once the undo
 * bar is gone. It is filled by comparing the calendar before and after each
 * change, so what another device deleted or an import took away is there too.
 */

/** How long something deleted can be put back. */
export const KEPT_DAYS = 30
const KEPT_MS = KEPT_DAYS * 24 * 60 * 60 * 1000
/** The most that is kept, as an import can take thousands away at once. */
const MOST = 500

export const isRecent = (x: Binned, now: number): boolean =>
  x.at > now - KEPT_MS

/** Whether what is on this list was put there by someone, to do or to avoid. */
const hasOwnItems = (list: string) => list !== STREAKS && list !== LINE

const activeItems = (list: Checklist | undefined) =>
  new Set(list?.items.filter((x) => !x.until).map((x) => x.id))

/**
 * `after` with what went from `before` in its bin, and without what is back.
 * `deletions` say when things were deleted, by the clock of the device that
 * did.
 */
export function withBin(
  before: CalendarData,
  after: CalendarData,
  deletions: { id: string; updatedAt: number }[] = [],
  now = Date.now(),
): CalendarData {
  if (
    before.reminders === after.reminders &&
    before.blocks === after.blocks &&
    before.checklists === after.checklists
  ) {
    return after
  }
  const lists = new Map(after.checklists.map((x) => [x.id, x]))
  const here = new Set([
    ...[...after.reminders, ...after.blocks].map((x) => x.id),
    ...lists.keys(),
  ])
  const stamps = new Map(
    [...after.deleted, ...deletions].map((x) => [x.id, x.updatedAt]),
  )
  const gone: Binned[] = []
  const add = (x: Binned) => {
    const stamp = stamps.get(x.entry.id)
    gone.push(stamp === undefined ? x : { ...x, stamp })
  }
  for (const entry of before.reminders) {
    // An alert put off that has come isn't something anyone made.
    if (here.has(entry.id) || entry.snoozed) continue
    add({ kind: 'reminder', entry, at: now })
  }
  for (const entry of before.blocks) {
    if (!here.has(entry.id)) add({ kind: 'block', entry, at: now })
  }
  for (const list of before.checklists) {
    const next = lists.get(list.id)
    if (next === list || !hasOwnItems(list.id)) continue
    if (!next && !emptyList(list.id)) {
      add({ kind: 'checklist', entry: list, at: now })
      continue
    }
    const still = activeItems(next)
    for (const entry of list.items) {
      if (entry.until || still.has(entry.id)) continue
      add({ kind: 'item', entry, list: list.id, at: now })
    }
  }

  const again = new Set(gone.map((x) => x.entry.id))
  const isBack = (x: Binned) =>
    x.kind === 'item'
      ? activeItems(lists.get(x.list)).has(x.entry.id)
      : here.has(x.entry.id)
  const was = after.bin ?? []
  const left = was.filter(
    (x) => !again.has(x.entry.id) && !isBack(x) && isRecent(x, now),
  )
  if (gone.length === 0 && left.length === was.length) return after
  return { ...after, bin: [...gone.reverse(), ...left].slice(0, MOST) }
}

/** What can be put back, the latest first. */
export const inBin = (d: CalendarData, now: number): Binned[] =>
  (d.bin ?? []).filter(
    (x) =>
      isRecent(x, now) &&
      // An item can only go back on a list that is there itself.
      (x.kind !== 'item' ||
        !!emptyList(x.list) ||
        d.checklists.some((list) => list.id === x.list)),
  )

/**
 * `item` of `list` as it was, on hold for the days since `from` when it was
 * gone, so that they don't count as missed.
 */
const asBefore = (
  item: ChecklistItem,
  list: Checklist,
  from: string,
  today: string,
) =>
  list.kind === 'goal' || from >= today || item.until
    ? item
    : withPauseOver(item, { from, until: today })

/** A deleted list as it was, with the days it was gone not counted. */
export const listBack = (
  { entry, at }: Extract<Binned, { kind: 'checklist' }>,
  today: string,
): Checklist => ({
  ...entry,
  items: entry.items.map((x) =>
    asBefore(x, entry, dayKey(new Date(at)), today),
  ),
})

/** `list` with an item taken off it back in its place, or at the end. */
export function withItemBack(
  list: Checklist,
  { entry, at }: Extract<Binned, { kind: 'item' }>,
  today: string,
): Checklist {
  const there = list.items.find((x) => x.id === entry.id)
  const from = there?.until ?? dayKey(new Date(at))
  const item = asBefore(entry, list, from, today)
  return {
    ...list,
    items: there
      ? list.items.map((x) => (x === there ? item : x))
      : [...list.items, item],
  }
}

/** What an item was taken off from, as the Settings page says it. */
export const itemOf = (list: string, lists: Checklist[]): string =>
  list === HABITS
    ? 'Habit'
    : `On “${(lists.find((x) => x.id === list) ?? emptyList(list))?.title}”`
