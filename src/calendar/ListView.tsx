import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { AgendaRow } from './AgendaRow'
import { addDays, isSameDay, startOfDay, yearIfOther } from './dates'
import { isAhead, isAllDay, type DayItem } from './day'
import { isOver, isRepeating } from './recurrence'
import { repeatLabel } from './repeatLabel'
import { matches } from './search'
import type { Reminder, TimeBlock } from './types'

interface Props {
  reminders: Reminder[]
  blocks: TimeBlock[]
  onEditReminder: (r: Reminder) => void
  onEditBlock: (b: TimeBlock) => void
  /** Goes up each time / is pressed, to focus the search box. */
  searchPresses: number
}

/** Past entries are drawn this many at a time, newest first. */
const PAST_PAGE = 200

/** Whether an entry began before `today`, or for whole days ended before it. */
const isPast = (item: DayItem, today: number) =>
  item.kind === 'block' && isAllDay(item)
    ? item.end.getTime() <= today
    : item.at.getTime() < today

function formatDay(d: Date) {
  const date = d.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: yearIfOther(d),
  })
  if (isSameDay(d, new Date())) return `Today, ${date}`
  if (isSameDay(d, addDays(new Date(), 1))) return `Tomorrow, ${date}`
  return date
}

/**
 * Groups entries by day, keeping their order. What began before `from` is with
 * that day.
 */
function byDay(items: DayItem[], from: number) {
  const groups: { day: Date; items: DayItem[] }[] = []
  for (const item of items) {
    const day = new Date(Math.max(startOfDay(item.at).getTime(), from))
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
  searchPresses,
}: Props) {
  const [typed, setTyped] = useState('')
  // The box shows each key at once; the list follows when it can, so typing
  // never waits for years of entries to be filtered and drawn.
  const query = useDeferredValue(typed)
  const [pastOpen, setPastOpen] = useState(false)
  const [pastShown, setPastShown] = useState(PAST_PAGE)
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (searchPresses > 0) search.current?.focus()
  }, [searchPresses])
  const today = startOfDay(new Date()).getTime()

  const timeOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes()
  const repeating: DayItem[] = [
    ...reminders
      .filter((r) => isRepeating(r) && matches(query, r.title, r.description))
      .map((r) => ({
        kind: 'reminder' as const,
        entry: r,
        at: new Date(r.at),
      })),
    ...blocks
      .filter((b) => isRepeating(b) && matches(query, b.title, b.description))
      .map((b) => ({
        kind: 'block' as const,
        entry: b,
        at: new Date(b.start),
        end: new Date(b.end),
      })),
  ].sort(
    // Those that had their last day come after the others.
    (x, y) =>
      Number(isOver(x.entry, new Date(today))) -
        Number(isOver(y.entry, new Date(today))) ||
      timeOfDay(x.at) - timeOfDay(y.at),
  )

  const dated: DayItem[] = [
    ...reminders
      .filter((r) => !isRepeating(r) && matches(query, r.title, r.description))
      .map((r) => ({
        kind: 'reminder' as const,
        entry: r,
        at: new Date(r.at),
      })),
    ...blocks
      .filter((b) => !isRepeating(b) && matches(query, b.title, b.description))
      .map((b) => ({
        kind: 'block' as const,
        entry: b,
        at: new Date(b.start),
        end: new Date(b.end),
      })),
  ].sort((x, y) => x.at.getTime() - y.at.getTime())

  const upcoming = dated.filter((x) => !isPast(x, today))
  const past = dated.filter((x) => isPast(x, today)).reverse()

  const open = (item: DayItem) =>
    item.kind === 'block' ? onEditBlock(item.entry) : onEditReminder(item.entry)

  const now = new Date()
  const days = (items: DayItem[], from = 0) =>
    byDay(items, from).map(({ day, items }) => (
      <section key={day.getTime()}>
        <h2 className="section-title">{formatDay(day)}</h2>
        <ul className="agenda">
          {items.map((item) => (
            <AgendaRow
              key={`${item.kind}-${item.entry.id}`}
              item={item}
              done={!isAhead(item, now)}
              onOpen={open}
            />
          ))}
        </ul>
      </section>
    ))

  const empty = repeating.length === 0 && dated.length === 0

  return (
    <div className="list-view">
      <input
        ref={search}
        className="list-search"
        type="search"
        placeholder="Search titles and descriptions"
        aria-label="Search"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />

      {empty && (
        <p className="list-empty">
          {query ? 'Nothing matches that search.' : 'Nothing here yet.'}
        </p>
      )}

      {repeating.length > 0 && (
        <section>
          <h2 className="section-title">Repeating</h2>
          <ul className="agenda">
            {repeating.map((item) => (
              <AgendaRow
                key={`${item.kind}-${item.entry.id}`}
                item={item}
                meta={repeatLabel(item.entry)}
                done={isOver(item.entry, now)}
                onOpen={open}
              />
            ))}
          </ul>
        </section>
      )}

      {days(upcoming, today)}

      {past.length > 0 && (
        <details
          className="earlier"
          open={pastOpen}
          onToggle={(e) => setPastOpen(e.currentTarget.open)}
        >
          <summary>Past ({past.length})</summary>
          {/* Drawn only while open: a few years of entries took seconds. */}
          {pastOpen && days(past.slice(0, pastShown))}
          {pastOpen && past.length > pastShown && (
            <button
              type="button"
              className="show-earlier"
              onClick={() => setPastShown((n) => n + PAST_PAGE)}
            >
              Show earlier
            </button>
          )}
        </details>
      )}
    </div>
  )
}
