import { useRef, useState, type ChangeEvent } from 'react'
import { saveFile, wasCancelled } from '../saveFile'
import { Sheet } from '../Sheet'
import { applySettings, currentSettings } from '../settingsBackup'
import {
  EXPORT_CHOICES,
  backupFileName,
  importBackup,
  makeBackup,
  parseBackup,
  type Backup,
  type ExportChoice,
  type Part,
} from './backup'
import { ImportForm } from './ImportForm'
import { makeIcs } from './ics'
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

/** "colour, light or dark and first day of the week". */
function listed(items: string[]): string {
  return items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
}

/** Export the calendar to a file and import it back. */
export function BackupSettings({
  data,
  updateAll,
  onServerUrl,
  onSettingsApplied,
}: {
  data: CalendarData
  updateAll: (change: (d: CalendarData) => CalendarData) => void
  /** Offers a server address from a backup; true if it was kept. */
  onServerUrl: (url: string) => boolean
  /** Called after settings from a backup changed, to show them. */
  onSettingsApplied: () => void
}) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const [choice, setChoice] = useState<ExportChoice>('everything')
  /** A file read and waiting for the parts to bring in to be picked. */
  const [opened, setOpened] = useState<{
    backup: Backup
    fileName: string
  } | null>(null)
  const chosen = EXPORT_CHOICES.find((x) => x.id === choice)!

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
          makeIcs(data),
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
    if (!file) return
    setError('')
    setMessage('')
    const backup = parseBackup(await file.text())
    if (typeof backup === 'string') return setError(backup)
    setOpened({ backup, fileName: file.name })
  }

  function handleImport(backup: Backup, parts: Part[]) {
    setOpened(null)
    const result = importBackup(data, backup, Date.now(), parts)
    updateAll(() => result.data)
    const added = counted(result.added, result.addedLists)
    const updated = counted(result.updated, result.updatedLists)
    const done = [added && `added ${added}`, updated && `updated ${updated}`]
    if (parts.includes('settings') && backup.settings) {
      const changed = applySettings(backup.settings, onServerUrl)
      if (changed.length > 0) {
        done.push(`changed the ${listed(changed)}`)
        onSettingsApplied()
      }
    }
    const said = done.filter(Boolean).join(', ')
    setMessage(
      said
        ? `Done: ${said}.`
        : 'Everything picked from this file is already here.',
    )
  }

  return (
    <div className="backup-settings">
      <p>
        Save the app to a file, all of it or one part, or bring it back from
        one. Importing adds what is missing and keeps everything else.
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
        accept=".json,application/json"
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
            backup={opened.backup}
            fileName={opened.fileName}
            onImport={(parts) => handleImport(opened.backup, parts)}
            onClose={() => setOpened(null)}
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
