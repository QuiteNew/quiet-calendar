import { keepNativeCopy } from '../nativeCopy'
import type { CalendarData } from './types'

const STORAGE_KEY = 'quiet-calendar:v1'

const empty = (): CalendarData => ({
  reminders: [],
  blocks: [],
  unsynced: [],
  deleted: [],
  checklists: [],
  checks: [],
})

/** Reads saved data from localStorage. Falls back to empty data if missing or corrupt. */
export function loadData(): CalendarData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return empty()
    const parsed = JSON.parse(raw) as Partial<CalendarData>
    return {
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
      blocks: Array.isArray(parsed.blocks) ? parsed.blocks : [],
      unsynced: Array.isArray(parsed.unsynced) ? parsed.unsynced : [],
      deleted: Array.isArray(parsed.deleted) ? parsed.deleted : [],
      checklists: Array.isArray(parsed.checklists) ? parsed.checklists : [],
      checks: Array.isArray(parsed.checks) ? parsed.checks : [],
    }
  } catch {
    return empty()
  }
}

export function saveData(data: CalendarData): void {
  const json = JSON.stringify(data)
  localStorage.setItem(STORAGE_KEY, json)
  keepNativeCopy(STORAGE_KEY, json)
}
