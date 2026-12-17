import { useEffect, useRef, useState } from 'react'
import { Icon } from '../Icon'
import { PHONE_QUERY, useMediaQuery } from '../useMediaQuery'
import { useNow } from '../useNow'
import { useSlideDirection, useSwipe } from '../useSwipe'
import { isRepeating, occurrenceOn } from './recurrence'
import type { Reminder, TimeBlock } from './types'
import {
  DAY_MS,
  addDays,
  formatHour,
  formatTime,
  isSameDay,
  minutesIntoDay,
  weekdayOf,
} from './dates'

const HOUR_PX = 48
const HOURS = Array.from({ length: 24 }, (_, h) => h)

interface Props {
  weekStart: Date
  /** Goes up each time Today is pressed, so the phone view jumps back to today. */
  todayPresses?: number
  reminders: Reminder[]
  blocks: TimeBlock[]
  onEditReminder: (r: Reminder) => void
  onEditBlock: (b: TimeBlock) => void
  /** Moves to the next week (1) or the one before (-1). */
  onStep: (by: 1 | -1) => void
}

const toPx = (minutes: number) => (minutes / 60) * HOUR_PX

const REMINDER_PX = 20

/**
 * Time blocks on the day starting at `dayStart`, clipped to that day. Blocks
 * that overlap are split into columns so they sit side by side.
 */
function placeBlocks(blocks: TimeBlock[], dayStart: number) {
  const dayEnd = dayStart + DAY_MS
  const items = blocks
    .map((b) => ({
      b,
      start: Math.max(new Date(b.start).getTime(), dayStart),
      end: Math.min(new Date(b.end).getTime(), dayEnd),
      column: 0,
      columns: 1,
    }))
    .filter((x) => x.start < x.end)
    .sort((x, y) => x.start - y.start || y.end - x.end)

  // Walk through groups of blocks that overlap each other, one group at a time.
  let group: typeof items = []
  let groupEnd = -Infinity
  const finishGroup = () => {
    const columns = Math.max(1, ...group.map((x) => x.column + 1))
    for (const x of group) x.columns = columns
  }
  for (const item of items) {
    if (item.start >= groupEnd) {
      finishGroup()
      group = []
      groupEnd = -Infinity
    }
    const columnEnds: number[] = []
    for (const x of group) {
      columnEnds[x.column] = Math.max(columnEnds[x.column] ?? -Infinity, x.end)
    }
    let column = columnEnds.findIndex((end) => end <= item.start)
    if (column === -1) column = columnEnds.length
    item.column = column
    group.push(item)
    groupEnd = Math.max(groupEnd, item.end)
  }
  finishGroup()

  return items.map((x) => ({
    ...x,
    top: toPx((x.start - dayStart) / 60000),
    height: Math.max(toPx((x.end - x.start) / 60000), 18),
  }))
}

/** Reminders on `day`, sorted by time, pushed down so none overlap. */
function placeReminders(reminders: Reminder[], day: Date) {
  let nextFree = 0
  return reminders
    .map((r) => ({ r, at: occurrenceOn(r, day) }))
    .filter((x): x is { r: Reminder; at: Date } => x.at !== null)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map(({ r, at }) => {
      const top = Math.max(toPx(minutesIntoDay(at)), nextFree)
      nextFree = top + REMINDER_PX + 1
      return { r, at, top }
    })
}

/** Props that make an element open something on click, Enter or Space. */
function clickable(onOpen: () => void) {
  return {
    role: 'button',
    tabIndex: 0,
    onClick: onOpen,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.target !== e.currentTarget) return
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        onOpen()
      }
    },
  }
}

export function WeekView({
  weekStart,
  todayPresses = 0,
  reminders,
  blocks,
  onEditReminder,
  onEditBlock,
  onStep,
}: Props) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const now = useNow()

  // On a phone only one day fits. The picked day belongs to the week it was
  // picked in and is forgotten when Today is pressed; otherwise the view shows
  // today, or Monday in other weeks.
  const phone = useMediaQuery(PHONE_QUERY)
  const [picked, setPicked] = useState<{
    week: number
    day: number
    todayPresses: number
  } | null>(null)
  const thisWeek = days.some((d) => isSameDay(d, now))
  const pickedDay =
    picked?.week === weekStart.getTime() && picked.todayPresses === todayPresses
      ? picked.day
      : thisWeek
        ? weekdayOf(now)
        : 0
  const shownDays = phone ? [days[pickedDay]] : days
  const body = useRef<HTMLDivElement>(null)

  // A swipe moves by a day on a phone, crossing into the next or last week
  // at the ends, and by a week on larger screens. The days slide in from the
  // side they came from, however the view moved.
  const swipe = useSwipe((by) => {
    if (!phone) return onStep(by)
    const day = pickedDay + by
    if (day >= 0 && day < 7) {
      setPicked({ week: weekStart.getTime(), day, todayPresses })
      return
    }
    const week = addDays(weekStart, 7 * by).getTime()
    setPicked({ week, day: by > 0 ? 0 : 6, todayPresses })
    onStep(by)
  })
  const slide = useSlideDirection(shownDays[0].getTime())

  // Open scrolled to an hour before now, so the rest of the day is in view.
  useEffect(() => {
    const minutes = minutesIntoDay(new Date()) - 60
    body.current?.scrollTo({ top: Math.max(0, toPx(minutes)) })
  }, [])

  return (
    <div
      className={phone ? 'week single-day' : 'week'}
      data-slide={slide}
      {...swipe}
    >
      {phone && (
        <div className="day-picker" role="group" aria-label="Day">
          {days.map((day, i) => (
            <button
              key={day.toISOString()}
              aria-pressed={i === pickedDay}
              className={isSameDay(day, now) ? 'today' : undefined}
              onClick={() =>
                setPicked({ week: weekStart.getTime(), day: i, todayPresses })
              }
            >
              <span>
                {day.toLocaleDateString(undefined, { weekday: 'narrow' })}
              </span>
              {day.getDate()}
            </button>
          ))}
        </div>
      )}

      <div className="week-header">
        <div />
        {shownDays.map((day) => (
          <div
            key={day.toISOString()}
            className={isSameDay(day, now) ? 'day-name today' : 'day-name'}
          >
            {phone ? (
              day.toLocaleDateString(undefined, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })
            ) : (
              <>
                <span className="day-weekday">
                  {day.toLocaleDateString(undefined, { weekday: 'short' })}
                </span>
                <span className="day-number">{day.getDate()}</span>
              </>
            )}
          </div>
        ))}
      </div>

      <div className="week-body" ref={body}>
        <div className="hours" style={{ height: 24 * HOUR_PX }} aria-hidden>
          {HOURS.slice(1).map((h) => (
            <div key={h} className="hour-label" style={{ top: h * HOUR_PX }}>
              {formatHour(h)}
            </div>
          ))}
        </div>

        {shownDays.map((day) => (
          <div
            key={day.toISOString()}
            className="day-column"
            style={{ height: 24 * HOUR_PX }}
          >
            {isSameDay(day, now) && (
              <div
                className="now-line"
                style={{ top: toPx(minutesIntoDay(now)) }}
                aria-hidden
              />
            )}

            {placeBlocks(blocks, day.getTime()).map(
              ({ b, top, height, column, columns }) => {
                const times = `${formatTime(new Date(b.start))} – ${formatTime(new Date(b.end))}`
                return (
                  <div
                    key={b.id}
                    className="block"
                    {...clickable(() => onEditBlock(b))}
                    style={{
                      top,
                      height,
                      left: `calc(${(column / columns) * 100}% + 2px)`,
                      width: `calc(${100 / columns}% - 4px)`,
                    }}
                  >
                    <span className="item-title">
                      {b.title}
                      {b.alertMinutesBefore != null && <Icon name="bell" />}
                    </span>
                    {/* Too short to show the times, they are still read out. */}
                    <span
                      className={height >= 40 ? 'item-time' : 'visually-hidden'}
                    >
                      {times}
                    </span>
                  </div>
                )
              },
            )}

            {placeReminders(reminders, day).map(({ r, at, top }) => (
              <div
                key={r.id}
                className="reminder"
                {...clickable(() => onEditReminder(r))}
                style={{ top, height: REMINDER_PX }}
                title={r.description}
              >
                <Icon name={isRepeating(r) ? 'repeat' : 'bell'} />
                <span className="item-title">{r.title}</span>
                <span className="item-time">{formatTime(at)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
