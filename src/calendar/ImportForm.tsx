import { useState, type FormEvent } from 'react'
import type { Backup, Part } from './backup'

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`

/** Each part a file can hold, named, with how much of it there is. */
function partsIn(backup: Backup): { part: Part; name: string; size: string }[] {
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
      size: `${count(backup.checklists?.length ?? 0, 'list', 'lists')}, ${count(
        backup.checks?.length ?? 0,
        'day ticked',
        'days ticked',
      )}`,
    },
    settings: {
      name: 'Settings',
      size: 'Colours, light or dark, week start, server address',
    },
  }
  return backup.parts.map((part) => ({ part, ...all[part] }))
}

/**
 * Shows what a backup file holds and lets the parts to bring in be picked.
 * Entries are added to what is here; nothing here is taken away.
 */
export function ImportForm({
  backup,
  fileName,
  onImport,
  onClose,
}: {
  backup: Backup
  fileName: string
  onImport: (parts: Part[]) => void
  onClose: () => void
}) {
  const parts = partsIn(backup)
  const [chosen, setChosen] = useState<Part[]>(() => [...backup.parts])
  const made = Date.parse(backup.exportedAt)

  const toggle = (part: Part) =>
    setChosen((current) =>
      current.includes(part)
        ? current.filter((x) => x !== part)
        : [...current, part],
    )

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (chosen.length > 0) onImport(chosen)
  }

  return (
    <form className="entry-form import-form" onSubmit={handleSubmit}>
      <header>
        <h2 className="sheet-title">Import from file</h2>
        <p className="import-file">
          {fileName}
          {Number.isFinite(made) &&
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
        <small className="field-hint">
          What is missing here is added and older versions are updated. Nothing
          here is taken away.
        </small>
      </fieldset>

      <footer className="form-actions">
        <button type="button" className="push-right" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" disabled={chosen.length === 0}>
          Import
        </button>
      </footer>
    </form>
  )
}
