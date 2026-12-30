import { useState, type FormEvent } from 'react'
import { listsToTick } from '../checklists/checklist'
import type { Backup, Part } from './backup'
import { daysIn } from './backupSize'

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`

/** Each part a file can hold, named, with how much of it there is. */
function partsIn(backup: Backup): { part: Part; name: string; size: string }[] {
  const { ticked, written } = daysIn(backup.checks ?? [])
  const all = {
    reminders: {
      name: 'Reminders',
      size: count(backup.reminders?.length ?? 0, 'reminder', 'reminders'),
    },
    blocks: {
      name: 'Time blocks',
      size: count(backup.blocks?.length ?? 0, 'block', 'blocks'),
    },
    habits: {
      name: 'Checklists',
      size: [
        count(listsToTick(backup.checklists ?? []).length, 'list', 'lists'),
        count(ticked, 'day ticked', 'days ticked'),
        ...(written > 0
          ? [
              `energy, focus, top 3 or a line on ${count(written, 'day', 'days')}`,
            ]
          : []),
      ].join(', '),
    },
    settings: {
      name: 'Settings',
      size: 'Colours, light or dark, week start, server address',
    },
  }
  return backup.parts.map((part) => ({ part, ...all[part] }))
}

export type ImportMode = 'add' | 'replace'

/**
 * Shows what a backup file holds and lets the parts to bring in be picked,
 * either added to what is here or replacing it.
 */
export function ImportForm({
  backup,
  fileName,
  notes,
  onImport,
  onClose,
}: {
  backup: Backup
  fileName: string
  /**
   * For a file from another calendar, what comes in differently from how it
   * was there. Such a file is only ever added.
   */
  notes?: string[]
  onImport: (parts: Part[], mode: ImportMode) => void
  onClose: () => void
}) {
  const parts = partsIn(backup)
  const [chosen, setChosen] = useState<Part[]>(() => [...backup.parts])
  const [mode, setMode] = useState<ImportMode>('add')
  const made = Date.parse(backup.exportedAt)

  const toggle = (part: Part) =>
    setChosen((current) =>
      current.includes(part)
        ? current.filter((x) => x !== part)
        : [...current, part],
    )

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (chosen.length > 0) onImport(chosen, mode)
  }

  return (
    <form className="entry-form import-form" onSubmit={handleSubmit}>
      <header>
        <h2 className="sheet-title">Import from file</h2>
        <p className="import-file">
          {fileName}
          {!notes &&
            Number.isFinite(made) &&
            `, saved ${new Date(made).toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}`}
        </p>
      </header>

      <fieldset className="field">
        <legend>Bring in</legend>
        <ul className="import-parts">
          {parts.map(({ part, name, size }, i) => (
            <li key={part}>
              <label>
                <input
                  type="checkbox"
                  checked={chosen.includes(part)}
                  onChange={() => toggle(part)}
                  data-autofocus={i === 0 ? true : undefined}
                />
                <span>
                  {name}
                  <small>{size}</small>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      {notes ? (
        <ul className="import-notes">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : (
        <fieldset className="field">
          <legend>How</legend>
          <div className="segmented">
            <label>
              <input
                type="radio"
                name="import-mode"
                checked={mode === 'add'}
                onChange={() => setMode('add')}
              />
              Add
            </label>
            <label>
              <input
                type="radio"
                name="import-mode"
                checked={mode === 'replace'}
                onChange={() => setMode('replace')}
              />
              Replace
            </label>
          </div>
          <small className="field-hint">
            {mode === 'add'
              ? 'What is missing here is added and older versions are updated. Nothing here is taken away.'
              : 'The parts picked become exactly what the file holds, and the rest of them here is deleted. You are asked first.'}{' '}
            Settings are applied the same either way.
          </small>
        </fieldset>
      )}

      <footer className="form-actions">
        <button type="button" className="push-right" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" disabled={chosen.length === 0}>
          {mode === 'add' ? 'Import' : 'Replace…'}
        </button>
      </footer>
    </form>
  )
}
