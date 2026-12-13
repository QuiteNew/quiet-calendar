import { useState } from 'react'
import { WEEKDAY_LABELS, formatTime, startOfDay } from './dates'
import { isRepeating } from './recurrence'
import type { Reminder, TimeBlock } from './types'

interface Props {
  reminders: Reminder[]
  blocks: TimeBlock[]
  onEditReminder: (r: Reminder) => void
  onEditBlock: (b: TimeBlock) => void
  onRemoveReminder: (id: string) => void
  onRemoveBlock: (id: string) => void
}

/** One row in the list: a one-off reminder or a time block. */
type Dated =
  | { kind: 'reminder'; r: Reminder; at: Date }
  | { kind: 'block'; b: TimeBlock; at: Date }

const formatDay = (d: Date) =>
  d.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

function matches(query: string, ...texts: (string | undefined)[]) {
  const q = query.trim().toLowerCase()
  return !q || texts.some((t) => t?.toLowerCase().includes(q))
}

/** Groups dated entries by day, keeping their order. */
function byDay(items: Dated[]) {
  const groups: { day: Date; items: Dated[] }[] = []
  for (const item of items) {
    const day = startOfDay(item.at)
    const last = groups.at(-1)
    if (last && last.day.getTime() === day.getTime()) last.items.push(item)
    else groups.push({ day, items: [item] })
  }
  return groups
}

/**
 * Every reminder and time block in one place: repeating reminders first, then
 * upcoming entries by day, with past ones folded away. A search box filters by
 * title and description.
 */
export function ListView({
  reminders,
  blocks,
  onEditReminder,
  onEditBlock,
  onRemoveReminder,
  onRemoveBlock,
}: Props) {
  const [query, setQuery] = useState('')
  const today = startOfDay(new Date()).getTime()

  const repeating = reminders
    .filter((r) => isRepeating(r) && matches(query, r.title, r.description))
    .sort((a, b) => timeOfDay(a.at) - timeOfDay(b.at))

  const dated: Dated[] = [
    ...reminders
      .filter((r) => !isRepeating(r) && matches(query, r.title, r.description))
      .map((r) => ({ kind: 'reminder' as const, r, at: new Date(r.at) })),
    ...blocks
      .filter((b) => matches(query, b.title))
      .map((b) => ({ kind: 'block' as const, b, at: new Date(b.start) })),
  ].sort((x, y) => x.at.getTime() - y.at.getTime())

  const upcoming = dated.filter((x) => x.at.getTime() >= today)
  const past = dated.filter((x) => x.at.getTime() < today).reverse()

  function row(item: Dated) {
    if (item.kind === 'reminder') {
      const { r } = item
      return (
        <li key={r.id}>
          <button className="list-open" onClick={() => onEditReminder(r)}>
            <span className="list-time">{formatTime(item.at)}</span>
            <span className="list-tag">Reminder</span>
            <span className="list-title">{r.title}</span>
            {r.description && (
              <span className="list-desc">{r.description}</span>
            )}
          </button>
          <button
            className="list-remove"
            aria-label={`Delete ${r.title}`}
            onClick={() => onRemoveReminder(r.id)}
          >
            Delete
          </button>
        </li>
      )
    }
    const { b } = item
    return (
      <li key={b.id}>
        <button className="list-open" onClick={() => onEditBlock(b)}>
          <span className="list-time">
            {formatTime(item.at)}–{formatTime(new Date(b.end))}
          </span>
          <span className="list-tag">Time block</span>
          <span className="list-title">{b.title}</span>
          {b.alertMinutesBefore != null && (
            <span className="list-desc">
              Alert {b.alertMinutesBefore} min before
            </span>
          )}
        </button>
        <button
          className="list-remove"
          aria-label={`Delete ${b.title}`}
          onClick={() => onRemoveBlock(b.id)}
        >
          Delete
        </button>
      </li>
    )
  }

  const empty = repeating.length === 0 && dated.length === 0

  return (
    <div className="list-view">
      <input
        className="list-search"
        type="search"
        placeholder="Search titles and descriptions"
        aria-label="Search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {empty && (
        <p className="list-empty">
          {query ? 'Nothing matches that search.' : 'Nothing here yet.'}
        </p>
      )}

      {repeating.length > 0 && (
        <section>
          <h2>Repeating reminders</h2>
          <ul>
            {repeating.map((r) => (
              <li key={r.id}>
                <button className="list-open" onClick={() => onEditReminder(r)}>
                  <span className="list-time">
                    {formatTime(new Date(r.at))}
                  </span>
                  <span className="list-tag">{daysLabel(r.days!)}</span>
                  <span className="list-title">{r.title}</span>
                  {r.description && (
                    <span className="list-desc">{r.description}</span>
                  )}
                </button>
                <button
                  className="list-remove"
                  aria-label={`Delete ${r.title}`}
                  onClick={() => {
                    if (confirm(`Delete every repeat of "${r.title}"?`))
                      onRemoveReminder(r.id)
                  }}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {byDay(upcoming).map(({ day, items }) => (
        <section key={day.getTime()}>
          <h2>{formatDay(day)}</h2>
          <ul>{items.map(row)}</ul>
        </section>
      ))}

      {past.length > 0 && (
        <details>
          <summary>Past ({past.length})</summary>
          {byDay(past).map(({ day, items }) => (
            <section key={day.getTime()}>
              <h2>{formatDay(day)}</h2>
              <ul>{items.map(row)}</ul>
            </section>
          ))}
        </details>
      )}
    </div>
  )
}

/** "Every day", "Weekdays", "Weekends" or the short day names. */
function daysLabel(days: number[]) {
  const key = [...days].sort().join('')
  if (key === '0123456') return 'Every day'
  if (key === '01234') return 'Weekdays'
  if (key === '56') return 'Weekends'
  return [...days]
    .sort()
    .map((d) => WEEKDAY_LABELS[d])
    .join(' ')
}

function timeOfDay(iso: string) {
  const d = new Date(iso)
  return d.getHours() * 60 + d.getMinutes()
}
