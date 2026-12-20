import { keepNativeCopy } from '../nativeCopy'
import { savedData } from './shape'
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

/**
 * Reads saved data from localStorage. Falls back to empty data if missing or
 * corrupt, and leaves out single entries that are damaged.
 */
export function loadData(): CalendarData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? savedData(JSON.parse(raw)) : empty()
  } catch {
    return empty()
  }
}

export function saveData(data: CalendarData): void {
  const json = JSON.stringify(data)
  localStorage.setItem(STORAGE_KEY, json)
  keepNativeCopy(STORAGE_KEY, json)
}
