import { AgendaRow } from './AgendaRow'
import { countdowns, daysLeft } from './countdown'
import { formatTime } from './dates'
import { isAllDay, type DayItem } from './day'
import type { Reminder, TimeBlock } from './types'

/** How many are shown; the ones further off are folded away. */
const NEAREST = 5

/** On the Today page, the days until what they are counted down to. */
export function CountdownsToday({
  reminders,
  blocks,
  now,
  onOpen,
}: {
  reminders: Reminder[]
  blocks: TimeBlock[]
  now: Date
  onOpen: (item: DayItem) => void
}) {
  const all = countdowns(reminders, blocks, now)
  if (all.length === 0) return null
  const rows = all.map(({ item, days }) => (
    <AgendaRow
      key={item.entry.id}
      item={item}
      when={daysLeft(days)}
      meta={`${item.at.toLocaleDateString(undefined, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        // Within a year there is only one such date.
        year: days < 365 ? undefined : 'numeric',
      })}${isAllDay(item) ? '' : `, ${formatTime(item.at)}`}`}
      onOpen={onOpen}
    />
  ))
  return (
    <section aria-labelledby="today-until">
      <h2 className="section-title" id="today-until">
        Days until
      </h2>
      <ul className="agenda">{rows.slice(0, NEAREST)}</ul>
      {rows.length > NEAREST && (
        <details className="earlier">
          <summary>Further off ({rows.length - NEAREST})</summary>
          <ul className="agenda">{rows.slice(NEAREST)}</ul>
        </details>
      )}
    </section>
  )
}
