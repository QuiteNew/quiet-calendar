import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import {
  AVOID,
  HABITS,
  LINE,
  STREAKS,
  amountOn,
  checksId,
  emptyList,
  firstDayFor,
  removeItem,
  setAmount,
  setDone,
  setRestDay,
  setText,
  toggleCheck,
  toggleGoalItem,
  withRule,
} from '../checklists/checklist'
import { changedList, stampedList } from '../checklists/mergeLists'
import { ticksMoved } from '../checklists/moveTicks'
import { setLine } from '../daily/dayLine'
import { TOP, setTop } from '../daily/top'
import { newId } from '../newId'
import { currentClock } from '../timeZone'
import { withFreeMiss } from '../streaks/freeMiss'
import type { Earned } from '../streaks/rewards'
import { ENERGY, setEnergy } from '../energy/energy'
import { FOCUS, noteFocused } from '../focus/log'
import {
  isSaved,
  loadData,
  onCalendarFromElsewhere,
  onSavedChange,
  saveData,
} from './storage'
import { listBack, withBin, withItemBack } from './bin'
import { dayKey } from './dates'
import { isRepeating } from './recurrence'
import { stampAfter } from './stamp'
import { blocksHere, deviceZone, zoneAfter } from './timeZones'
import type {
  Binned,
  CalendarData,
  Checklist,
  ChecklistItem,
  EntryKind,
  HabitFields,
  Reminder,
  Reward,
  TimeBlock,
} from './types'

type ReminderFields = Omit<Reminder, 'id' | 'updatedAt'>
type BlockFields = Omit<TimeBlock, 'id' | 'updatedAt'>
/** What the checklist sheet sets: its name, and for a period its days. */
export type ChecklistFields = Pick<
  Checklist,
  | 'title'
  | 'kind'
  | 'from'
  | 'to'
  | 'block'
  | 'remindAt'
  | 'remindBefore'
  | 'streak'
> & {
  /**
   * Items renamed or put in a new order in the sheet: their ids in the new
   * order and their new names. Items not named here keep their place after.
   * Rewards are only there for the items whose rewards were changed.
   */
  items?: {
    order: string[]
    titles: Record<string, string>
    rewards: Record<string, Reward[] | undefined>
  }
}
type Entry = Reminder | TimeBlock

/**
 * The change time for a new version of `id`: now, or just after its latest
 * version here, kept or deleted, should that one be stamped later.
 */
const stampFor = (d: CalendarData, id: string) =>
  stampAfter([
    d.reminders.find((x) => x.id === id)?.updatedAt,
    d.blocks.find((x) => x.id === id)?.updatedAt,
    d.checklists.find((x) => x.id === id)?.updatedAt,
    d.deleted.find((x) => x.id === id)?.updatedAt,
    d.bin?.find((x) => x.entry.id === id)?.stamp,
  ])

/** `next` as a change made here just now to the checklist with its id. */
const listChanged = (d: CalendarData, next: Checklist) =>
  changedList(
    d.checklists.find((x) => x.id === next.id),
    next,
    stampFor(d, next.id),
  )

/** Notes that `id` changed here, so the next sync sends it. */
const markUnsynced = (d: CalendarData, id: string) =>
  d.unsynced.includes(id) ? d.unsynced : [...d.unsynced, id]

/** One of the lists that hold settings for all devices, changed by `change`. */
function settingsChanged(
  d: CalendarData,
  id: typeof STREAKS | typeof LINE,
  change: (list: Checklist) => Checklist,
): CalendarData {
  const list = d.checklists.find((x) => x.id === id) ?? emptyList(id)!
  return {
    ...d,
    checklists: [
      ...d.checklists.filter((x) => x.id !== id),
      listChanged(d, change(list)),
    ],
    unsynced: markUnsynced(d, id),
  }
}

/** Removes an entry and remembers the deletion for the next sync. */
function deleteEntry(d: CalendarData, kind: EntryKind, id: string) {
  return {
    ...d,
    reminders:
      kind === 'reminder'
        ? d.reminders.filter((r) => r.id !== id)
        : d.reminders,
    blocks: kind === 'block' ? d.blocks.filter((b) => b.id !== id) : d.blocks,
    unsynced: markUnsynced(d, id),
    deleted: [
      ...d.deleted.filter((x) => x.id !== id),
      { id, kind, updatedAt: stampFor(d, id) },
    ],
  }
}

/**
 * Puts back an entry as it was before it was deleted or changed here, under
 * its old id. It counts as a new change, so it also wins over the deletion or
 * the change if a sync already sent that.
 */
function restoreEntry(d: CalendarData, kind: EntryKind, entry: Entry) {
  const restored = { ...entry, updatedAt: stampFor(d, entry.id) }
  return {
    ...d,
    reminders:
      kind === 'reminder'
        ? [
            ...d.reminders.filter((r) => r.id !== entry.id),
            restored as Reminder,
          ]
        : d.reminders,
    blocks:
      kind === 'block'
        ? [...d.blocks.filter((b) => b.id !== entry.id), restored as TimeBlock]
        : d.blocks,
    unsynced: markUnsynced(d, entry.id),
    deleted: d.deleted.filter((x) => x.id !== entry.id),
  }
}

/** Puts a deleted checklist back as it was. */
const restoreList = (d: CalendarData, list: Checklist): CalendarData => ({
  ...d,
  checklists: [
    ...d.checklists.filter((x) => x.id !== list.id),
    // Deleted, it comes back with its items as old as they were, so that
    // changes to them on another device still count.
    d.checklists.some((x) => x.id === list.id)
      ? listChanged(d, list)
      : stampedList(list, stampFor(d, list.id)),
  ],
  unsynced: markUnsynced(d, list.id),
  deleted: d.deleted.filter((x) => x.id !== list.id),
})

/** What is ticked for a time block goes with it when it moves to another day. */
function withTicks(before: CalendarData, after: CalendarData, id: string) {
  const [was, now] = [before, after].map((d) =>
    blocksHere(
      d.blocks.filter((b) => b.id === id),
      currentClock(),
    ).at(0),
  )
  if (!was || !now || isRepeating(was) || isRepeating(now)) return after
  const [from, to] = [was, now].map((b) => dayKey(new Date(b.start)))
  return moveTicks(after, now.standsFor ?? id, from, to)
}

const moveTicks = (d: CalendarData, block: string, from: string, to: string) =>
  ticksMoved(d, blocksHere(d.blocks, currentClock()), block, from, to)

/**
 * Calendar data kept in React state and saved on this device on every change.
 * Every change stamps the entry with the time it happened and marks it as
 * unsynced, so a sync can tell what to send and which edit is newer.
 */
export function useCalendarData() {
  const [data, setKept] = useState(loadData)
  /** Changes the calendar, with what goes from it kept in the bin. */
  const setData = useCallback(
    (
      change: (d: CalendarData) => CalendarData,
      deletions?: { id: string; updatedAt: number }[],
    ) => setKept((d) => withBin(d, change(d), deletions)),
    [],
  )
  /** True while the latest change couldn't be saved on this device. */
  const unsaved = !useSyncExternalStore(onSavedChange, isSaved)

  useEffect(() => {
    saveData(data)
  }, [data])

  // Another tab or window of the app saved a newer calendar: show that one.
  useEffect(() => onCalendarFromElsewhere(setKept), [])

  return {
    data,
    unsaved,
    /** Lets the sync code read and replace the whole data set. */
    updateAll: setData,
    reminders: data.reminders,
    blocks: data.blocks,
    /** Adds a reminder, and gives back its id. */
    addReminder: (r: ReminderFields) => {
      const id = newId()
      setData((d) => ({
        ...d,
        reminders: [
          ...d.reminders,
          { ...r, id, zone: deviceZone(), updatedAt: stampFor(d, id) },
        ],
        unsynced: markUnsynced(d, id),
      }))
      return id
    },
    addBlock: (b: BlockFields) => {
      const id = newId()
      setData((d) => ({
        ...d,
        blocks: [
          ...d.blocks,
          { ...b, id, zone: deviceZone(), updatedAt: stampFor(d, id) },
        ],
        unsynced: markUnsynced(d, id),
      }))
      return id
    },
    updateReminder: (id: string, r: ReminderFields) =>
      setData((d) => ({
        ...d,
        reminders: d.reminders.map((x) =>
          x.id === id
            ? {
                ...r,
                id,
                zone: zoneAfter({ time: x.at, zone: x.zone }, r.at),
                updatedAt: stampFor(d, id),
              }
            : x,
        ),
        unsynced: markUnsynced(d, id),
      })),
    updateBlock: (id: string, b: BlockFields) =>
      setData((d) => {
        const blocks = d.blocks.map((x) =>
          x.id === id
            ? {
                ...b,
                id,
                zone: zoneAfter({ time: x.start, zone: x.zone }, b.start),
                updatedAt: stampFor(d, id),
              }
            : x,
        )
        const unsynced = markUnsynced(d, id)
        return withTicks(d, { ...d, blocks, unsynced }, id)
      }),
    /** Takes what is ticked for `block` along to another day. */
    moveTicks: (block: string, from: string, to: string) =>
      setData((d) => moveTicks(d, block, from, to)),
    removeReminder: (id: string) =>
      setData((d) => deleteEntry(d, 'reminder', id)),
    removeBlock: (id: string) => setData((d) => deleteEntry(d, 'block', id)),
    /** Takes back an entry that was only just added, without a trace. */
    takeBack: (kind: EntryKind, id: string) =>
      setKept((d) => deleteEntry(d, kind, id)),
    restore: (kind: EntryKind, entry: Entry) =>
      setData((d) => withTicks(d, restoreEntry(d, kind, entry), entry.id)),

    checklists: data.checklists,
    checks: data.checks,
    /** Adds an item to a checklist from `day` on. */
    addChecklistItem: (
      list: string,
      title: string,
      day: string,
      habit?: HabitFields,
    ) =>
      setData((d) => {
        const found = d.checklists.find((x) => x.id === list) ?? emptyList(list)
        if (!found) return d
        const changed = listChanged(d, {
          ...found,
          items: [
            ...found.items,
            { id: newId(), title, since: firstDayFor(found, day), ...habit },
          ],
        })
        return {
          ...d,
          checklists: [...d.checklists.filter((x) => x.id !== list), changed],
          unsynced: markUnsynced(d, list),
        }
      }),
    /**
     * Makes a checklist. A copy of another list also brings the names of its
     * items, in their order, as new items from `day` or the list's start.
     */
    addChecklist: (fields: ChecklistFields, day: string) => {
      const id = newId()
      const { items: copied, ...rest } = fields
      const since =
        (rest.kind === 'period' || rest.kind === 'goal') && rest.from
          ? rest.from
          : day
      const items = (copied?.order ?? [])
        .map((old) => copied?.titles[old])
        .filter((title): title is string => !!title)
        .map((title) => ({ id: newId(), title, since }))
      setData((d) => ({
        ...d,
        checklists: [...d.checklists, listChanged(d, { ...rest, id, items })],
        unsynced: markUnsynced(d, id),
      }))
    },
    /**
     * Renames a checklist or changes its days. Items that counted from the
     * start of a period move with it.
     */
    updateChecklist: (id: string, fields: ChecklistFields) =>
      setData((d) => {
        const list = d.checklists.find((x) => x.id === id) ?? emptyList(id)
        if (!list) return d
        const start = list.from
        const { items: edits, ...rest } = fields
        const place = (x: ChecklistItem) => {
          const at = edits?.order.indexOf(x.id) ?? -1
          return at < 0 ? Infinity : at
        }
        const items = [...list.items]
          .sort((a, b) => place(a) - place(b))
          .map((x) => ({ ...x, title: edits?.titles[x.id] ?? x.title }))
          .map((x) =>
            edits && x.id in edits.rewards
              ? { ...x, rewards: edits.rewards[x.id] }
              : x,
          )
          .map((x) =>
            start && rest.from && x.since <= start
              ? { ...x, since: rest.from }
              : x,
          )
        const changed = listChanged(d, { ...list, ...rest, items })
        return {
          ...d,
          checklists: [...d.checklists.filter((x) => x.id !== id), changed],
          unsynced: markUnsynced(d, id),
        }
      }),
    /** Deletes a checklist. Its ticks stay, in case it is put back. */
    removeChecklist: (id: string) =>
      setData((d) => ({
        ...d,
        checklists: d.checklists.filter((x) => x.id !== id),
        unsynced: markUnsynced(d, id),
        deleted: [
          ...d.deleted.filter((x) => x.id !== id),
          { id, kind: 'checklist', updatedAt: stampFor(d, id) },
        ],
      })),
    /** Puts a deleted checklist back as it was. */
    restoreChecklist: (list: Checklist) => setData((d) => restoreList(d, list)),
    /** Puts back something from the bin. */
    putBack: (x: Binned) => {
      const today = dayKey(new Date())
      setData((d) => {
        if (x.kind === 'checklist') return restoreList(d, listBack(x, today))
        if (x.kind !== 'item') return restoreEntry(d, x.kind, x.entry)
        const lists = d.checklists.some((list) => list.id === x.list)
          ? d.checklists
          : [...d.checklists, ...[emptyList(x.list) ?? []].flat()]
        return {
          ...d,
          checklists: lists.map((list) =>
            list.id === x.list
              ? listChanged(d, withItemBack(list, x, today))
              : list,
          ),
          unsynced: markUnsynced(d, x.list),
        }
      })
    },
    /** Empties the bin, or fills it again when that is undone. */
    setBin: (bin: Binned[]) => setKept((d) => ({ ...d, bin })),
    /** Takes an item off a checklist from `day` on. */
    removeChecklistItem: (list: string, item: string, day: string) =>
      setData((d) => ({
        ...d,
        checklists: d.checklists.map((x) =>
          x.id === list ? listChanged(d, removeItem(x, item, day)) : x,
        ),
        unsynced: markUnsynced(d, list),
      })),
    /**
     * Puts an item back on a checklist as it was before it was removed,
     * leaving whatever else changed on the list since then.
     */
    restoreChecklistItem: (list: string, item: ChecklistItem, at: number) =>
      setData((d) => ({
        ...d,
        checklists: d.checklists.map((x) =>
          x.id === list
            ? listChanged(d, {
                ...x,
                items: [
                  ...x.items.slice(0, at),
                  item,
                  ...x.items.slice(at),
                ].filter(
                  (y, i, all) => all.findIndex((z) => z.id === y.id) === i,
                ),
              })
            : x,
        ),
        unsynced: markUnsynced(d, list),
      })),
    /**
     * Renames a habit or changes how it is tracked. What was done of it on
     * `day` is counted towards the goal it has now.
     */
    updateHabit: (
      id: string,
      { days, perWeek, ...fields }: HabitFields & { title: string },
      day: string,
    ) =>
      setData((d) => {
        const list = d.checklists.find((x) => x.id === HABITS)
        const old = list?.items.find((x) => x.id === id)
        if (!list || !old) return d
        const habit = withRule({ ...old, ...fields }, { days, perWeek }, day)
        const changed = listChanged(d, {
          ...list,
          items: list.items.map((x) => (x === old ? habit : x)),
        })
        const next = {
          ...d,
          checklists: d.checklists.map((x) => (x === list ? changed : x)),
          unsynced: markUnsynced(d, HABITS),
        }
        const amount = old.track ? amountOn(d.checks, old, day) : 0
        if (amount === 0 || !habit.track) return next
        return {
          ...next,
          checks: setAmount(d.checks, habit, day, amount),
          unsynced: markUnsynced(next, checksId(HABITS, day)),
        }
      }),
    /** Changes something to avoid: its name, first day and rewards. */
    updateAvoided: (
      id: string,
      title: string,
      since: string,
      rewards?: Reward[],
    ) =>
      setData((d) => ({
        ...d,
        checklists: d.checklists.map((x) =>
          x.id === AVOID
            ? listChanged(d, {
                ...x,
                items: x.items.map((y) =>
                  y.id === id ? { ...y, title, since, rewards } : y,
                ),
              })
            : x,
        ),
        unsynced: markUnsynced(d, AVOID),
      })),
    /** Sets how much of a counted habit was done on `day`. */
    setHabitAmount: (habit: ChecklistItem, day: string, amount: number) =>
      setData((d) => ({
        ...d,
        checks: setAmount(d.checks, habit, day, amount),
        unsynced: markUnsynced(d, checksId(HABITS, day)),
      })),
    /** Notes that a reward was taken on `day`, or takes that back. */
    setRewardTaken: ({ id, list, reward }: Earned, day: string | undefined) =>
      setData((d) => {
        const mark = (all?: Reward[]) =>
          all?.map((x) => (x.id === reward.id ? { ...x, taken: day } : x))
        if (!list) {
          return {
            ...d,
            blocks: d.blocks.map((x) =>
              x.id === id
                ? {
                    ...x,
                    rewards: mark(x.rewards),
                    updatedAt: stampFor(d, id),
                  }
                : x,
            ),
            unsynced: markUnsynced(d, id),
          }
        }
        return {
          ...d,
          checklists: d.checklists.map((x) =>
            x.id === list
              ? listChanged(d, {
                  ...x,
                  items: x.items.map((y) =>
                    y.id === id ? { ...y, rewards: mark(y.rewards) } : y,
                  ),
                })
              : x,
          ),
          unsynced: markUnsynced(d, list),
        }
      }),
    /** Sets the time to warn about streaks at, or switches that off. */
    setStreakWarning: (remindAt: string | undefined) =>
      setData((d) =>
        settingsChanged(d, STREAKS, (list) => ({ ...list, remindAt })),
      ),
    /** Sets the time to be reminded of the day's line, or switches that off. */
    setLineReminder: (remindAt: string | undefined) =>
      setData((d) =>
        settingsChanged(d, LINE, (list) => ({ ...list, remindAt })),
      ),
    /** Switches the free miss on or off, from `today` on. */
    setFreeMiss: (on: boolean, today: string) =>
      setData((d) =>
        settingsChanged(d, STREAKS, (list) => withFreeMiss(list, on, today)),
      ),
    /** Sets how much energy there is on `day`, or takes it away. */
    setEnergy: (day: string, level: number | undefined) =>
      setData((d) => ({
        ...d,
        checks: setEnergy(d.checks, day, level),
        unsynced: markUnsynced(d, checksId(ENERGY, day)),
      })),
    /** Notes a stretch of focus that was started on `day`. */
    noteFocused: (day: string, id: string, minutes: number) =>
      setData((d) => ({
        ...d,
        checks: noteFocused(d.checks, day, id, minutes),
        unsynced: markUnsynced(d, checksId(FOCUS, day)),
      })),
    /** Writes `text` down for a place on `day`, or clears it. */
    setText: (list: string, day: string, item: string, text: string) =>
      setData((d) => ({
        ...d,
        checks: setText(d.checks, list, day, item, text),
        unsynced: markUnsynced(d, checksId(list, day)),
      })),
    /** Writes the line about `day`, or takes it away. */
    setLine: (day: string, text: string) =>
      setData((d) => ({
        ...d,
        checks: setLine(d.checks, day, text),
        unsynced: markUnsynced(d, checksId(LINE, day)),
      })),
    /** Fills the top 3 of `day`. */
    setTop: (day: string, texts: string[]) =>
      setData((d) => ({
        ...d,
        checks: setTop(d.checks, day, texts),
        unsynced: markUnsynced(d, checksId(TOP, day)),
      })),
    /** Ticks exactly the items `done` on a daily checklist on `day`. */
    setChecks: (list: string, day: string, done: string[]) =>
      setData((d) => ({
        ...d,
        checks: setDone(d.checks, list, day, done),
        unsynced: markUnsynced(d, checksId(list, day)),
      })),
    /** Makes `day` a day off for a checklist, or counts it again. */
    setRestDay: (list: string, day: string, rest: boolean) =>
      setData((d) => ({
        ...d,
        checks: setRestDay(d.checks, list, day, rest),
        unsynced: markUnsynced(d, checksId(list, day)),
      })),
    /** Ticks an item on a checklist on `day`, or unticks it. */
    toggleCheck: (list: string, day: string, item: string) =>
      setData((d) => {
        // A goal keeps the day each item was done on the item itself.
        const goal = d.checklists.find(
          (x) => x.id === list && x.kind === 'goal',
        )
        if (goal) {
          const changed = listChanged(d, toggleGoalItem(goal, item, day))
          return {
            ...d,
            checklists: d.checklists.map((x) => (x.id === list ? changed : x)),
            unsynced: markUnsynced(d, list),
          }
        }
        return {
          ...d,
          checks: toggleCheck(d.checks, list, day, item),
          unsynced: markUnsynced(d, checksId(list, day)),
        }
      }),
  }
}
