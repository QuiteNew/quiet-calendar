import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ChangeEvent,
} from 'react'
import { saveFile, wasCancelled } from '../saveFile'
import { Sheet } from '../Sheet'
import { applySettings, currentSettings } from '../settingsBackup'
import {
  EXPORT_CHOICES,
  PARTS,
  backupFileName,
  importBackup,
  makeBackup,
  parseBackup,
  replaceFromBackup,
  type Backup,
  type ExportChoice,
  type Part,
} from './backup'
import { formatHour } from './dates'
import { ImportForm, type ImportMode } from './ImportForm'
import { ReplaceConfirm } from './ReplaceConfirm'
import { ALL_DAY_HOUR, decodeIcs, looksLikeIcs, makeIcs } from './ics'
import type { IcsFile } from './icsImport'
import type { CalendarData } from './types'

const entries = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`
const lists = (n: number) => `${n} ${n === 1 ? 'checklist' : 'checklists'}`

/** "3 entries and 1 checklist", leaving out what is none. */
function counted(entryCount: number, listCount: number): string {
  return [
    entryCount > 0 && entries(entryCount),
    listCount > 0 && lists(listCount),
  ]
    .filter(Boolean)
    .join(' and ')
}

/** Says how many entries were left out because their id was taken here. */
const skippedNote = (n: number) =>
  n > 0 &&
  `skipped ${counted(n, 0)} whose id is already used here by something else`

/** "colour, light or dark and first day of the week". */
function listed(items: string[]): string {
  return items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
}

/** The parts of the calendar a replace can cover, as the warning names them. */
const PART_NAMES: Record<Part, string> = {
  reminders: 'reminders',
  blocks: 'time blocks',
  habits: 'checklists',
  settings: 'settings',
}

/** What to know before bringing in a file from another calendar. */
function icsNotes({ allDay, oneByOne, unread }: IcsFile): string[] {
  const events = (n: number, what: string) =>
    `${n} ${what} ${n === 1 ? 'event' : 'events'}`
  return [
    allDay > 0 &&
      `${events(allDay, 'all-day')} will remind at ${formatHour(ALL_DAY_HOUR)}.`,
    oneByOne > 0 &&
      `${events(oneByOne, 'repeating')} that ${
        oneByOne === 1 ? "isn't weekly or has" : "aren't weekly or have"
      } an end will be added one by one, from a year ago to two years ahead.`,
    unread > 0 && `${events(unread, 'damaged')} couldn't be read.`,
    'What you brought in from this calendar before is not added twice.',
  ].filter((x) => typeof x === 'string')
}

/** Export the calendar to a file and import it back. */
export function BackupSettings({
  data,
  here,
  updateAll,
  onServerUrl,
  onSettingsApplied,
  given,
  onGivenTaken,
}: {
  data: CalendarData
  /** The entries at the times they have on this device's clock. */
  here: Pick<CalendarData, 'reminders' | 'blocks'>
  updateAll: (change: (d: CalendarData) => CalendarData) => void
  /** Offers a server address from a backup; true if it was kept. */
  onServerUrl: (url: string) => boolean
  /** Called after settings from a backup changed, to show them. */
  onSettingsApplied: () => void
  /** A file dropped on the app or opened with it, to import. */
  given: File | null
  onGivenTaken: () => void
}) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const [choice, setChoice] = useState<ExportChoice>('everything')
  /** A file read and waiting for the parts to bring in to be picked. */
  const [opened, setOpened] = useState<{
    backup: Backup
    fileName: string
    /** For a file from another calendar. */
    notes?: string[]
  } | null>(null)
  const chosen = EXPORT_CHOICES.find((x) => x.id === choice)!
  /** A replace waiting to be confirmed, with what it would take away. */
  const [replacing, setReplacing] = useState<{
    backup: Backup
    parts: Part[]
    removed: number
    changed: number
  } | null>(null)
  const [savingBackup, setSavingBackup] = useState(false)
  const [replaceError, setReplaceError] = useState('')

  async function handleExport(format: 'backup' | 'ics') {
    setError('')
    setMessage('')
    try {
      if (format === 'backup') {
        await saveFile(
          makeBackup(data, chosen.parts, currentSettings()),
          backupFileName(new Date(), 'json', choice),
          'application/json',
        )
      } else {
        await saveFile(
          makeIcs({ ...data, ...here }),
          backupFileName(new Date(), 'ics'),
          'text/calendar',
        )
      }
    } catch (e) {
      // Closing the share sheet without picking anything isn't a problem.
      if (wasCancelled(e)) return
      setError("Couldn't save the file.")
    }
  }

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) await openFile(file)
  }

  /** Reads a file and asks what to bring in from it. */
  async function openFile(file: File) {
    setError('')
    setMessage('')
    const text = decodeIcs(new Uint8Array(await file.arrayBuffer()))
    if (looksLikeIcs(text)) {
      try {
        // Loaded only now, as reading other calendars takes a library.
        const { readIcs } = await import('./icsImport')
        const read = readIcs(text)
        if (typeof read === 'string') return setError(read)
        const { backup } = read
        setOpened({ backup, fileName: file.name, notes: icsNotes(read) })
      } catch {
        setError("Couldn't read this calendar file.")
      }
      return
    }
    const backup = parseBackup(text)
    if (typeof backup === 'string') return setError(backup)
    setOpened({ backup, fileName: file.name })
  }

  const openGiven = useEffectEvent((file: File) => {
    onGivenTaken()
    setReplacing(null)
    void openFile(file).catch(() => setError("Couldn't read this file."))
  })
  useEffect(() => {
    // Just after this draw, as reading it starts by clearing old messages.
    if (given) queueMicrotask(() => openGiven(given))
  }, [given])

  /** Applies the file's settings if they were picked; says what changed. */
  function settingsFrom(backup: Backup, parts: Part[]): string {
    if (!parts.includes('settings') || !backup.settings) return ''
    const changed = applySettings(backup.settings, onServerUrl)
    if (changed.length === 0) return ''
    onSettingsApplied()
    return `changed the ${listed(changed)}`
  }

  function handleImport(backup: Backup, parts: Part[], mode: ImportMode) {
    setOpened(null)
    const entryParts = parts.filter(
      (x) => x !== 'settings' && backup.parts.includes(x),
    )
    if (mode === 'replace' && entryParts.length > 0) {
      // Worked out on the calendar as it is, to say what would be lost.
      const { removed, changed } = replaceFromBackup(data, backup, parts)
      setReplaceError('')
      setReplacing({ backup, parts, removed, changed })
      return
    }
    const result = importBackup(data, backup, Date.now(), parts)
    updateAll(() => result.data)
    const added = counted(result.added, result.addedLists)
    const updated = counted(result.updated, result.updatedLists)
    const done = [
      added && `added ${added}`,
      updated && `updated ${updated}`,
      settingsFrom(backup, parts),
      skippedNote(result.skipped),
    ]
    const said = done.filter(Boolean).join(', ')
    setMessage(
      said
        ? `Done: ${said}.`
        : 'Everything picked from this file is already here.',
    )
  }

  function replace(backedUp: boolean) {
    if (!replacing) return
    const { backup, parts } = replacing
    setReplacing(null)
    const result = replaceFromBackup(data, backup, parts)
    updateAll(() => result.data)
    const names = parts
      .filter((x) => x !== 'settings' && backup.parts.includes(x))
      .map((x) => PART_NAMES[x])
    const done = [
      `replaced the ${listed(names)} with the file's`,
      result.removed > 0 && `deleted ${counted(result.removed, 0)}`,
      settingsFrom(backup, parts),
      skippedNote(result.skipped),
    ]
    setMessage(
      `Done: ${done.filter(Boolean).join(', ')}.${
        backedUp ? ' The calendar as it was is in the backup file.' : ''
      }`,
    )
  }

  async function backupAndReplace() {
    setSavingBackup(true)
    setReplaceError('')
    try {
      await saveFile(
        makeBackup(data, PARTS, currentSettings()),
        backupFileName(),
        'application/json',
      )
    } catch (e) {
      setReplaceError(
        wasCancelled(e)
          ? 'The backup was not saved, so nothing was replaced.'
          : "Couldn't save the backup, so nothing was replaced.",
      )
      return
    } finally {
      setSavingBackup(false)
    }
    replace(true)
  }

  return (
    <div className="backup-settings">
      <p>
        Save the app to a file, all of it or one part, or bring it back from
        one. An .ics file from another calendar can be imported as well.
      </p>
      <label className="field export-choice">
        <span>What to export</span>
        <select
          value={choice}
          onChange={(e) => setChoice(e.target.value as ExportChoice)}
          aria-describedby="export-choice-hint"
        >
          {EXPORT_CHOICES.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <small id="export-choice-hint" className="field-hint">
          {chosen.hint}
        </small>
      </label>
      <div className="sync-actions">
        <button onClick={() => handleExport('backup')}>Export to file</button>
        <button onClick={() => fileInput.current?.click()}>
          Import from file
        </button>
      </div>
      <p>
        To see your entries in another calendar app, export them as an .ics file
        and open it there. That copy doesn't stay in sync.
      </p>
      <div className="sync-actions">
        <button onClick={() => handleExport('ics')}>
          Export for other calendars
        </button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept=".json,.ics,application/json,text/calendar"
        hidden
        onChange={handleFile}
      />
      <Sheet
        open={opened !== null}
        onClose={() => setOpened(null)}
        label="Import from file"
      >
        {opened && (
          <ImportForm
            // Another file starts over with its own parts picked.
            key={`${opened.fileName} ${opened.backup.exportedAt}`}
            backup={opened.backup}
            fileName={opened.fileName}
            notes={opened.notes}
            onImport={(parts, mode) => handleImport(opened.backup, parts, mode)}
            onClose={() => setOpened(null)}
          />
        )}
      </Sheet>
      <Sheet
        open={replacing !== null}
        onClose={() => setReplacing(null)}
        label="Replace from file"
      >
        {replacing && (
          <ReplaceConfirm
            parts={listed(
              replacing.parts
                .filter(
                  (x) => x !== 'settings' && replacing.backup.parts.includes(x),
                )
                .map((x) => PART_NAMES[x]),
            )}
            removed={replacing.removed}
            changed={replacing.changed}
            busy={savingBackup}
            error={replaceError}
            onCancel={() => setReplacing(null)}
            onBackupAndReplace={backupAndReplace}
            onReplace={() => replace(false)}
          />
        )}
      </Sheet>
      {message && <p role="status">{message}</p>}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
