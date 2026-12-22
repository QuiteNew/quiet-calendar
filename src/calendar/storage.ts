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

/** Set once the database was closed under this tab; the next save opens it again. */
let closed = false

async function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(DB_NAME, 1)
  request.onupgradeneeded = () => request.result.createObjectStore(STORE)
  const database = await done(request)
  // A newer version of the app asking to change how the calendar is kept
  // waits until every tab lets go: this one does, rather than hold it up
  // until it is closed. Its saves then fail, and say so, until a reload.
  database.onversionchange = () => {
    database.close()
    closed = true
  }
  // The browser closes it too, such as when the site's data is cleared.
  database.onclose = () => {
    closed = true
  }
  return database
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
      // Numbers go on from the latest this tab has seen, even when the
      // database was emptied under it, so they still tell which is newer.
      const stored = (current.result as Kept | undefined)?.version ?? 0
      version = Math.max(stored, latest.version) + 1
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
  listenToOtherTabs(db)
  const kept = await readKept(db).catch(() => undefined)
  if (kept !== undefined) {
    loaded = parse(kept.json)
    latest = kept
    return
  }
  const old = readLocally(STORAGE_KEY) ?? (await nativeCopyOf(STORAGE_KEY))
  loaded = parse(old)
  if (old === null) return
  try {
    const json = JSON.stringify(loaded)
    latest = { version: await writeKept(db, json), json }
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

/*
 * Tabs and windows of the app on one device share the calendar. Each one
 * tells the others when it saved, and they take the newer calendar over,
 * so a tab left open doesn't later save its old copy over what another
 * one changed. When two save at the same moment, the one IndexedDB stored
 * last wins in all of them.
 */

/** The newest calendar this tab knows of, from its own saves or others'. */
let latest: Kept = { version: 0, json: '' }
/** The calendar this tab took over from another; it isn't saved again. */
let adopted: CalendarData | null = null
const adopters = new Set<(data: CalendarData) => void>()
const channel =
  typeof BroadcastChannel === 'undefined'
    ? null
    : new BroadcastChannel('quiet-calendar')

/** Calls `listener` with the calendar whenever another tab saved a newer one. */
export function onCalendarFromElsewhere(
  listener: (data: CalendarData) => void,
): () => void {
  adopters.add(listener)
  return () => adopters.delete(listener)
}

function adopt(kept: Kept) {
  adopted = parse(kept.json)
  for (const listener of adopters) listener(adopted)
}

/** Notes a calendar seen from anywhere; true if it is newer than any so far. */
function seen(kept: Kept): boolean {
  if (kept.version <= latest.version) return false
  latest = kept
  return true
}

function listenToOtherTabs(database: IDBDatabase) {
  if (channel) {
    channel.onmessage = (e: MessageEvent<Kept>) => {
      // While this tab is writing, the outcome is settled once it is done.
      if (seen(e.data) && !writing) adopt(e.data)
    }
  }
  // A message can be missed, such as by a tab the browser put to sleep.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || writing) return
    const kept = await readKept(db ?? database).catch(() => undefined)
    if (kept && seen(kept) && !writing) adopt(kept)
  })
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
  if (data === adopted) return
  const json = JSON.stringify(data)
  keepNativeCopy(STORAGE_KEY, json)
  if (!db) {
    report(saveLocally(STORAGE_KEY, json))
    return
  }
  waiting = json
  if (!writing) void writeWaiting()
}

/**
 * Writes to the database, opening it again first if it was closed under
 * this tab. Without that, every save after it failed until a reload.
 */
async function write(json: string): Promise<number> {
  const reopen = async () => {
    db = await openDatabase()
    closed = false
    return writeKept(db, json)
  }
  if (closed || !db) return reopen()
  try {
    return await writeKept(db, json)
  } catch (error) {
    // Closed without a word yet: the browser refuses with this.
    if (
      !(error instanceof DOMException) ||
      error.name !== 'InvalidStateError'
    ) {
      throw error
    }
    return reopen()
  }
}

async function writeWaiting() {
  writing = true
  let written: Kept | null = null
  while (waiting !== null) {
    const json = waiting
    waiting = null
    try {
      written = { version: await write(json), json }
      seen(written)
      channel?.postMessage(written)
      report(true)
    } catch {
      report(false)
    }
  }
  writing = false
  // Another tab saved after this one while it wrote: its calendar is the
  // one kept, so this tab shows it too.
  if (written && latest.version > written.version) adopt(latest)
}
