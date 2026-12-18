import type { CalendarData, Reminder, TimeBlock } from './types.ts'

/** What a backup file holds. */
export interface Backup {
  app: 'quiet-calendar'
  version: 1
  /** When the backup was made, ISO 8601. */
  exportedAt: string
  reminders: Reminder[]
  blocks: TimeBlock[]
}

/** The calendar as a backup file's text. */
export function makeBackup(data: CalendarData, now = new Date()): string {
  const backup: Backup = {
    app: 'quiet-calendar',
    version: 1,
    exportedAt: now.toISOString(),
    reminders: data.reminders,
    blocks: data.blocks,
  }
  return JSON.stringify(backup, null, 2)
}

/** A file name such as quiet-calendar-2026-12-15.json. */
export function backupFileName(now = new Date(), extension = 'json'): string {
  const day = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')
  return `quiet-calendar-${day}.${extension}`
}

const isText = (v: unknown) => typeof v === 'string' && v.length > 0
const isTime = (v: unknown) =>
  typeof v === 'string' && !Number.isNaN(Date.parse(v))

function isReminder(v: unknown): v is Reminder {
  const r = v as Reminder
  return (
    typeof v === 'object' &&
    v !== null &&
    isText(r.id) &&
    isText(r.title) &&
    isTime(r.at)
  )
}

function isBlock(v: unknown): v is TimeBlock {
  const b = v as TimeBlock
  return (
    typeof v === 'object' &&
    v !== null &&
    isText(b.id) &&
    isText(b.title) &&
    isTime(b.start) &&
    isTime(b.end)
  )
}

/** Reads a backup file. Returns the backup or a message saying what is wrong. */
export function parseBackup(text: string): Backup | string {
  let parsed: Partial<Backup>
  try {
    parsed = JSON.parse(text)
  } catch {
    return "This file isn't a Quiet Calendar backup."
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    parsed.app !== 'quiet-calendar'
  ) {
    return "This file isn't a Quiet Calendar backup."
  }
  if (parsed.version !== 1) {
    return 'This backup was made by a newer version of Quiet Calendar.'
  }
  if (!Array.isArray(parsed.reminders) || !Array.isArray(parsed.blocks)) {
    return 'This backup is incomplete.'
  }
  if (!parsed.reminders.every(isReminder) || !parsed.blocks.every(isBlock)) {
    return 'Some entries in this backup are damaged.'
  }
  return parsed as Backup
}

/**
 * Brings the entries of a backup into the calendar. An entry missing here is
 * added, even one deleted since the backup was made, and gets a fresh change
 * time so a sync doesn't delete it again. An entry that is here is replaced
 * only if the backup's version is newer. Entries not in the backup stay.
 */
export function importBackup(
  data: CalendarData,
  backup: Backup,
  now = Date.now(),
): { data: CalendarData; added: number; updated: number } {
  let { reminders, blocks, unsynced, deleted } = data
  let added = 0
  let updated = 0

  function bring<T extends Reminder | TimeBlock>(list: T[], entry: T): T[] {
    const local = list.find((x) => x.id === entry.id)
    if (local && (local.updatedAt ?? 0) >= (entry.updatedAt ?? 0)) return list
    if (!unsynced.includes(entry.id)) unsynced = [...unsynced, entry.id]
    deleted = deleted.filter((x) => x.id !== entry.id)
    if (local) {
      updated++
      return list.map((x) => (x.id === entry.id ? entry : x))
    }
    added++
    return [...list, { ...entry, updatedAt: now }]
  }

  for (const r of backup.reminders) reminders = bring(reminders, r)
  for (const b of backup.blocks) blocks = bring(blocks, b)
  return {
    data: { ...data, reminders, blocks, unsynced, deleted },
    added,
    updated,
  }
}
