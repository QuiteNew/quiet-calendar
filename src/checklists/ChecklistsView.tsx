import { useState, type FormEvent } from 'react'
import { Icon } from '../Icon'
import type { Checklist, DayChecks } from '../calendar/types'
import { EVERY_DAY, doneOn, emptyEveryDay, itemsOn } from './checklist'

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
}: Omit<Props, 'checklists'> & { list: Checklist }) {
  const [title, setTitle] = useState('')
  const items = itemsOn(list, day)
  const done = doneOn(checks, list.id, day)
  const ahead = day > today
  const count = items.filter((x) => done.includes(x.id)).length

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
        <h2 id={headingId}>{list.title}</h2>
        {items.length > 0 && (
          <p className="checklist-count">
            {ahead ? 'Not yet' : `${count} of ${items.length} done`}
          </p>
        )}
      </header>

      {items.length === 0 ? (
        <p className="card-note">
          Add what you want to do every day. Each day starts with everything
          unticked, and what you tick is kept for that day.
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

/**
 * The checklists on one day. The one kept forever is always first, even
 * before anything is added to it.
 */
export function ChecklistsView({ checklists, ...rest }: Props) {
  const everyDay = checklists.find((x) => x.id === EVERY_DAY) ?? emptyEveryDay()
  const others = checklists.filter((x) => x.id !== EVERY_DAY)
  return (
    <div className="checklists">
      {[everyDay, ...others].map((list) => (
        <ChecklistCard key={list.id} list={list} {...rest} />
      ))}
    </div>
  )
}
