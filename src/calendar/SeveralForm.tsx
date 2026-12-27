import { useMemo, useState } from 'react'
import { describe } from './describe'
import type { QuickEntry } from './quickAdd'
import { parseLines } from './quickLines'
import { TimeField } from './TimeField'

interface Props {
  /** What has been typed, kept outside so closing the sheet doesn't lose it. */
  text: string
  onText: (text: string) => void
  onAdd: (entries: QuickEntry[]) => void
  onClose: () => void
}

/**
 * Everything on your mind, one thing on each line, to add in one go. Under it
 * is what each line was read as, before anything is added.
 */
export function SeveralForm({ text, onText, onAdd, onClose }: Props) {
  const [time, setTime] = useState('09:00')
  const lines = useMemo(() => parseLines(text, time), [text, time])
  const entries = lines.flatMap((x) => (x.entry ? [x.entry] : []))

  function add() {
    if (entries.length === 0) return
    // Read again, as time has passed since the last letter was typed.
    const now = parseLines(text, time)
    onAdd(now.flatMap((x) => (x.entry ? [x.entry] : [])))
    const left = now.filter((x) => !x.entry)
    onText(left.map((x) => x.text).join('\n'))
    if (left.length === 0) onClose()
  }

  return (
    <form
      className="entry-form several"
      onSubmit={(e) => {
        e.preventDefault()
        add()
      }}
    >
      <h2 className="sheet-title">Several at once</h2>
      <div className="field">
        <label htmlFor="several-text">One thing on each line</label>
        <textarea
          id="several-text"
          data-autofocus
          value={text}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add()
          }}
          placeholder={
            'dentist tue 4pm\ngym every mon wed 7-8am\nbuy flowers tomorrow'
          }
          aria-describedby="several-lines"
        />
      </div>
      <div className="field">
        <span>Time for lines without one</span>
        <TimeField
          label="Time for lines without one"
          value={time}
          onChange={setTime}
        />
      </div>
      {lines.length > 0 && (
        <ul className="several-lines" id="several-lines">
          {lines.map(({ text, entry, problem }, i) => (
            <li key={i}>
              <span>{entry?.title ?? text}</span>
              <small className={entry ? undefined : 'problem'}>
                {entry ? describe(entry) : problem}
              </small>
            </li>
          ))}
        </ul>
      )}
      <footer className="form-actions">
        <button type="button" className="push-right" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" disabled={entries.length === 0}>
          {entries.length > 1 ? `Add ${entries.length}` : 'Add'}
        </button>
      </footer>
    </form>
  )
}
