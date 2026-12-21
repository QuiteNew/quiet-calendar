import { readLocally, saveLocally } from '../localSave'
import { keepNativeCopy, nativeCopyOf } from '../nativeCopy'
import { savedData } from './shape'
import type { CalendarData } from './types'

/*
 * The calendar is kept in the browser's IndexedDB, which takes hundreds of
 * megabytes where localStorage stops at about five million characters, a
 * limit years of daily checklists reach. Earlier versions kept it in
 * localStorage under STORAGE_KEY; it is moved over on the first start. A
 * browser without IndexedDB goes on using localStorage.
 */

const STORAGE_KEY = 'quiet-calendar:v1'
const DB_NAME = 'quiet-calendar'
const STORE = 'kept'
const DATA_KEY = 'calendar'

/**
 * The calendar as kept: its text, and a number that goes up with each save,
 * whichever tab or window made it. The highest number is the latest.
 */
interface Kept {
  version: number
  json: string
}

/** The open database, or null when the calendar lives in localStorage. */
let db: IDBDatabase | null = null
/** The calendar as read when the app started. */
let loaded: CalendarData = savedData(null)

/** Whether the last save worked, and who wants to hear when that changes. */
let lastSaveWorked = true
const listeners = new Set<() => void>()

/** For useSyncExternalStore: whether the latest calendar is saved here. */
export const isSaved = () => lastSaveWorked
export function onSavedChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function report(worked: boolean) {
  if (worked === lastSaveWorked) return
  lastSaveWorked = worked
  for (const listener of listeners) listener()
}

/** Waits for an IndexedDB request. */
function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(DB_NAME, 1)
  request.onupgradeneeded = () => request.result.createObjectStore(STORE)
  return done(request)
}

async function readKept(database: IDBDatabase): Promise<Kept | undefined> {
  const store = database.transaction(STORE).objectStore(STORE)
  return (await done(store.get(DATA_KEY))) as Kept | undefined
}

/**
 * Writes the calendar's text with the next version number, and resolves
 * with that number once it is stored for good. Reading the number and
 * writing happen in one transaction, which IndexedDB runs one after another
 * across tabs, so two saves never get the same number.
 */
function writeKept(database: IDBDatabase, json: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, 'readwrite')
    const store = transaction.objectStore(STORE)
    let version = 0
    const current = store.get(DATA_KEY)
    current.onsuccess = () => {
      version = ((current.result as Kept | undefined)?.version ?? 0) + 1
      try {
        store.put({ version, json } satisfies Kept, DATA_KEY)
      } catch (error) {
        // Some browsers refuse at once rather than through the transaction.
        transaction.abort()
        reject(error)
      }
    }
    transaction.oncomplete = () => resolve(version)
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

/** The calendar from saved text; empty if it is missing or unreadable. */
function parse(json: string | null | undefined): CalendarData {
  try {
    return savedData(json ? JSON.parse(json) : null)
  } catch {
    return savedData(null)
  }
}

/**
 * Opens the place the calendar is kept and reads it. Call once before the
 * app starts. A calendar only found in localStorage, from an earlier
 * version, or only in the Android app's own copy, is moved into IndexedDB,
 * and the localStorage copy is removed once that worked.
 */
export async function openStorage(): Promise<void> {
  try {
    db = await openDatabase()
  } catch {
    db = null
  }
  if (!db) {
    loaded = parse(readLocally(STORAGE_KEY))
    return
  }
  const kept = await readKept(db).catch(() => undefined)
  if (kept !== undefined) {
    loaded = parse(kept.json)
    return
  }
  const old = readLocally(STORAGE_KEY) ?? (await nativeCopyOf(STORAGE_KEY))
  loaded = parse(old)
  if (old === null) return
  try {
    await writeKept(db, JSON.stringify(loaded))
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Not moved: go on with localStorage, where it still is.
    db = null
  }
}

/** The calendar as read by openStorage. */
export function loadData(): CalendarData {
  return loaded
}

/** The text waiting to be written while a write is under way. */
let waiting: string | null = null
let writing = false

/**
 * Saves the calendar. Writes go one at a time, and changes made meanwhile
 * are written together afterwards, newest only. When the device won't take
 * it, such as when its storage is full, the app keeps running on what it
 * has and isSaved() turns false until a save works again.
 */
export function saveData(data: CalendarData): void {
  const json = JSON.stringify(data)
  keepNativeCopy(STORAGE_KEY, json)
  if (!db) {
    report(saveLocally(STORAGE_KEY, json))
    return
  }
  waiting = json
  if (!writing) void writeWaiting(db)
}

async function writeWaiting(database: IDBDatabase) {
  writing = true
  while (waiting !== null) {
    const json = waiting
    waiting = null
    try {
      await writeKept(database, json)
      report(true)
    } catch {
      report(false)
    }
  }
  writing = false
}
