import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { blockProgress } from '../checklists/checklist'
import { hueOf } from '../colours'
import { Icon } from '../Icon'
import { PHONE_QUERY, useMediaQuery } from '../useMediaQuery'
import { useNow } from '../useNow'
import { useSlideDirection, useSwipe } from '../useSwipe'
import { daysFrom, daysOfLabel } from './allDay'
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
  dayWithin,
  formatHour,
  formatTime,
  fromDayKey,
  isSameDay,
  minutesIntoDay,
  dayOfWeek,
  startOfDay,
} from './dates'

const HOUR_PX = 48
const HOURS = Array.from({ length: 24 }, (_, h) => h)

interface Props {
  weekStart: Date
  /**
   * The day gone to from the header, or none for today. `times` goes up with
   * each time, so the phone view goes there from a day picked since.
   */
  goneTo: { day?: string; times: number }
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
  /**
   * Moves a repeating entry on `day` only, and gives back the id of the one-off
   * that is there now.
   */
  onMoveDay: (item: Editing, day: Date, start: Date, end: Date) => string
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

/**
 * What is all day on the days shown, each as one bar over the columns `from` up
 * to `to`, in the first row that has room there.
 */
function placeAllDay(blocks: TimeBlock[], days: Date[]) {
  const first = startOfDay(days[0])
  const after = addDays(first, days.length)
  const items = blocksAround(blocks, first.getTime(), after.getTime())
    .flatMap((b) =>
      blockTimes(b, first, after).map(({ start, end }) => ({
        b,
        start,
        end,
        from: Math.max(0, daysFrom(first, start)),
        to: Math.min(days.length, daysFrom(first, end)),
        row: 0,
      })),
    )
    .sort((x, y) => x.from - y.from || y.to - x.to)
  /** Up to which column each row is taken. */
  const rows: number[] = []
  for (const item of items) {
    const free = rows.findIndex((to) => to <= item.from)
    item.row = free === -1 ? rows.length : free
    rows[item.row] = item.to
  }
  return items.map((x) => ({
    ...x,
    earlier: x.start < first,
    later: x.end > after,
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

/** A block's title, with its marks and how far its checklists have got. */
function BlockTitle({
  block,
  day,
  blocks,
  checklists,
  checks,
}: {
  block: TimeBlock
  day: string
  blocks: TimeBlock[]
  checklists: Checklist[]
  checks: DayChecks[]
}) {
  const alerts = block.allDay ? block.alertOn : block.alertMinutesBefore != null
  return (
    <span className="item-title">
      {block.title}
      {isRepeating(block) && <Icon name="repeat" />}
      {alerts && <Icon name="bell" />}
      {blockProgress(
        checklists,
        checks,
        block.standsFor ?? block.id,
        day,
        blocks,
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
  )
}

export function WeekView({
  weekStart,
  goneTo,
  reminders,
  blocks,
  onEditReminder,
  onEditBlock,
  onStep,
  onAddAt,
  onMoveBlock,
  onMoveReminder,
  onMoveDay,
  onDelete,
  checklists,
  checks,
}: Props) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const now = useNow()
  // Those for whole days are over the hours instead of in them.
  const [timed, allDay] = useMemo(
    () => [blocks.filter((b) => !b.allDay), blocks.filter((b) => b.allDay)],
    [blocks],
  )

  // On a phone only one day fits. The picked day belongs to the week it was
  // picked in and is forgotten when another is gone to from the header;
  // otherwise the view shows that one, today, or the first day in other weeks.
  const phone = useMediaQuery(PHONE_QUERY)
  const [picked, setPicked] = useState<{
    week: number
    day: number
    times: number
  } | null>(null)
  const pickedDay =
    picked?.week === weekStart.getTime() && picked.times === goneTo.times
      ? picked.day
      : dayOfWeek(
          fromDayKey(
            dayWithin(
              dayKey(days[0]),
              dayKey(days[6]),
              goneTo.day,
              dayKey(now),
            ),
          ),
        )
  const shownDays = phone ? [days[pickedDay]] : days
  const body = useRef<HTMLDivElement>(null)

  // Blocks and reminders can be moved, by dragging or with keys. Of a repeating
  // one only the time picked up moves, which leaves a one-off with another id.
  const moveEntry = (item: Movable, start: Date, end: Date): string => {
    const r = reminders.find((x) => x.id === item.id)
    const b = blocks.find((x) => x.id === item.id)
    const entry = r ?? b
    if (entry && isRepeating(entry)) {
      return onMoveDay(
        r ? { kind: 'reminder', entry: r } : { kind: 'block', entry: b! },
        new Date(item.start),
        start,
        end,
      )
    }
    if (r) onMoveReminder(r, start)
    else if (b) onMoveBlock(b, start, end)
    return item.id
  }
  const movableAt = (id: string, start: Date, end = start): Movable => ({
    id,
    start: start.toISOString(),
    end: end.toISOString(),
    day: dayKey(start),
  })

  // Something being dragged is drawn where it would land.
  const drag = useBlockDrag(body, HOUR_PX, moveEntry)
  const draw = useDrawBlock(HOUR_PX, onAddAt)
  const pressedEmpty = useRef(false)

  // With a block or reminder focused, Alt and the arrows move it by a
  // quarter hour or a day, and Alt+Shift with up and down moves a block's
  // end. Focus stays on it, following it into another day or week.
  const focusEntry = useRef<string | null>(null)
  useEffect(() => {
    const id = focusEntry.current
    const moved =
      id &&
      body.current?.parentElement?.querySelector<HTMLElement>(
        `[data-entry="${id}"]`,
      )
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
    focusEntry.current = moveEntry(b, to[0], to[1])
  }
  // Delete or Backspace removes the focused entry, which can be undone, and
  // Alt and the arrows move it from where it is on that day.
  const onEntryKey = (e: KeyboardEvent, item: Editing, at: Movable) => {
    const plain = !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey
    if (plain && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault()
      onDelete(item)
    } else onMoveKey(e, at)
  }
  // What is all day only moves by days.
  const onAllDayKey = (e: KeyboardEvent, entry: TimeBlock, at: Movable) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') return
    onEntryKey(e, { kind: 'block', entry }, at)
  }
  const allDayPlaced = placeAllDay(allDay, shownDays)

  // What is held is shown where it would land. A repeating one is left out on
  // the day it was picked up on, and stays as it is on its other days.
  const held = drag.preview
  const once = { days: undefined, every: undefined }
  const without = <T extends Reminder | TimeBlock>(entry: T, day: string) =>
    isRepeating(entry)
      ? [{ ...entry, skipped: [...(entry.skipped ?? []), day] }]
      : []
  const heldReminder = reminders
    .filter((r) => r.id === held?.id)
    .map((r) => ({ ...r, ...once, at: held!.start }))
    .at(0)
  const shownReminders =
    held && heldReminder
      ? [
          ...reminders.flatMap((r) =>
            r.id === held.id ? without(r, held.day) : r,
          ),
          heldReminder,
        ]
      : reminders
  const heldBlock = timed
    .filter((b) => b.id === held?.id)
    .map((b) => ({ ...b, ...once, start: held!.start, end: held!.end }))
    .at(0)
  const shownBlocks =
    held && heldBlock
      ? [
          ...timed.flatMap((b) =>
            b.id === held.id ? without(b, held.day) : b,
          ),
          heldBlock,
        ]
      : timed
  // The day it was picked up on is part of the key: what is held stays the same
  // element there, which a finger holding it needs, and isn't taken for the
  // one of another day it is moved over.
  const keyOf = (entry: Reminder | TimeBlock, at: Date) =>
    `${entry.id}@${entry === heldBlock || entry === heldReminder ? held!.day : dayKey(at)}`

  // Picks the day `by` days away on a phone, crossing into the next or last
  // week past either end.
  const moveDay = (by: number) => {
    const day = pickedDay + by
    if (day >= 0 && day < 7) {
      setPicked({ week: weekStart.getTime(), day, times: goneTo.times })
      return
    }
    const step = day < 0 ? -1 : 1
    const week = addDays(weekStart, 7 * step).getTime()
    setPicked({ week, day: day - 7 * step, times: goneTo.times })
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
                setPicked({
                  week: weekStart.getTime(),
                  day: i,
                  times: goneTo.times,
                })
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

      {allDayPlaced.length > 0 && (
        <div className="week-all-day" role="group" aria-label="All day">
          <span className="all-day-label" aria-hidden>
            All day
          </span>
          {allDayPlaced.map(({ b, start, end, from, to, row, ...goes }) => {
            const open = clickable(() => onEditBlock(b, start))
            return (
              <div
                key={`${b.id}@${dayKey(start)}`}
                className="block"
                {...open}
                onKeyDown={(e) => {
                  onAllDayKey(e, b, movableAt(b.id, start, end))
                  if (!e.defaultPrevented) open.onKeyDown(e)
                }}
                data-entry={b.id}
                data-hue={hueOf(b)}
                data-earlier={goes.earlier || undefined}
                data-later={goes.later || undefined}
                title={b.description}
                style={{
                  gridColumn: `${from + 2} / ${to + 2}`,
                  gridRow: row + 1,
                }}
              >
                <BlockTitle
                  block={b}
                  day={dayKey(start)}
                  blocks={blocks}
                  checklists={checklists}
                  checks={checks}
                />
                <span className="visually-hidden">
                  , {daysOfLabel(start, end)}
                </span>
              </div>
            )
          })}
        </div>
      )}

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
                const movable = movableAt(b.id, from, to)
                return (
                  <div
                    key={keyOf(b, from)}
                    className={b === heldBlock ? 'block dragging' : 'block'}
                    {...open}
                    onKeyDown={(e) => {
                      onEntryKey(e, { kind: 'block', entry: b }, movable)
                      if (!e.defaultPrevented) open.onKeyDown(e)
                    }}
                    data-entry={b.id}
                    data-hue={hueOf(b)}
                    title={b.description}
                    onPointerDown={(e) => drag.startDrag(e, movable)}
                    style={{
                      top,
                      height,
                      left: `calc(${(column / columns) * 100}% + 2px)`,
                      width: `calc(${100 / columns}% - 4px)`,
                    }}
                  >
                    <BlockTitle
                      block={b}
                      day={dayKey(from)}
                      blocks={blocks}
                      checklists={checklists}
                      checks={checks}
                    />
                    {/* Too short to show the times, they are still read out. */}
                    <span
                      className={height >= 40 ? 'item-time' : 'visually-hidden'}
                    >
                      {times}
                    </span>
                    {/* Dragging the bottom edge changes when it ends, on the
                        day it ends. */}
                    {end === to.getTime() && (
                      <span
                        className="block-resize"
                        aria-hidden
                        onPointerDown={(e) => drag.startDrag(e, movable, 'end')}
                      />
                    )}
                  </div>
                )
              },
            )}

            {placeReminders(shownReminders, day).map(({ r, at, top }) => {
              const open = clickable(() => onEditReminder(r, at))
              const movable = movableAt(r.id, at)
              return (
                <div
                  key={keyOf(r, at)}
                  className={
                    r === heldReminder ? 'reminder dragging' : 'reminder'
                  }
                  {...open}
                  onKeyDown={(e) => {
                    onEntryKey(e, { kind: 'reminder', entry: r }, movable)
                    if (!e.defaultPrevented) open.onKeyDown(e)
                  }}
                  data-entry={r.id}
                  data-hue={hueOf(r)}
                  style={{ top, height: REMINDER_PX }}
                  title={r.description}
                  onPointerDown={(e) => drag.startDrag(e, movable)}
                >
                  <Icon name={isRepeating(r) ? 'repeat' : 'bell'} />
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
