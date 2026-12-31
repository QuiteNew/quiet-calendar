import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { blockProgress } from '../checklists/checklist'
import { Icon } from '../Icon'
import { PHONE_QUERY, useMediaQuery } from '../useMediaQuery'
import { useNow } from '../useNow'
import { useSlideDirection, useSwipe } from '../useSwipe'
import {
  blockTimes,
  blocksAround,
  isRepeating,
  occurrenceOn,
  remindersAround,
} from './recurrence'
import { useBlockDrag, type Movable } from './useBlockDrag'
import { useDrawBlock } from './useDrawBlock'
import type { Editing } from './EntryForm'
import type { Checklist, DayChecks, Reminder, TimeBlock } from './types'
import {
  addDays,
  dayKey,
  formatHour,
  formatTime,
  isSameDay,
  minutesIntoDay,
  dayOfWeek,
  startOfDay,
} from './dates'

const HOUR_PX = 48
const HOURS = Array.from({ length: 24 }, (_, h) => h)

interface Props {
  weekStart: Date
  /** Goes up each time Today is pressed, so the phone view jumps back to today. */
  todayPresses?: number
  reminders: Reminder[]
  blocks: TimeBlock[]
  /** Opens a reminder, with the day it goes off on that was picked. */
  onEditReminder: (r: Reminder, on: Date) => void
  /** Opens a block, with the day of the time that was picked. */
  onEditBlock: (b: TimeBlock, on: Date) => void
  /** Moves to the next week (1) or the one before (-1). */
  onStep: (by: 1 | -1) => void
  /**
   * Starts a new entry at the time clicked in an empty part of a day, or for
   * the range drawn there.
   */
  onAddAt: (at: Date, until?: Date) => void
  /** Saves a block dragged to a new time or to a new length. */
  onMoveBlock: (block: TimeBlock, start: Date, end: Date) => void
  /** Deletes an entry, from the Delete key while it has focus. */
  onDelete: (gone: Editing) => void
  /** Saves a one-off reminder dragged to a new time. */
  onMoveReminder: (reminder: Reminder, at: Date) => void
  /** Checklists and their ticks, for the lists that go with a block. */
  checklists: Checklist[]
  checks: DayChecks[]
}

const toPx = (minutes: number) => (minutes / 60) * HOUR_PX

/** The time `minutes` of clock time after midnight on `day`. */
function clockTime(day: Date, minutes: number): Date {
  const at = new Date(day)
  at.setMinutes(minutes)
  return at
}

const REMINDER_PX = 20

/**
 * Time blocks on the day starting at `dayStart`, clipped to that day, with
 * `from` and `to` saying when each really runs. Blocks that overlap are split
 * into columns so they sit side by side.
 */
function placeBlocks(blocks: TimeBlock[], dayStart: number) {
  // The next midnight, as a day is 23 or 25 hours when the clocks change.
  const dayEnd = addDays(new Date(dayStart), 1).getTime()
  // Where a time is on the grid, which always shows 24 hours of clock time.
  const minutesAt = (t: number) =>
    t >= dayEnd ? 24 * 60 : minutesIntoDay(new Date(t))
  const items = blocksAround(blocks, dayStart, dayEnd)
    .flatMap((b) =>
      blockTimes(b, new Date(dayStart), new Date(dayEnd)).map((t) => ({
        b,
        from: t.start,
        to: t.end,
        start: Math.max(t.start.getTime(), dayStart),
        end: Math.min(t.end.getTime(), dayEnd),
        column: 0,
        columns: 1,
      })),
    )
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
    top: toPx(minutesAt(x.start)),
    height: Math.max(toPx(minutesAt(x.end) - minutesAt(x.start)), 18),
  }))
}

/** Reminders on `day`, sorted by time, pushed down so none overlap. */
function placeReminders(reminders: Reminder[], day: Date) {
  const from = startOfDay(day)
  let nextFree = 0
  return remindersAround(reminders, from.getTime(), addDays(from, 1).getTime())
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
  onAddAt,
  onMoveBlock,
  onMoveReminder,
  onDelete,
  checklists,
  checks,
}: Props) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const now = useNow()

  // On a phone only one day fits. The picked day belongs to the week it was
  // picked in and is forgotten when Today is pressed; otherwise the view shows
  // today, or the first day in other weeks.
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
        ? dayOfWeek(now)
        : 0
  const shownDays = phone ? [days[pickedDay]] : days
  const body = useRef<HTMLDivElement>(null)

  // One-off blocks and reminders can be moved, by dragging or with keys.
  // Repeating ones can't, since a move would shift every time.
  const moveEntry = (item: Movable, start: Date, end: Date) => {
    const r = reminders.find((x) => x.id === item.id)
    const b = blocks.find((x) => x.id === item.id)
    if (r) onMoveReminder(r, start)
    else if (b) onMoveBlock(b, start, end)
  }
  const asMovable = (r: Reminder): Movable => ({
    id: r.id,
    start: r.at,
    end: r.at,
  })

  // Something being dragged is drawn where it would land.
  const drag = useBlockDrag(body, HOUR_PX, moveEntry)
  const draw = useDrawBlock(HOUR_PX, onAddAt)
  const pressedEmpty = useRef(false)

  // With a block or one-off reminder focused, Alt and the arrows move it by a
  // quarter hour or a day, and Alt+Shift with up and down moves a block's
  // end. Focus stays on it, following it into another day or week.
  const focusEntry = useRef<string | null>(null)
  useEffect(() => {
    const id = focusEntry.current
    const moved =
      id && body.current?.querySelector<HTMLElement>(`[data-entry="${id}"]`)
    if (!moved) return
    focusEntry.current = null
    moved.focus()
  })
  const onMoveKey = (e: KeyboardEvent, b: Movable) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return
    if (e.shiftKey && b.start === b.end) return
    const quarter = 15 * 60_000
    const start = new Date(b.start)
    const end = new Date(b.end)
    const day = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    const minutes = { ArrowUp: -quarter, ArrowDown: quarter }[e.key]
    let to: [Date, Date]
    if (day !== undefined && !e.shiftKey) {
      to = [addDays(start, day), addDays(end, day)]
      const into = dayOfWeek(start) + day
      if (phone) moveDay(day)
      else if (into < 0 || into > 6) onStep(day < 0 ? -1 : 1)
    } else if (minutes !== undefined && e.shiftKey) {
      const later = new Date(end.getTime() + minutes)
      to = [start, later.getTime() - start.getTime() < quarter ? end : later]
    } else if (minutes !== undefined) {
      to = [
        new Date(start.getTime() + minutes),
        new Date(end.getTime() + minutes),
      ]
    } else return
    e.preventDefault()
    e.stopPropagation()
    if (to[1].getTime() === end.getTime() && to[0] === start) return
    focusEntry.current = b.id
    moveEntry(b, to[0], to[1])
  }
  // Delete or Backspace removes the focused entry, which can be undone, and
  // Alt and the arrows move it when it can be moved.
  const onEntryKey = (e: KeyboardEvent, item: Editing) => {
    const plain = !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey
    if (plain && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault()
      onDelete(item)
    } else if (isRepeating(item.entry)) return
    else if (item.kind === 'block') onMoveKey(e, item.entry)
    else onMoveKey(e, asMovable(item.entry))
  }

  const shownReminders = drag.preview
    ? reminders.map((r) =>
        r.id === drag.preview?.id ? { ...r, at: drag.preview.start } : r,
      )
    : reminders
  const shownBlocks = drag.preview
    ? blocks.map((b) =>
        b.id === drag.preview?.id ? { ...b, ...drag.preview } : b,
      )
    : blocks

  // Picks the day `by` days away on a phone, crossing into the next or last
  // week past either end.
  const moveDay = (by: number) => {
    const day = pickedDay + by
    if (day >= 0 && day < 7) {
      setPicked({ week: weekStart.getTime(), day, todayPresses })
      return
    }
    const step = day < 0 ? -1 : 1
    const week = addDays(weekStart, 7 * step).getTime()
    setPicked({ week, day: day - 7 * step, todayPresses })
    onStep(step)
  }

  // A swipe moves by a day on a phone and by a week on larger screens. The
  // days slide in from the side they came from, however the view moved.
  const swipe = useSwipe((by) => (phone ? moveDay(by) : onStep(by)))

  // With a keyboard the day picker is a single stop on the picked day. The
  // arrows move it, into the next or last week too, and Home and End go to
  // the first and last day. Focus follows the picked day once it is drawn.
  const picker = useRef<HTMLDivElement>(null)
  const focusPicked = useRef(false)
  useEffect(() => {
    if (!focusPicked.current) return
    focusPicked.current = false
    picker.current
      ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?.focus()
  })
  const onPickerKey = (e: KeyboardEvent) => {
    const by = {
      ArrowLeft: -1,
      ArrowRight: 1,
      Home: -pickedDay,
      End: 6 - pickedDay,
    }[e.key]
    if (by === undefined) return
    e.preventDefault()
    focusPicked.current = true
    moveDay(by)
  }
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
        <div
          className="day-picker"
          role="group"
          aria-label="Day"
          ref={picker}
          onKeyDown={onPickerKey}
        >
          {days.map((day, i) => (
            <button
              key={day.toISOString()}
              aria-pressed={i === pickedDay}
              tabIndex={i === pickedDay ? 0 : -1}
              className={isSameDay(day, now) ? 'today' : undefined}
              onClick={() =>
                setPicked({ week: weekStart.getTime(), day: i, todayPresses })
              }
            >
              <span aria-hidden>
                {day.toLocaleDateString(undefined, { weekday: 'narrow' })}
              </span>
              <span aria-hidden>{day.getDate()}</span>
              <span className="visually-hidden">
                {day.toLocaleDateString(undefined, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}
              </span>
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
            onPointerDown={(e) => {
              pressedEmpty.current = e.target === e.currentTarget
              draw.startDraw(e, day)
            }}
            onClick={(e) => {
              // Only clicks on the empty grid, not on an entry, rounded down
              // to the half hour. A press on an entry that is let go over
              // the grid clicks the grid too, and doesn't count.
              if (e.target !== e.currentTarget || !pressedEmpty.current) return
              const y = e.clientY - e.currentTarget.getBoundingClientRect().top
              const minutes = Math.floor((y / HOUR_PX) * 2) * 30
              onAddAt(clockTime(day, minutes))
            }}
          >
            {isSameDay(day, now) && (
              <div
                className="now-line"
                style={{ top: toPx(minutesIntoDay(now)) }}
                aria-hidden
              />
            )}

            {draw.draft?.day === day.getTime() && (
              <div
                className="block draft"
                aria-hidden
                style={{
                  top: toPx(draw.draft.from),
                  height: toPx(draw.draft.to - draw.draft.from),
                }}
              >
                <span className="item-time">
                  {formatTime(clockTime(day, draw.draft.from))} –{' '}
                  {formatTime(clockTime(day, draw.draft.to))}
                </span>
              </div>
            )}

            {placeBlocks(shownBlocks, day.getTime()).map(
              ({ b, from, to, end, top, height, column, columns }) => {
                const times = `${formatTime(from)} – ${formatTime(to)}`
                const open = clickable(() => onEditBlock(b, from))
                const movable = !isRepeating(b)
                return (
                  <div
                    key={b.id}
                    className={
                      b.id === drag.preview?.id ? 'block dragging' : 'block'
                    }
                    {...open}
                    onKeyDown={(e) => {
                      onEntryKey(e, { kind: 'block', entry: b })
                      if (!e.defaultPrevented) open.onKeyDown(e)
                    }}
                    data-entry={b.id}
                    title={b.description}
                    {...(movable && {
                      onPointerDown: (e: React.PointerEvent) =>
                        drag.startDrag(e, b),
                    })}
                    style={{
                      top,
                      height,
                      left: `calc(${(column / columns) * 100}% + 2px)`,
                      width: `calc(${100 / columns}% - 4px)`,
                    }}
                  >
                    <span className="item-title">
                      {b.title}
                      {!movable && <Icon name="repeat" />}
                      {b.alertMinutesBefore != null && <Icon name="bell" />}
                      {/* How far its checklists have got that day. */}
                      {blockProgress(
                        checklists,
                        checks,
                        b.standsFor ?? b.id,
                        dayKey(from),
                      ).map(({ list, done, total }) => (
                        <span key={list.id} className="block-checks">
                          <span aria-hidden>
                            {done}/{total}
                          </span>
                          <span className="visually-hidden">
                            , {list.title}: {done} of {total} done
                          </span>
                        </span>
                      ))}
                    </span>
                    {/* Too short to show the times, they are still read out. */}
                    <span
                      className={height >= 40 ? 'item-time' : 'visually-hidden'}
                    >
                      {times}
                    </span>
                    {/* Dragging the bottom edge changes when it ends, on the
                        day it ends. */}
                    {movable && end === to.getTime() && (
                      <span
                        className="block-resize"
                        aria-hidden
                        onPointerDown={(e) => drag.startDrag(e, b, 'end')}
                      />
                    )}
                  </div>
                )
              },
            )}

            {placeReminders(shownReminders, day).map(({ r, at, top }) => {
              const open = clickable(() => onEditReminder(r, at))
              const movable = !isRepeating(r)
              return (
                <div
                  key={r.id}
                  className={
                    r.id === drag.preview?.id ? 'reminder dragging' : 'reminder'
                  }
                  {...open}
                  onKeyDown={(e) => {
                    onEntryKey(e, { kind: 'reminder', entry: r })
                    if (!e.defaultPrevented) open.onKeyDown(e)
                  }}
                  data-entry={r.id}
                  style={{ top, height: REMINDER_PX }}
                  title={r.description}
                  {...(movable && {
                    onPointerDown: (e: React.PointerEvent) =>
                      drag.startDrag(e, asMovable(r)),
                  })}
                >
                  <Icon name={movable ? 'bell' : 'repeat'} />
                  <span className="item-title">{r.title}</span>
                  <span className="item-time">{formatTime(at)}</span>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
