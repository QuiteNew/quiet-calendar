import { useState, type FormEvent } from 'react'
import { Icon } from '../Icon'
import type { Checklist, DayChecks } from '../calendar/types'
import { doneOn, itemsOn, listsOn } from './checklist'

interface Props {
  /** The day shown, as a local date (2026-12-18). */
  day: string
  /** Today, so days to come can be looked at but not ticked yet. */
  today: string
  checklists: Checklist[]
  checks: DayChecks[]
  onAdd: (list: string, title: string) => void
  onRemove: (list: string, item: string) => void
  onToggle: (list: string, item: string) => void
  /** Opens the checklist's sheet, to rename, change or delete it. */
  onEdit: (list: Checklist) => void
}

/** "Dec 1 – Dec 31, day 18 of 31" for the day shown in a period. */
function periodLine(list: Checklist, day: string): string {
  const date = (key: string) => {
    const [y, m, d] = key.split('-').map(Number)
    return new Date(y, m - 1, d)
  }
  const short = (key: string) =>
    date(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  const days = (a: string, b: string) =>
    Math.round((date(b).getTime() - date(a).getTime()) / 86_400_000) + 1
  return `${short(list.from!)} – ${short(list.to!)}, day ${days(list.from!, day)} of ${days(list.from!, list.to!)}`
}

/** One checklist on the day shown, with a field to add to it. */
function ChecklistCard({
  list,
  day,
  today,
  checks,
  onAdd,
  onRemove,
  onToggle,
  onEdit,
}: Omit<Props, 'checklists'> & { list: Checklist }) {
  const [title, setTitle] = useState('')
  const items = itemsOn(list, day)
  const done = doneOn(checks, list.id, day)
  const ahead = day > today
  const count = items.filter((x) => done.includes(x.id)).length
  const meta = [
    list.kind === 'period' && periodLine(list, day),
    items.length > 0 &&
      (ahead ? 'Not yet' : `${count} of ${items.length} done`),
  ]
    .filter(Boolean)
    .join(' · ')

  function add(e: FormEvent) {
    e.preventDefault()
    const name = title.trim()
    if (!name) return
    onAdd(list.id, name)
    setTitle('')
  }

  const headingId = `checklist-${list.id}`
  return (
    <section className="card checklist" aria-labelledby={headingId}>
      <header className="checklist-head">
        <div>
          <h2 id={headingId}>{list.title}</h2>
          {meta && <p className="checklist-meta">{meta}</p>}
        </div>
        <button
          className="icon-button check-remove"
          aria-label={`Edit “${list.title}”`}
          title="Edit"
          onClick={() => onEdit(list)}
        >
          <Icon name="edit" />
        </button>
      </header>

      {items.length === 0 ? (
        <p className="card-note">
          {list.kind === 'period'
            ? 'Add what you want to do on each day of this period.'
            : 'Add what you want to do every day.'}{' '}
          Each day starts with everything unticked, and what you tick is kept
          for that day.
        </p>
      ) : (
        <ul className="checklist-items">
          {items.map((item) => (
            <li key={item.id}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={done.includes(item.id)}
                  disabled={ahead}
                  onChange={() => onToggle(list.id, item.id)}
                />
                <span className="check-box" aria-hidden>
                  <Icon name="check" />
                </span>
                <span className="check-title">{item.title}</span>
              </label>
              <button
                className="icon-button check-remove"
                aria-label={`Remove “${item.title}” from this day on`}
                title="Remove from this day on"
                onClick={() => onRemove(list.id, item.id)}
              >
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <form className="checklist-add" onSubmit={add}>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add an item"
          aria-label={`New item for ${list.title}`}
          enterKeyHint="done"
        />
        <button type="submit" disabled={!title.trim()}>
          Add
        </button>
      </form>
    </section>
  )
}

/** The checklists that run on the day shown, Every day first. */
export function ChecklistsView({ checklists, ...rest }: Props) {
  return (
    <div className="checklists">
      {listsOn(checklists, rest.day).map((list) => (
        <ChecklistCard key={list.id} list={list} {...rest} />
      ))}
    </div>
  )
}
