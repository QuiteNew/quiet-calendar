import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { useRef, useState, type ChangeEvent } from 'react'
import { backupFileName, importBackup, makeBackup, parseBackup } from './backup'
import type { CalendarData } from './types'

const native = Capacitor.isNativePlatform()

/**
 * Saves the backup. The browser downloads it; the Android app writes it to
 * its cache and opens the share sheet, so it can go to Files, Drive or a chat.
 */
async function saveBackup(data: CalendarData) {
  const text = makeBackup(data)
  const name = backupFileName()
  if (native) {
    const { uri } = await Filesystem.writeFile({
      path: name,
      data: text,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    })
    await Share.share({ title: 'Quiet Calendar backup', files: [uri] })
    return
  }
  const url = URL.createObjectURL(
    new Blob([text], { type: 'application/json' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

const plural = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`

/** A toolbar button with a panel to export the calendar to a file and import it back. */
export function BackupPanel({
  data,
  updateAll,
}: {
  data: CalendarData
  updateAll: (change: (d: CalendarData) => CalendarData) => void
}) {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  async function handleExport() {
    setError('')
    setMessage('')
    try {
      await saveBackup(data)
    } catch (e) {
      // Closing the share sheet without picking anything isn't a problem.
      if (String(e).toLowerCase().includes('cancel')) return
      setError("Couldn't save the backup.")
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
    <div className="backup">
      <button aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Backup
      </button>
      {open && (
        <div className="backup-panel">
          <p>
            Save every reminder and time block to a file, or bring them back
            from one. Importing adds what is missing and keeps everything else.
          </p>
          <div className="sync-actions">
            <button onClick={handleExport}>Export to file</button>
            <button onClick={() => fileInput.current?.click()}>
              Import from file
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
      )}
    </div>
  )
}
