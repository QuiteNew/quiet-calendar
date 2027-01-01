import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { hueOf } from '../colours'
import { useNow } from '../useNow'
import { useSlideDirection, useSwipe } from '../useSwipe'
import { AgendaRow } from './AgendaRow'
import {
  DAY_MS,
  addDays,
  dayForKey,
  dayKey,
  dayWithin,
  fromDayKey,
  isSameDay,
  startOfWeek,
  weekNumber,
} from './dates'
import { isAhead, itemsOn, type DayItem } from './day'
import type { Reminder, TimeBlock } from './types'

interface Props {
  /** The first day of the month to show. */
  month: Date
  /** The day gone to from the header, as 2026-12-24, picked to start with. */
  goneTo?: string
  /** Whether each week has its number in front. */
  weekNumbers: boolean
  reminders: Reminder[]
  blocks: TimeBlock[]
  /** Opens a reminder, with the day it goes off on that was picked. */
  onEditReminder: (r: Reminder, on: Date) => void
  /** Opens a block, with the day of the time that was picked. */
  onEditBlock: (b: TimeBlock, on: Date) => void
  /** Moves to the next month (1) or the one before (-1). */
  onStep: (by: 1 | -1) => void
}

/** How many entries a day shows before "+2 more". */
const SHOWN = 3

/**
 * The month as a grid of weeks, from the day weeks start on, with each day's
 * first few entries. Picking a day lists everything on it under the grid. A day
 * picked stays picked while its month is shown; give the view a new `key` to
 * forget it in the same month too, as Today and going to a date do.
 */
export function MonthView({
  month,
  goneTo,
  weekNumbers,
  reminders,
  blocks,
  onEditReminder,
  onEditBlock,
  onStep,
}: Props) {
  const now = useNow()
  const [chosen, setChosen] = useState<{ month: number; day: Date } | null>(
    null,
  )
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0)
  const picked =
    chosen?.month === month.getTime()
      ? chosen.day
      : fromDayKey(dayWithin(dayKey(month), dayKey(last), goneTo, dayKey(now)))
  const setPicked = (day: Date) => setChosen({ month: month.getTime(), day })

  // Only the picked day is in the tab order, and the keys above move it,
  // into the next or last month when they go past either end. Focus follows
  // the picked day once it has been drawn.
  const grid = useRef<HTMLDivElement>(null)
  const focusPicked = useRef(false)
  useEffect(() => {
    if (!focusPicked.current) return
    focusPicked.current = false
    grid.current
      ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?.focus()
  })
  const onKeyDown = (e: KeyboardEvent) => {
    const target = dayForKey(e.key, picked)
    if (!target || !(e.target as Element).matches('.month-day')) return
    e.preventDefault()
    focusPicked.current = true
    const targetMonth = new Date(target.getFullYear(), target.getMonth(), 1)
    setChosen({ month: targetMonth.getTime(), day: target })
    if (targetMonth.getTime() !== month.getTime()) {
      onStep(targetMonth > month ? 1 : -1)
    }
  }

  // A swipe moves by a month, and the weeks slide in from that side.
  const swipe = useSwipe(onStep)
  const slide = useSlideDirection(month.getTime())

  // Whole weeks from the first day of the week on or before the 1st to the
  // end of the month.
  const first = startOfWeek(month)
  const span = Math.round((last.getTime() - first.getTime()) / DAY_MS)
  const weeks = Math.floor(span / 7) + 1
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i))
  const weekdays = days
    .slice(0, 7)
    .map((d) => d.toLocaleDateString(undefined, { weekday: 'short' }))

  const open = (item: DayItem) =>
    item.kind === 'block'
      ? onEditBlock(item.entry, item.at)
      : onEditReminder(item.entry, item.at)
  const pickedItems = itemsOn(picked, reminders, blocks)

  return (
    <div className="month-view">
      <div
        className={weekNumbers ? 'month numbered' : 'month'}
        ref={grid}
        data-slide={slide}
        onKeyDown={onKeyDown}
        {...swipe}
      >
        <div className="month-row month-weekdays" aria-hidden>
          {weekNumbers && <span className="month-week" />}
          {weekdays.map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        {Array.from({ length: weeks }, (_, w) => (
          <div className="month-row" key={`${month.getTime()}-${w}`}>
            {weekNumbers && (
              <span className="month-week">
                <span className="visually-hidden">Week </span>
                {weekNumber(days[w * 7])}
              </span>
            )}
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
                  tabIndex={isSameDay(day, picked) ? 0 : -1}
                  onClick={() => setPicked(day)}
                >
                  {/* Read out as the full date and the titles shown. */}
                  <span className="month-date" aria-hidden>
                    {day.getDate()}
                  </span>
                  <span className="visually-hidden">
                    {day.toLocaleDateString(undefined, {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                    })}
                    {items.length === 0 && ', nothing on'}
                  </span>
                  <span className="month-items">
                    {items.slice(0, SHOWN).map((item) => (
                      <span
                        key={`${item.entry.id}-${item.at.getTime()}`}
                        className="month-item"
                        data-hue={hueOf(item.entry)}
                        data-kind={item.kind}
                      >
                        <span className="visually-hidden">, </span>
                        {item.entry.title}
                      </span>
                    ))}
                    {items.length > SHOWN && (
                      <span className="month-more">
                        <span className="visually-hidden">, </span>+
                        {items.length - SHOWN} more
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
                key={`${item.entry.id}-${item.at.getTime()}`}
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
