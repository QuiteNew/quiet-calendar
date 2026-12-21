import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { AgendaRow } from './AgendaRow'
import { addDays, inWeekOrder, isSameDay, startOfDay } from './dates'
import { isAhead, type DayItem } from './day'
import { isRepeating } from './recurrence'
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

function formatDay(d: Date) {
  const date = d.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
  if (isSameDay(d, new Date())) return `Today, ${date}`
  if (isSameDay(d, addDays(new Date(), 1))) return `Tomorrow, ${date}`
  return date
}

function matches(query: string, ...texts: (string | undefined)[]) {
  const q = query.trim().toLowerCase()
  return !q || texts.some((t) => t?.toLowerCase().includes(q))
}

/** Groups entries by day, keeping their order. */
function byDay(items: DayItem[]) {
  const groups: { day: Date; items: DayItem[] }[] = []
  for (const item of items) {
    const day = startOfDay(item.at)
    const last = groups.at(-1)
    if (last && last.day.getTime() === day.getTime()) last.items.push(item)
    else groups.push({ day, items: [item] })
  }
  return groups
}

/** "Every day", "Weekdays", "Weekends", or the day names: "Mon and Wed". */
function daysLabel(days: number[]) {
  const key = [...days].sort().join('')
  if (key === '0123456') return 'Every day'
  if (key === '01234') return 'Weekdays'
  if (key === '56') return 'Weekends'
  // 1 January 2024 was a Monday, so day `d` of the week is 1 + d.
  const names = inWeekOrder(days).map((d) =>
    new Date(2024, 0, 1 + d).toLocaleDateString(undefined, {
      weekday: 'short',
    }),
  )
  return new Intl.ListFormat(undefined).format(names)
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
  ].sort((x, y) => timeOfDay(x.at) - timeOfDay(y.at))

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

  const upcoming = dated.filter((x) => x.at.getTime() >= today)
  const past = dated.filter((x) => x.at.getTime() < today).reverse()

  const open = (item: DayItem) =>
    item.kind === 'block' ? onEditBlock(item.entry) : onEditReminder(item.entry)

  const now = new Date()
  const days = (items: DayItem[]) =>
    byDay(items).map(({ day, items }) => (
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
                meta={daysLabel(item.entry.days!)}
                onOpen={open}
              />
            ))}
          </ul>
        </section>
      )}

      {days(upcoming)}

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
