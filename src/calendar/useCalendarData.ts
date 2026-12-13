import { useCallback, useEffect, useState } from 'react'
import { loadData, saveData } from './storage'
import type { Reminder, TimeBlock } from './types'

/** Calendar data kept in React state and saved to localStorage on every change. */
export function useCalendarData() {
  const [data, setData] = useState(loadData)

  useEffect(() => {
    saveData(data)
  }, [data])

  const markRemindersNotified = useCallback((ids: string[]) => {
    const at = new Date().toISOString()
    setData((d) => ({
      ...d,
      reminders: d.reminders.map((r) =>
        ids.includes(r.id) ? { ...r, notifiedAt: at } : r,
      ),
    }))
  }, [])

  return {
    ...data,
    markRemindersNotified,
    addReminder: (r: Omit<Reminder, 'id'>) =>
      setData((d) => ({
        ...d,
        reminders: [...d.reminders, { ...r, id: crypto.randomUUID() }],
      })),
    addBlock: (b: Omit<TimeBlock, 'id'>) =>
      setData((d) => ({
        ...d,
        blocks: [...d.blocks, { ...b, id: crypto.randomUUID() }],
      })),
    removeReminder: (id: string) =>
      setData((d) => ({
        ...d,
        reminders: d.reminders.filter((r) => r.id !== id),
      })),
    removeBlock: (id: string) =>
      setData((d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== id) })),
  }
}
