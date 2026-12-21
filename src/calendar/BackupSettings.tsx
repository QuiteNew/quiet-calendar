import { useRef, useState, type ChangeEvent } from 'react'
import { saveFile, wasCancelled } from '../saveFile'
import { currentSettings } from '../settingsBackup'
import {
  EXPORT_CHOICES,
  backupFileName,
  importBackup,
  makeBackup,
  parseBackup,
  type ExportChoice,
} from './backup'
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

/** Export the calendar to a file and import it back. */
export function BackupSettings({
  data,
  updateAll,
}: {
  data: CalendarData
  updateAll: (change: (d: CalendarData) => CalendarData) => void
}) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const [choice, setChoice] = useState<ExportChoice>('everything')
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

  async function handleImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setMessage('')
    const backup = parseBackup(await file.text())
    if (typeof backup === 'string') return setError(backup)
    const result = importBackup(data, backup)
    updateAll(() => result.data)
    const added = counted(result.added, result.addedLists)
    const updated = counted(result.updated, result.updatedLists)
    const done = [added && `added ${added}`, updated && `updated ${updated}`]
      .filter(Boolean)
      .join(', ')
    setMessage(
      done
        ? `Done: ${done}.`
        : 'Everything in this backup is already in your calendar.',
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
        onChange={handleImport}
      />
      {message && <p role="status">{message}</p>}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
