import { readLocally, saveLocally } from '../localSave'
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
    const raw = readLocally(STORAGE_KEY)
    return raw ? savedData(JSON.parse(raw)) : empty()
  } catch {
    return empty()
  }
}

/** Whether the last save worked, and who wants to hear when that changes. */
let lastSaveWorked = true
const listeners = new Set<() => void>()

/** For useSyncExternalStore: whether the latest calendar is saved here. */
export const isSaved = () => lastSaveWorked
export function onSavedChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Saves the calendar. When the device won't take it, such as when its
 * storage is full, the app keeps running on what it has and isSaved() turns
 * false until a save works again.
 */
export function saveData(data: CalendarData): void {
  const json = JSON.stringify(data)
  keepNativeCopy(STORAGE_KEY, json)
  const worked = saveLocally(STORAGE_KEY, json)
  if (worked === lastSaveWorked) return
  lastSaveWorked = worked
  for (const listener of listeners) listener()
}
