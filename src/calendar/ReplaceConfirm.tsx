import { useState } from 'react'

const entries = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`

/**
 * Asks before the chosen parts are replaced by a file: cancel, save a backup
 * of what is here first, or replace without one, which asks once more since
 * nothing can bring the old entries back afterwards.
 */
export function ReplaceConfirm({
  parts,
  removed,
  changed,
  busy,
  error,
  onCancel,
  onBackupAndReplace,
  onReplace,
}: {
  /** The parts being replaced, named: "reminders and time blocks". */
  parts: string
  /** Entries here that aren't in the file and will be deleted. */
  removed: number
  /** Entries here that go back to the file's version. */
  changed: number
  /** While the backup is being saved. */
  busy: boolean
  error: string
  onCancel: () => void
  onBackupAndReplace: () => void
  onReplace: () => void
}) {
  const [sure, setSure] = useState(false)
  const loss = [
    removed > 0 &&
      `${entries(removed)} here that aren't in the file will be deleted`,
    changed > 0 && `${entries(changed)} will go back to the file's version`,
  ].filter(Boolean)

  return (
    // Backup and replace is the form's own action, so Enter takes the safe way.
    <form
      className="entry-form replace-confirm"
      onSubmit={(e) => {
        e.preventDefault()
        if (!sure && !busy) onBackupAndReplace()
      }}
    >
      <header>
        <h2 className="sheet-title">
          {sure ? 'Replace without a backup?' : `Replace ${parts}?`}
        </h2>
      </header>
      {sure ? (
        <p>
          This can't be undone. Without a backup, what is replaced is gone for
          good, here and on your other devices once they sync.
        </p>
      ) : (
        <>
          <p>
            Your {parts} will become exactly what the file holds.
            {loss.length > 0 && ` ${loss.join(', and ')}.`} Your other devices
            follow once they sync.
          </p>
          <p>
            Backup and replace saves everything as it is now to a file first, so
            it can be brought back.
          </p>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <footer className="form-actions">
        <button
          type="button"
          className="push-right"
          onClick={onCancel}
          data-autofocus
        >
          Cancel
        </button>
        {sure ? (
          <button type="button" className="danger" onClick={onReplace}>
            Replace without a backup
          </button>
        ) : (
          <>
            <button type="submit" disabled={busy}>
              {busy ? 'Saving backup…' : 'Backup and replace'}
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => setSure(true)}
            >
              Replace
            </button>
          </>
        )}
      </footer>
    </form>
  )
}
