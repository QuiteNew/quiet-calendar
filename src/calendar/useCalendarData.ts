import { useCallback, useEffect, useState } from 'react'
import { loadData, saveData } from './storage'
import type { CalendarData, EntryKind, Reminder, TimeBlock } from './types'

type ReminderFields = Omit<Reminder, 'id' | 'updatedAt'>
type BlockFields = Omit<TimeBlock, 'id' | 'updatedAt'>

/** Notes that `id` changed here, so the next sync sends it. */
const markUnsynced = (d: CalendarData, id: string) =>
  d.unsynced.includes(id) ? d.unsynced : [...d.unsynced, id]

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
      { id, kind, updatedAt: Date.now() },
    ],
  }
}

/**
 * Calendar data kept in React state and saved to localStorage on every change.
 * Every change stamps the entry with the time it happened and marks it as
 * unsynced, so a sync can tell what to send and which edit is newer.
 */
export function useCalendarData() {
  const [data, setData] = useState(loadData)

  useEffect(() => {
    saveData(data)
  }, [data])

  /** Lets the sync code read and replace the whole data set. */
  const updateAll = useCallback(
    (change: (d: CalendarData) => CalendarData) => setData(change),
    [],
  )

  return {
    data,
    updateAll,
    reminders: data.reminders,
    blocks: data.blocks,
    addReminder: (r: ReminderFields) => {
      const id = crypto.randomUUID()
      setData((d) => ({
        ...d,
        reminders: [...d.reminders, { ...r, id, updatedAt: Date.now() }],
        unsynced: markUnsynced(d, id),
      }))
    },
    addBlock: (b: BlockFields) => {
      const id = crypto.randomUUID()
      setData((d) => ({
        ...d,
        blocks: [...d.blocks, { ...b, id, updatedAt: Date.now() }],
        unsynced: markUnsynced(d, id),
      }))
    },
    updateReminder: (id: string, r: ReminderFields) =>
      setData((d) => ({
        ...d,
        reminders: d.reminders.map((x) =>
          x.id === id ? { ...r, id, updatedAt: Date.now() } : x,
        ),
        unsynced: markUnsynced(d, id),
      })),
    updateBlock: (id: string, b: BlockFields) =>
      setData((d) => ({
        ...d,
        blocks: d.blocks.map((x) =>
          x.id === id ? { ...b, id, updatedAt: Date.now() } : x,
        ),
        unsynced: markUnsynced(d, id),
      })),
    removeReminder: (id: string) =>
      setData((d) => deleteEntry(d, 'reminder', id)),
    removeBlock: (id: string) => setData((d) => deleteEntry(d, 'block', id)),
  }
}
