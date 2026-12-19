import type {
  CalendarData,
  Checklist,
  DayChecks,
  Reminder,
  TimeBlock,
} from './types.ts'

/** What a backup file holds. */
export interface Backup {
  app: 'quiet-calendar'
  version: 1
  /** When the backup was made, ISO 8601. */
  exportedAt: string
  reminders: Reminder[]
  blocks: TimeBlock[]
  /** Missing in backups made before checklists existed. */
  checklists?: Checklist[]
  checks?: DayChecks[]
}

/** The calendar as a backup file's text. */
export function makeBackup(data: CalendarData, now = new Date()): string {
  const backup: Backup = {
    app: 'quiet-calendar',
    version: 1,
    exportedAt: now.toISOString(),
    reminders: data.reminders,
    blocks: data.blocks,
    checklists: data.checklists,
    checks: data.checks,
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

function isChecklist(v: unknown): v is Checklist {
  const c = v as Checklist
  return (
    typeof v === 'object' &&
    v !== null &&
    isText(c.id) &&
    isText(c.title) &&
    Array.isArray(c.items) &&
    c.items.every((x) => isText(x?.id) && isText(x?.since))
  )
}

function isChecks(v: unknown): v is DayChecks {
  const c = v as DayChecks
  return (
    typeof v === 'object' &&
    v !== null &&
    isText(c.id) &&
    isText(c.checklist) &&
    isText(c.day) &&
    Array.isArray(c.done)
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
  if (
    !parsed.reminders.every(isReminder) ||
    !parsed.blocks.every(isBlock) ||
    !(parsed.checklists ?? []).every(isChecklist) ||
    !(parsed.checks ?? []).every(isChecks)
  ) {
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
): {
  data: CalendarData
  /** Reminders and time blocks added or replaced. */
  added: number
  updated: number
  /** Checklists added or replaced. */
  addedLists: number
  updatedLists: number
} {
  let { reminders, blocks, checklists, checks, unsynced, deleted } = data
  const counts = {
    entry: { added: 0, updated: 0 },
    list: { added: 0, updated: 0 },
    // A day's ticks aren't counted on their own.
    ticks: { added: 0, updated: 0 },
  }

  function bring<T extends { id: string; updatedAt?: number }>(
    list: T[],
    entry: T,
    kind: keyof typeof counts,
  ): T[] {
    const local = list.find((x) => x.id === entry.id)
    if (local && (local.updatedAt ?? 0) >= (entry.updatedAt ?? 0)) return list
    if (!unsynced.includes(entry.id)) unsynced = [...unsynced, entry.id]
    deleted = deleted.filter((x) => x.id !== entry.id)
    if (local) {
      counts[kind].updated++
      return list.map((x) => (x.id === entry.id ? entry : x))
    }
    counts[kind].added++
    return [...list, { ...entry, updatedAt: now }]
  }

  for (const r of backup.reminders) reminders = bring(reminders, r, 'entry')
  for (const b of backup.blocks) blocks = bring(blocks, b, 'entry')
  for (const c of backup.checklists ?? []) {
    checklists = bring(checklists, c, 'list')
  }
  for (const c of backup.checks ?? []) checks = bring(checks, c, 'ticks')
  return {
    data: { ...data, reminders, blocks, checklists, checks, unsynced, deleted },
    added: counts.entry.added,
    updated: counts.entry.updated,
    addedLists: counts.list.added,
    updatedLists: counts.list.updated,
  }
}
