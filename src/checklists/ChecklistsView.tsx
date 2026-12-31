import { useMemo, useState, type FormEvent } from 'react'
import { Icon } from '../Icon'
import { dayKey, formatTime, fromDayKey } from '../calendar/dates'
import { isRepeating } from '../calendar/recurrence'
import { everyLabel, untilLabel } from '../calendar/repeatLabel'
import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  TimeBlock,
} from '../calendar/types'
import { saveFile, wasCancelled } from '../saveFile'
import { useSlideDirection, useSwipe } from '../useSwipe'
import {
  AVOID,
  HABITS,
  blockOn,
  canTickAhead,
  isDone,
  isRestDay,
  itemsOn,
  listsOn,
  listsToTick,
  spanOn,
} from './checklist'
import { AvoidCard } from './AvoidCard'
import { ChecklistMissed } from './ChecklistMissed'
import { ChecklistMonth } from './ChecklistMonth'
import { ChecklistStats } from './ChecklistStats'
import { Habits } from './Habits'
import { lineOn, linesBefore } from '../daily/dayLine'
import { firstEnergyDay } from '../energy/energy'
import { firstFocusDay } from '../focus/log'
import { freeMissOf, type FreeMiss } from '../streaks/freeMiss'
import { RewardLine } from '../streaks/RewardLine'
import { rewardsNow, type Earned } from '../streaks/rewards'
import { RewardsEarned } from '../streaks/RewardsEarned'
import { keptLists, runOn } from '../streaks/streaks'
import { WeekReview } from '../review/WeekReview'
import { checklistFileName, checklistSheets } from './export'
import { missedCount } from './stats'
import { makeXlsx } from './xlsx'

interface Props {
  /** The day shown, as a local date (2026-12-18). */
  day: string
  /** Today, so days to come can be looked at but not ticked yet. */
  today: string
  checklists: Checklist[]
  checks: DayChecks[]
  /** Time blocks, for the lists that go with one. */
  blocks: TimeBlock[]
  onAdd: (list: string, title: string) => void
  onRemove: (list: string, item: string) => void
  onToggle: (list: string, item: string) => void
  /** Ticks every item on a list that is not a goal, on the day shown. */
  onTickAll: (list: Checklist) => void
  /** Makes the day shown a day off for a list, or counts it again. */
  onRestDay: (list: string, rest: boolean) => void
  /** Opens the checklist's sheet, to rename, change or delete it. */
  onEdit: (list: Checklist) => void
  /** Moves to the next day or week (1) or the one before (-1), from a swipe. */
  onStep: (by: 1 | -1) => void
  /** Opens a day in Day, from the Month view. */
  onPickDay: (day: string) => void
  /** Ticks an item on a given day, from the Missed view. */
  onTick: (list: string, day: string, item: string) => void
  /** Opens the sheet for a habit, or for a new one. */
  onHabit: (habit?: ChecklistItem) => void
  /** Opens the sheet for something to avoid, or for a new one. */
  onAvoid: (item?: ChecklistItem) => void
  /** Sets how much of a counted habit was done on the day shown. */
  onHabitAmount: (habit: ChecklistItem, amount: number) => void
  onTakeReward: (earned: Earned) => void
  /** One day's lists, a week or month of them, or how they have gone. */
  mode: ChecklistMode
  onMode: (mode: ChecklistMode) => void
  /** Whether Month goes straight to the year, and that it did. */
  yearAsked: boolean
  onYearShown: () => void
}

export type ChecklistMode = 'day' | 'week' | 'month' | 'missed' | 'stats'

const date = fromDayKey
const short = (key: string) =>
  date(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
/** How many days from `a` to `b`, both included. */
const daysFrom = (a: string, b: string) =>
  Math.round((date(b).getTime() - date(a).getTime()) / 86_400_000) + 1

/**
 * Where the day shown is in a list's time: "Dec 1 – Dec 31, day 18 of 31"
 * for a period, "Due Dec 31, 13 days left" for a goal, and the block's
 * times for a list that goes with a time block.
 */
function timeLine(
  list: Checklist,
  day: string,
  blocks: TimeBlock[],
): string | null {
  if (list.kind === 'block') {
    const block = blocks.find((b) => b.id === list.block)
    const span = spanOn(list, day, blocks)
    const time = span && blockOn(list, span.first, blocks)
    if (!block) return 'Its time block was deleted'
    if (!span || !time) return null
    const { first, last } = span
    const times = time.allDay
      ? first === last
        ? 'all day'
        : `day ${daysFrom(first, day)} of ${daysFrom(first, last)}`
      : `${formatTime(time.start)} – ${formatTime(time.end)}`
    return block.title === list.title
      ? times.charAt(0).toUpperCase() + times.slice(1)
      : `With “${block.title}”, ${times}`
  }
  if (list.kind === 'period') {
    return `${short(list.from!)} – ${short(list.to!)}, day ${daysFrom(list.from!, day)} of ${daysFrom(list.from!, list.to!)}`
  }
  if (list.kind === 'goal') {
    const left = daysFrom(day, list.to!) - 1
    return `Due ${short(list.to!)}, ${
      left === 0 ? 'today' : left === 1 ? '1 day left' : `${left} days left`
    }`
  }
  return null
}

/**
 * When a list runs, for one that doesn't on the day shown: "Starts Jan 4,
 * runs to Jan 20", "Ended Dec 10", or the days of its time block.
 */
function whenItRuns(list: Checklist, day: string, blocks: TimeBlock[]): string {
  if (list.kind === 'block') {
    const block = blocks.find((b) => b.id === list.block)
    if (!block) return 'Its time block was deleted'
    const start = new Date(block.start)
    const when = isRepeating(block)
      ? everyLabel(block, start) + untilLabel(block.until)
      : `on ${short(dayKey(start))}`
    return `With “${block.title}” ${when}`
  }
  if (list.from && day < list.from) {
    return `Starts ${short(list.from)}, ${list.kind === 'goal' ? 'due' : 'runs to'} ${short(list.to!)}`
  }
  return list.kind === 'goal'
    ? `Was due ${short(list.to!)}`
    : `Ended ${short(list.to!)}`
}

/**
 * The lists that don't run on the day shown, folded away under the others,
 * so one that starts later or has ended can still be found and changed.
 */
function NotOnThisDay({
  checklists,
  day,
  blocks,
  onEdit,
}: {
  checklists: Checklist[]
  day: string
  blocks: TimeBlock[]
  onEdit: (list: Checklist) => void
}) {
  const shown = new Set(listsOn(checklists, day, blocks).map((x) => x.id))
  const others = listsToTick(checklists).filter((x) => !shown.has(x.id))
  if (others.length === 0) return null
  return (
    <details className="earlier not-on-day">
      <summary>Not on this day ({others.length})</summary>
      <ul className="agenda">
        {others.map((list) => (
          <li key={list.id}>
            <button
              className="agenda-row checklist-summary"
              onClick={() => onEdit(list)}
            >
              <span className="check-title">{list.title}</span>
              <span className="checklist-summary-count">
                {whenItRuns(list, day, blocks)}
              </span>
              <Icon name="edit" />
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}

/** One checklist on the day shown, with a field to add to it. */
function ChecklistCard({
  list,
  day,
  today,
  checks,
  blocks,
  freeMiss,
  onAdd,
  onRemove,
  onToggle,
  onTickAll,
  onRestDay,
  onEdit,
}: Omit<
  Props,
  | 'checklists'
  | 'mode'
  | 'onMode'
  | 'yearAsked'
  | 'onYearShown'
  | 'onTick'
  | 'onStep'
  | 'onPickDay'
  | 'onHabit'
  | 'onAvoid'
  | 'onHabitAmount'
  | 'onTakeReward'
> & {
  list: Checklist
  freeMiss: FreeMiss
}) {
  const [title, setTitle] = useState('')
  // How far the items with rewards are, which is only told today.
  const rewards = useMemo(
    () =>
      new Map(
        list.items
          .filter((x) => x.rewards && day === today)
          .map((x) => [
            x.id,
            {
              rewards: rewardsNow(list, x, checks, blocks, today, freeMiss),
              run: runOn(list, x, checks, blocks, today, today, freeMiss),
            },
          ]),
      ),
    [list, checks, blocks, day, today, freeMiss],
  )
  const items = itemsOn(list, day, checks)
  // All days of a trip share what is ticked on one of them.
  const { first, last } = spanOn(list, day, blocks) ?? { first: day, last: day }
  const done = (item: (typeof items)[number]) =>
    isDone(list, checks, item, first)
  const ahead = first > today && !canTickAhead(list, blocks)
  const count = items.filter(done).length
  const rest = list.kind !== 'goal' && isRestDay(checks, list.id, first)
  const meta = [
    timeLine(list, day, blocks),
    rest && 'Day off',
    items.length > 0 &&
      (ahead && list.kind !== 'goal'
        ? 'Not yet'
        : `${count} of ${items.length} done`),
    list.remindAt &&
      `reminder ${list.kind === 'block' && list.remindBefore ? 'the day before ' : ''}at ${formatTime(new Date(`${day}T${list.remindAt}`))}`,
  ]
    .filter(Boolean)
    .join(' · ')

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
        <div>
          <h2 id={headingId}>{list.title}</h2>
          {meta && <p className="checklist-meta">{meta}</p>}
          {/* The line above says the same in words. */}
          {list.kind === 'goal' && items.length > 0 && (
            <span className="goal-progress" aria-hidden>
              <span style={{ width: `${(count / items.length) * 100}%` }} />
            </span>
          )}
        </div>
        <button
          className="icon-button check-remove"
          aria-label={`Edit “${list.title}”`}
          title="Edit"
          onClick={() => onEdit(list)}
        >
          <Icon name="edit" />
        </button>
      </header>

      {items.length === 0 ? (
        <p className="card-note">
          {list.kind === 'goal'
            ? 'Add the steps to reach this goal. Each one is ticked once, and stays ticked from the day it was done.'
            : `${
                list.kind === 'period'
                  ? 'Add what you want to do on each day of this period.'
                  : list.kind === 'block'
                    ? 'Add what you want to do each time this block happens.'
                    : 'Add what you want to do every day.'
              } ${
                first === last
                  ? 'Each day starts with everything unticked, and what you tick is kept for that day.'
                  : 'What you tick on one of its days is ticked on all of them.'
              }`}
        </p>
      ) : (
        <ul className="checklist-items">
          {items.map((item) => (
            <li key={item.id}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={done(item)}
                  disabled={ahead}
                  onChange={() => onToggle(list.id, item.id)}
                />
                <span className="check-box" aria-hidden>
                  <Icon name="check" />
                </span>
                <span className="check-title">
                  {item.title}
                  {rewards.has(item.id) && (
                    <RewardLine {...rewards.get(item.id)!} />
                  )}
                </span>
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

      {list.kind !== 'goal' && items.length > 0 && count < items.length && (
        <div className="checklist-all">
          {rest ? (
            <button onClick={() => onRestDay(list.id, false)}>
              Count this day
            </button>
          ) : (
            <button
              title="What isn't ticked this day won't count as missed"
              onClick={() => onRestDay(list.id, true)}
            >
              Day off
            </button>
          )}
          {!ahead && !rest && items.length - count > 1 && (
            <button onClick={() => onTickAll(list)}>Tick all</button>
          )}
        </div>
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
 * The checklists that run on the day shown, Every day first, and a way to
 * export them all as an Excel workbook.
 */
export function ChecklistsView({
  checklists,
  mode,
  onMode,
  yearAsked,
  onYearShown,
  onTick,
  onStep,
  onPickDay,
  onHabit,
  onAvoid,
  onHabitAmount,
  onTakeReward,
  ...rest
}: Props) {
  // In Day and Week, a swipe to the side moves to the next one, which slides
  // in from the side it came from.
  const swipe = useSwipe(onStep)
  const slide = useSlideDirection(fromDayKey(rest.day).getTime())
  const [error, setError] = useState('')
  // The workbook is made only when asked for: with years of ticks, making
  // it on every change held up each tick by half a second.
  const exportable =
    checklists.some((list) => list.items.length > 0) ||
    keptLists(rest.blocks, rest.today).length > 0 ||
    firstEnergyDay(rest.checks) !== undefined ||
    firstFocusDay(rest.checks) !== undefined ||
    lineOn(rest.checks, rest.today) !== '' ||
    linesBefore(rest.checks, rest.today).length > 0

  const freeMiss = freeMissOf(checklists)
  const missed = missedCount(checklists, rest.checks, rest.blocks, rest.today)

  async function exportXlsx() {
    setError('')
    try {
      const sheets = checklistSheets(
        checklists,
        rest.checks,
        rest.blocks,
        rest.today,
      )
      await saveFile(
        makeXlsx(sheets),
        checklistFileName(rest.today),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      )
    } catch (e) {
      if (!wasCancelled(e)) setError("Couldn't save the file.")
    }
  }

  return (
    <div
      className="checklists"
      {...((mode === 'day' || mode === 'week') && {
        ...swipe,
        'data-slide': slide,
      })}
    >
      <fieldset className="segmented checklists-mode">
        <legend className="visually-hidden">Show</legend>
        <label>
          <input
            type="radio"
            name="checklists-mode"
            checked={mode === 'day'}
            onChange={() => onMode('day')}
          />
          Day
        </label>
        <label>
          <input
            type="radio"
            name="checklists-mode"
            checked={mode === 'week'}
            onChange={() => onMode('week')}
          />
          Week
        </label>
        <label>
          <input
            type="radio"
            name="checklists-mode"
            checked={mode === 'month'}
            onChange={() => onMode('month')}
          />
          Month
        </label>
        <label>
          <input
            type="radio"
            name="checklists-mode"
            checked={mode === 'missed'}
            onChange={() => onMode('missed')}
          />
          Missed
          {missed > 0 && (
            <span className="mode-count">
              <span className="visually-hidden">, </span>
              {missed}
            </span>
          )}
        </label>
        <label>
          <input
            type="radio"
            name="checklists-mode"
            checked={mode === 'stats'}
            onChange={() => onMode('stats')}
          />
          Statistics
        </label>
      </fieldset>

      {mode === 'stats' ? (
        <ChecklistStats checklists={checklists} {...rest} />
      ) : mode === 'week' ? (
        <WeekReview
          day={rest.day}
          today={rest.today}
          checklists={checklists}
          checks={rest.checks}
          blocks={rest.blocks}
        />
      ) : mode === 'month' ? (
        <ChecklistMonth
          checklists={checklists}
          checks={rest.checks}
          blocks={rest.blocks}
          today={rest.today}
          day={rest.day}
          onPickDay={onPickDay}
          yearAsked={yearAsked}
          onYearShown={onYearShown}
        />
      ) : mode === 'missed' ? (
        <ChecklistMissed checklists={checklists} onTick={onTick} {...rest} />
      ) : (
        <>
          <RewardsEarned
            checklists={checklists}
            checks={rest.checks}
            blocks={rest.blocks}
            today={rest.today}
            onTake={onTakeReward}
          />
          <Habits
            checklists={checklists}
            checks={rest.checks}
            day={rest.day}
            today={rest.today}
            onNew={() => onHabit()}
            onEdit={onHabit}
            onEditGroup={rest.onEdit}
            onToggle={(habit) => rest.onToggle(HABITS, habit)}
            onAmount={onHabitAmount}
            onRestDay={(off) => rest.onRestDay(HABITS, off)}
          />
          {listsOn(checklists, rest.day, rest.blocks)
            .filter((list) => list.id !== HABITS)
            .map((list) => (
              <ChecklistCard
                key={list.id}
                list={list}
                freeMiss={freeMiss}
                {...rest}
              />
            ))}
          <AvoidCard
            checklists={checklists}
            checks={rest.checks}
            day={rest.day}
            today={rest.today}
            onNew={() => onAvoid()}
            onEdit={onAvoid}
            onHappened={(item) => rest.onToggle(AVOID, item)}
          />
          <NotOnThisDay
            checklists={checklists}
            day={rest.day}
            blocks={rest.blocks}
            onEdit={rest.onEdit}
          />
        </>
      )}
      {exportable && (
        <div className="checklists-export">
          <button onClick={exportXlsx}>Export to Excel</button>
          <p>
            A summary of the last 30 days first, then a sheet for each checklist
            with the days down the side and 1 on green for done or 0 on red for
            not done. Counted habits have how much was done each day, and time
            blocks that keep a streak, things to avoid, the day’s energy, the
            minutes focused and the line about each day have sheets of their
            own.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
