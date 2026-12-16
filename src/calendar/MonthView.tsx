import { useState } from 'react'
import { useNow } from '../useNow'
import { AgendaRow } from './AgendaRow'
import { DAY_MS, addDays, isSameDay, startOfWeek } from './dates'
import { isAhead, itemsOn, type DayItem } from './day'
import type { Reminder, TimeBlock } from './types'

interface Props {
  /** The first day of the month to show. */
  month: Date
  reminders: Reminder[]
  blocks: TimeBlock[]
  onEditReminder: (r: Reminder) => void
  onEditBlock: (b: TimeBlock) => void
}

/** How many entries a day shows before "+2 more". */
const SHOWN = 3

/**
 * The month as a grid of weeks, Monday first, with each day's first few
 * entries. Picking a day lists everything on it under the grid. Give it a
 * `key` that changes with the month so the picked day starts fresh.
 */
export function MonthView({
  month,
  reminders,
  blocks,
  onEditReminder,
  onEditBlock,
}: Props) {
  const now = useNow()
  const [picked, setPicked] = useState(() =>
    now.getMonth() === month.getMonth() &&
    now.getFullYear() === month.getFullYear()
      ? now
      : month,
  )

  // Whole weeks from the Monday on or before the 1st to the end of the month.
  const first = startOfWeek(month)
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0)
  const span = Math.round((last.getTime() - first.getTime()) / DAY_MS)
  const weeks = Math.floor(span / 7) + 1
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i))
  const weekdays = days
    .slice(0, 7)
    .map((d) => d.toLocaleDateString(undefined, { weekday: 'short' }))

  const open = (item: DayItem) =>
    item.kind === 'block' ? onEditBlock(item.entry) : onEditReminder(item.entry)
  const pickedItems = itemsOn(picked, reminders, blocks)

  return (
    <div className="month-view">
      <div className="month">
        <div className="month-row month-weekdays" aria-hidden>
          {weekdays.map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        {Array.from({ length: weeks }, (_, w) => (
          <div className="month-row" key={w}>
            {days.slice(w * 7, w * 7 + 7).map((day) => {
              const items = itemsOn(day, reminders, blocks)
              const classes = ['month-day']
              if (day.getMonth() !== month.getMonth()) classes.push('outside')
              if (isSameDay(day, now)) classes.push('today')
              return (
                <button
                  key={day.getTime()}
                  className={classes.join(' ')}
                  aria-pressed={isSameDay(day, picked)}
                  aria-label={`${day.toLocaleDateString(undefined, {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  })}, ${items.length === 0 ? 'nothing on' : `${items.length} on`}`}
                  onClick={() => setPicked(day)}
                >
                  <span className="month-date">{day.getDate()}</span>
                  <span className="month-items" aria-hidden>
                    {items.slice(0, SHOWN).map((item) => (
                      <span
                        key={`${item.kind}-${item.entry.id}`}
                        className="month-item"
                        data-kind={item.kind}
                      >
                        {item.entry.title}
                      </span>
                    ))}
                    {items.length > SHOWN && (
                      <span className="month-more">
                        +{items.length - SHOWN} more
                      </span>
                    )}
                  </span>
                </button>
              )
            })}
          </div>
        ))}
      </div>

      <section>
        <h2 className="section-title">
          {picked.toLocaleDateString(undefined, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </h2>
        {pickedItems.length === 0 ? (
          <p className="list-empty">Nothing on this day.</p>
        ) : (
          <ul className="agenda">
            {pickedItems.map((item) => (
              <AgendaRow
                key={`${item.kind}-${item.entry.id}`}
                item={item}
                done={!isAhead(item, now)}
                onOpen={open}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
