import type {
  CalendarData,
  Checklist,
  DayChecks,
  Reminder,
  TimeBlock,
  SyncKind,
} from './types.ts'
import { toLocalInputValue } from './dates.ts'
import { isBlock, isChecklist, isChecks, isReminder } from './shape.ts'
import { stampAfter } from './stamp.ts'

/**
 * The parts a backup can hold, each chosen on its own: reminders, time
 * blocks, checklists with their ticks and days off, and settings.
 */
export const PARTS = ['reminders', 'blocks', 'habits', 'settings'] as const
export type Part = (typeof PARTS)[number]

/**
 * Settings as a backup keeps them. The sync token stays out: anyone with the
 * file could otherwise reach the server. Values are only checked for their
 * type here; one this version doesn't know is skipped when applied.
 */
export interface SettingsBackup {
  palette?: string
  theme?: string
  weekStart?: string
  weekNumbers?: string
  /** 'keep' or 'move': what times do when the time zone changes. */
  onTravel?: string
  /** The sync server's address, without the token. */
  serverUrl?: string
}

/** What a backup file holds. */
export interface Backup {
  app: 'quiet-calendar'
  /** 1 for backups that always held the whole calendar, 2 with parts. */
  version: 1 | 2
  /** When the backup was made, ISO 8601. */
  exportedAt: string
  /** The parts in the file. Version 1 files had no list; it is worked out. */
  parts: Part[]
  reminders?: Reminder[]
  blocks?: TimeBlock[]
  checklists?: Checklist[]
  checks?: DayChecks[]
  settings?: SettingsBackup
}

/** The chosen parts of the calendar, and settings, as a backup file's text. */
export function makeBackup(
  data: CalendarData,
  parts: readonly Part[] = PARTS,
  settings: SettingsBackup = {},
  now = new Date(),
): string {
  const has = (part: Part) => parts.includes(part)
  const backup: Backup = {
    app: 'quiet-calendar',
    version: 2,
    exportedAt: now.toISOString(),
    parts: PARTS.filter(has),
    reminders: has('reminders') ? data.reminders : undefined,
    blocks: has('blocks') ? data.blocks : undefined,
    checklists: has('habits') ? data.checklists : undefined,
    checks: has('habits') ? data.checks : undefined,
    settings: has('settings') ? settings : undefined,
  }
  return JSON.stringify(backup, null, 2)
}

/** What can be exported, from the whole app down to one part. */
export const EXPORT_CHOICES = [
  {
    id: 'everything',
    name: 'Everything',
    hint: 'Reminders, time blocks, checklists and settings.',
    parts: PARTS,
  },
  {
    id: 'calendar',
    name: 'Calendar',
    hint: 'Reminders and time blocks.',
    parts: ['reminders', 'blocks'],
  },
  {
    id: 'reminders',
    name: 'Reminders',
    hint: 'The reminders you set, with their follow-ups and skipped days.',
    parts: ['reminders'],
  },
  {
    id: 'checklists',
    name: 'Checklists',
    hint: 'Checklists, what was ticked, days off and their reminder times.',
    parts: ['habits'],
  },
  {
    id: 'settings',
    name: 'Settings',
    hint: 'Colours, light or dark, the first day of the week and the sync server address. Never the sync token.',
    parts: ['settings'],
  },
] as const satisfies readonly {
  id: string
  name: string
  hint: string
  parts: readonly Part[]
}[]

export type ExportChoice = (typeof EXPORT_CHOICES)[number]['id']

/**
 * A file name such as quiet-calendar-2026-12-15.json, with what it holds
 * when that isn't everything: quiet-calendar-checklists-2026-12-15.json.
 */
export function backupFileName(
  now = new Date(),
  extension = 'json',
  holds: ExportChoice = 'everything',
): string {
  const day = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')
  const name = holds === 'everything' ? '' : `${holds}-`
  return `quiet-calendar-${name}${day}.${extension}`
}

const isSettings = (v: unknown): v is SettingsBackup =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  [
    'palette',
    'theme',
    'weekStart',
    'weekNumbers',
    'onTravel',
    'serverUrl',
  ].every((key) => {
    const value = (v as Record<string, unknown>)[key]
    return (
      value === undefined || (typeof value === 'string' && value.length < 2000)
    )
  })

/**
 * Reads a backup file. Returns the backup or a message saying what is wrong.
 * A part a newer version adds is left out; one this version knows has to be
 * whole and sound, or the file is refused.
 */
export function parseBackup(text: string): Backup | string {
  let parsed: Record<string, unknown>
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
  if (parsed.version !== 1 && parsed.version !== 2) {
    return 'This backup was made by a newer version of Quiet Calendar.'
  }
  const { reminders, blocks, checklists, checks, settings } = parsed
  let parts: Part[]
  if (parsed.version === 1) {
    // The whole calendar; checklists only once they existed.
    parts = ['reminders', 'blocks']
    if (checklists !== undefined || checks !== undefined) parts.push('habits')
  } else {
    if (!Array.isArray(parsed.parts)) return 'This backup is incomplete.'
    parts = PARTS.filter((part) => (parsed.parts as unknown[]).includes(part))
  }
  const has = (part: Part) => parts.includes(part)
  const complete =
    (!has('reminders') || Array.isArray(reminders)) &&
    (!has('blocks') || Array.isArray(blocks)) &&
    (!has('habits') ||
      (parsed.version === 1
        ? (checklists === undefined || Array.isArray(checklists)) &&
          (checks === undefined || Array.isArray(checks))
        : Array.isArray(checklists) && Array.isArray(checks))) &&
    (!has('settings') || isSettings(settings))
  if (!complete) return 'This backup is incomplete.'
  const all = <T>(list: unknown, check: (v: unknown) => v is T) =>
    (list as unknown[] | undefined)?.every(check) ?? true
  if (
    (has('reminders') && !all(reminders, isReminder)) ||
    (has('blocks') && !all(blocks, isBlock)) ||
    (has('habits') && (!all(checklists, isChecklist) || !all(checks, isChecks)))
  ) {
    return 'Some entries in this backup are damaged.'
  }
  // Sync tells entries apart by id alone, whatever their kind.
  const ids = [reminders, blocks, checklists, checks].flatMap((list) =>
    Array.isArray(list) ? list.map((x: { id: string }) => x.id) : [],
  )
  if (new Set(ids).size !== ids.length) {
    return 'Two entries in this backup have the same id.'
  }
  return {
    app: 'quiet-calendar',
    version: parsed.version,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
    parts,
    reminders: has('reminders') ? (reminders as Reminder[]) : undefined,
    blocks: has('blocks') ? (blocks as TimeBlock[]) : undefined,
    checklists: has('habits') ? ((checklists ?? []) as Checklist[]) : undefined,
    checks: has('habits') ? ((checks ?? []) as DayChecks[]) : undefined,
    settings: has('settings') ? (settings as SettingsBackup) : undefined,
  }
}

type List = 'reminders' | 'blocks' | 'checklists' | 'checks'

/**
 * The list each id here is in, leaving out `except`. An entry from a file
 * whose id is already used here by another kind of entry is skipped: sync
 * tells entries apart by id alone, so one would overwrite the other.
 */
function owners(data: CalendarData, except: List[] = []): Map<string, List> {
  const owner = new Map<string, List>()
  for (const list of ['reminders', 'blocks', 'checklists', 'checks'] as const) {
    if (except.includes(list)) continue
    for (const x of data[list]) owner.set(x.id, list)
  }
  return owner
}

/**
 * Events for whole days came in from other calendars as reminders before there
 * were blocks for them. Those that are all day in the `backup` become that
 * here, still going off when they did, instead of being left out for having
 * the id of a reminder.
 */
function withAllDay(
  data: CalendarData,
  backup: Backup,
  now: number,
): { data: CalendarData; changed: number } {
  const reminders = new Map(data.reminders.map((x) => [x.id, x]))
  const blocks = (backup.blocks ?? []).flatMap((block) => {
    const was = block.allDay && reminders.get(block.id)
    if (!was) return []
    const { effort, colour, countdown } = was
    const skipped = new Set([...(block.skipped ?? []), ...(was.skipped ?? [])])
    const time = toLocalInputValue(new Date(was.at)).slice(11)
    return {
      ...block,
      effort,
      colour,
      countdown,
      skipped: skipped.size > 0 ? [...skipped].sort() : undefined,
      alertOn: block.alertOn ?? { daysBefore: 0, time },
      updatedAt: stampAfter([was.updatedAt, block.updatedAt], now),
    }
  })
  if (blocks.length === 0) return { data, changed: 0 }
  const ids = new Set(blocks.map((x) => x.id))
  return {
    data: {
      ...data,
      reminders: data.reminders.filter((x) => !ids.has(x.id)),
      blocks: [...data.blocks, ...blocks],
      unsynced: [...new Set([...data.unsynced, ...ids])],
    },
    changed: blocks.length,
  }
}

/**
 * Brings the entries of a backup into the calendar. An entry missing here is
 * added, even one deleted since the backup was made, and gets a fresh change
 * time so a sync doesn't delete it again. An entry that is here is replaced
 * only if the backup's version is newer. Entries not in the backup stay.
 * Only the chosen `parts` are brought in; settings are applied elsewhere.
 */
export function importBackup(
  data: CalendarData,
  backup: Backup,
  now = Date.now(),
  parts: readonly Part[] = backup.parts,
): {
  data: CalendarData
  /** Reminders and time blocks added or replaced. */
  added: number
  updated: number
  /** Checklists added or replaced. */
  addedLists: number
  updatedLists: number
  /** Entries skipped because their id is used here by another kind. */
  skipped: number
} {
  let changed = 0
  if (parts.includes('blocks')) {
    ;({ data, changed } = withAllDay(data, backup, now))
  }
  let { reminders, blocks, checklists, checks } = data
  const counts = {
    entry: { added: 0, updated: changed },
    list: { added: 0, updated: 0 },
    // A day's ticks aren't counted on their own.
    ticks: { added: 0, updated: 0 },
  }

  const owner = owners(data)
  let skipped = 0
  // Looked up by id rather than searched, as a backup of a few years holds
  // thousands of entries: searching for each took seconds.
  const unsynced = new Set(data.unsynced)
  const undeleted = new Set<string>()
  const deletedAt = new Map(data.deleted.map((x) => [x.id, x.updatedAt]))

  function bring<T extends { id: string; updatedAt?: number }>(
    list: T[],
    incoming: T[],
    kind: keyof typeof counts,
    name: List,
  ): T[] {
    const result = [...list]
    const at = new Map(list.map((x, i) => [x.id, i]))
    for (const entry of incoming) {
      if ((owner.get(entry.id) ?? name) !== name) {
        skipped++
        continue
      }
      const i = at.get(entry.id)
      const local = i === undefined ? undefined : result[i]
      if (local && (local.updatedAt ?? 0) >= (entry.updatedAt ?? 0)) continue
      unsynced.add(entry.id)
      undeleted.add(entry.id)
      if (i !== undefined) {
        counts[kind].updated++
        result[i] = entry
      } else {
        counts[kind].added++
        at.set(entry.id, result.length)
        // After its deletion here, should a clock ahead have stamped that.
        const updatedAt = stampAfter(
          [deletedAt.get(entry.id), entry.updatedAt],
          now,
        )
        result.push({ ...entry, updatedAt })
      }
    }
    return result
  }

  const take = (part: Part) =>
    parts.includes(part) && backup.parts.includes(part)
  if (take('reminders')) {
    reminders = bring(reminders, backup.reminders!, 'entry', 'reminders')
  }
  if (take('blocks')) {
    blocks = bring(blocks, backup.blocks!, 'entry', 'blocks')
  }
  if (take('habits')) {
    checklists = bring(checklists, backup.checklists!, 'list', 'checklists')
    checks = bring(checks, backup.checks!, 'ticks', 'checks')
  }
  const deleted = data.deleted.filter((x) => !undeleted.has(x.id))
  return {
    data: {
      ...data,
      reminders,
      blocks,
      checklists,
      checks,
      unsynced: [...unsynced],
      deleted,
    },
    added: counts.entry.added,
    updated: counts.entry.updated,
    addedLists: counts.list.added,
    updatedLists: counts.list.updated,
    skipped,
  }
}

/**
 * Makes the chosen `parts` of the calendar exactly what the backup holds:
 * entries of those parts that aren't in it are deleted, and every entry in
 * it gets a fresh change time. Both go out with the next sync, so the other
 * devices end up the same. Parts not chosen stay as they are.
 */
export function replaceFromBackup(
  data: CalendarData,
  backup: Backup,
  parts: readonly Part[],
  now = Date.now(),
): {
  data: CalendarData
  /** Entries and checklists taken out, and brought in from the file. */
  removed: number
  brought: number
  /** Of those brought in, the ones here that differ from the file's version. */
  changed: number
  /** Entries skipped because their id is used here by another kind. */
  skipped: number
} {
  const take = (part: Part) =>
    parts.includes(part) && backup.parts.includes(part)
  if (take('blocks')) ({ data } = withAllDay(data, backup, now))
  // Lists being replaced give up their ids; the others keep theirs.
  const replaced: List[] = [
    ...(take('reminders') ? (['reminders'] as const) : []),
    ...(take('blocks') ? (['blocks'] as const) : []),
    ...(take('habits') ? (['checklists', 'checks'] as const) : []),
  ]
  const owner = owners(data, replaced)
  let skipped = 0
  let { unsynced, deleted } = data
  let removed = 0
  let brought = 0
  let changed = 0
  // Compared without the change time, which every copy has its own of.
  const content = (x: { updatedAt?: number }) =>
    JSON.stringify({ ...x, updatedAt: undefined, times: undefined })

  function replace<T extends { id: string; updatedAt?: number }>(
    local: T[],
    fromFile: T[],
    kind: SyncKind,
    counted: boolean,
  ): T[] {
    const incoming = fromFile.filter((x) => !owner.has(x.id))
    skipped += fromFile.length - incoming.length
    const keep = new Set(incoming.map((x) => x.id))
    const gone = local.filter((x) => !keep.has(x.id))
    if (counted) {
      removed += gone.length
      brought += incoming.length
      const here = new Map(local.map((x) => [x.id, content(x)]))
      changed += incoming.filter(
        (x) => here.has(x.id) && here.get(x.id) !== content(x),
      ).length
    }
    // Every change goes after what it replaces, here or in the file, should a
    // clock ahead have stamped that later than now.
    const before = new Map<string, number>()
    for (const x of [...deleted, ...local]) {
      const at = x.updatedAt ?? 0
      before.set(x.id, Math.max(at, before.get(x.id) ?? at))
    }
    const stamp = (x: T) => stampAfter([before.get(x.id), x.updatedAt], now)
    const goneIds = new Set(gone.map((x) => x.id))
    deleted = [
      ...deleted.filter((x) => !keep.has(x.id) && !goneIds.has(x.id)),
      ...gone.map((x) => ({ id: x.id, kind, updatedAt: stamp(x) })),
    ]
    const touched = [...gone, ...incoming].map((x) => x.id)
    unsynced = [...new Set([...unsynced, ...touched])]
    return incoming.map((x) => ({ ...x, updatedAt: stamp(x) }))
  }

  const next = { ...data }
  if (take('reminders')) {
    next.reminders = replace(
      data.reminders,
      backup.reminders!,
      'reminder',
      true,
    )
  }
  if (take('blocks')) {
    next.blocks = replace(data.blocks, backup.blocks!, 'block', true)
  }
  if (take('habits')) {
    next.checklists = replace(
      data.checklists,
      backup.checklists!,
      'checklist',
      true,
    )
    // A day's ticks aren't counted on their own.
    next.checks = replace(data.checks, backup.checks!, 'checks', false)
  }
  return {
    data: { ...next, unsynced, deleted },
    removed,
    brought,
    changed,
    skipped,
  }
}
