import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { useRef, useState, type ChangeEvent } from 'react'
import { backupFileName, importBackup, makeBackup, parseBackup } from './backup'
import { makeIcs } from './ics'
import type { CalendarData } from './types'

const native = Capacitor.isNativePlatform()

/**
 * Saves a file. The browser downloads it; the Android app writes it to its
 * cache and opens the share sheet, so it can go to Files, Drive or a chat.
 */
async function saveFile(text: string, name: string, type: string) {
  if (native) {
    const { uri } = await Filesystem.writeFile({
      path: name,
      data: text,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    })
    await Share.share({ title: name, files: [uri] })
    return
  }
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

const plural = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`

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

  async function handleExport(format: 'backup' | 'ics') {
    setError('')
    setMessage('')
    try {
      if (format === 'backup') {
        await saveFile(makeBackup(data), backupFileName(), 'application/json')
      } else {
        await saveFile(
          makeIcs(data),
          backupFileName(new Date(), 'ics'),
          'text/calendar',
        )
      }
    } catch (e) {
      // Closing the share sheet without picking anything isn't a problem.
      if (String(e).toLowerCase().includes('cancel')) return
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
    const done = [
      result.added > 0 && `added ${plural(result.added)}`,
      result.updated > 0 && `updated ${plural(result.updated)}`,
    ].filter(Boolean)
    setMessage(
      done.length === 0
        ? 'Everything in this backup is already in your calendar.'
        : `Done: ${done.join(' and ')}.`,
    )
  }

  return (
    <div className="backup-settings">
      <p>
        Save every reminder and time block to a file, or bring them back from
        one. Importing adds what is missing and keeps everything else.
      </p>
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
