import { useMemo } from 'react'
import { AvoidToday } from '../checklists/AvoidToday'
import { blockListsOn, doneOn } from '../checklists/checklist'
import { ChecklistRow } from '../checklists/ChecklistRow'
import { ChecklistSummary } from '../checklists/ChecklistSummary'
import { HabitsToday } from '../checklists/HabitsToday'
import { LineToday } from '../daily/LineToday'
import { TopThree } from '../daily/TopThree'
import { energyOn, powerOf } from '../energy/energy'
import { EnergyBattery } from '../energy/EnergyBattery'
import { laterDays, tooMuch, type Move } from '../energy/lighter'
import { TooMuch } from '../energy/TooMuch'
import { FocusCard } from '../focus/FocusCard'
import { focusedOn } from '../focus/log'
import type { FocusTimer } from '../focus/useFocus'
import { freeMissOf } from '../streaks/freeMiss'
import { rewardsNow, type Earned } from '../streaks/rewards'
import { RewardsEarned } from '../streaks/RewardsEarned'
import {
  KEPT_BLOCKS,
  blockRun,
  keepsStreak,
  listOfBlock,
  withStandIns,
} from '../streaks/streaks'
import { WeekLink } from '../review/WeekLink'
import { YearLink } from '../review/YearLink'
import { useNow } from '../useNow'
import { AgendaRow } from './AgendaRow'
import { CountdownsToday } from './CountdownsToday'
import { addDays, dayKey, formatTime } from './dates'
import { formatDuration, isAhead, isAllDay, itemsOn, type DayItem } from './day'
import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  Reminder,
  TimeBlock,
} from './types'

interface Props {
  reminders: Reminder[]
  blocks: TimeBlock[]
  /** Opens a reminder, with the day it goes off on that was picked. */
  onEditReminder: (r: Reminder, on: Date) => void
  /** Opens a block, with the day of the time that was picked. */
  onEditBlock: (b: TimeBlock, on: Date) => void
  checklists: Checklist[]
  checks: DayChecks[]
  /** Opens the Checklists tab on today. */
  onOpenChecklists: (day: string) => void
  /** Opens the week that `day` is in, to look back on. */
  onOpenWeek: (day: string) => void
  /** Opens a year to look back on. */
  onOpenYear: (year: number) => void
  /** Ticks a habit on `day`, or unticks it. */
  onHabitToggle: (habit: string, day: string) => void
  onHabitAmount: (habit: ChecklistItem, day: string, amount: number) => void
  /** Notes that something to avoid happened on `day`, or takes it back. */
  onHappened: (item: string, day: string) => void
  /** Writes one of the day's top 3 down, ticks one, or fills them. */
  onTopText: (day: string, place: string, text: string) => void
  onTopToggle: (day: string, place: string) => void
  onTopFill: (day: string, texts: string[]) => void
  /** Writes the line about `day`. */
  onLine: (day: string, text: string) => void
  /** The day whose line a notification was pressed for. */
  lineAsked: string | null
  onLineAnswered: () => void
  /** Ticks a time block off for `day`, or takes that back. */
  onBlockDone: (block: string, day: string) => void
  onTakeReward: (earned: Earned) => void
  /** Sets the energy for `day`, or takes it away. */
  onEnergy: (day: string, level: number | undefined) => void
  focusTimer: FocusTimer
  /** Moves entries of today to later days. */
  onMoveLater: (moves: Move[]) => void
}

const minutesBetween = (from: Date, to: Date) =>
  (to.getTime() - from.getTime()) / 60_000

/**
 * Today at a glance: what is on now or next, a timer to focus on it, the energy
 * for it, the three things that matter most, how today's checklists are going, the rest of the
 * day, the days until what is counted down to, the habits to keep up and things
 * to avoid, one line about the day, and tomorrow. What has already happened is
 * folded away at the bottom.
 */
export function TodayView({
  reminders,
  blocks,
  onEditReminder,
  onEditBlock,
  checklists,
  checks,
  onOpenChecklists,
  onOpenWeek,
  onOpenYear,
  onHabitToggle,
  onHabitAmount,
  onHappened,
  onTopText,
  onTopToggle,
  onTopFill,
  onLine,
  lineAsked,
  onLineAnswered,
  onBlockDone,
  onTakeReward,
  onEnergy,
  focusTimer,
  onMoveLater,
}: Props) {
  const now = useNow()
  const today = itemsOn(now, reminders, blocks)
  const tomorrow = itemsOn(addDays(now, 1), reminders, blocks)
  const ahead = today.filter((x) => isAhead(x, now))
  const isBlockDone = (id: string, day: string) =>
    doneOn(checks, KEPT_BLOCKS, day).includes(id)
  const thisDay = dayKey(now)
  const nextDay = dayKey(addDays(now, 1))
  const freeMiss = freeMissOf(checklists)
  const runs = useMemo(
    () =>
      new Map(
        blocks.filter(keepsStreak).map((x) => {
          const own = withStandIns(x, blocks)
          const list = listOfBlock(x, own)
          const run = blockRun(x, checks, thisDay, freeMiss, own)
          const rewards = rewardsNow(
            list,
            list.items[0],
            checks,
            own,
            thisDay,
            freeMiss,
          )
          return [x.id, { run, rewards }]
        }),
      ),
    [blocks, checks, thisDay, freeMiss],
  )
  /** The block whose streak a tick on `block` is for, itself or another. */
  const keptBy = ({ id, standsFor }: TimeBlock) =>
    [id, standsFor].find((x) => x !== undefined && runs.has(x))
  // One that keeps a streak waits for its tick after it is over.
  const waits = (x: DayItem) => {
    if (isAhead(x, now) || x.kind !== 'block') return false
    const id = keptBy(x.entry)
    return !!id && !isBlockDone(id, dayKey(x.at))
  }
  const waiting = today.filter(waits)
  const earlier = today.filter((x) => !isAhead(x, now) && !waits(x))

  const current = ahead.find(
    (x): x is Extract<DayItem, { kind: 'block' }> =>
      x.kind === 'block' && !isAllDay(x) && x.at <= now,
  )
  const next = ahead.find((x) => x.at > now)

  const [first] = tomorrow
  const firstTimed = tomorrow.find((x) => !isAllDay(x))
  const sayTomorrow = firstTimed
    ? `Tomorrow starts with ${firstTimed.entry.title} at ${formatTime(firstTimed.at)}.`
    : first
      ? `Tomorrow is ${first.entry.title}, all day.`
      : 'Tomorrow is clear too.'

  const energy = energyOn(checks, dayKey(now))
  const heavy = energy === undefined ? [] : tooMuch(ahead, powerOf(energy), now)

  const open = (item: DayItem) =>
    item.kind === 'block'
      ? onEditBlock(item.entry, item.at)
      : onEditReminder(item.entry, item.at)

  const tickFor = (item: DayItem) => {
    const id = item.kind === 'block' && keptBy(item.entry)
    if (!id) return undefined
    const day = dayKey(item.at)
    // Tomorrow's can't be done yet.
    const now = runs.get(id)
    if (day > thisDay || !now) return undefined
    return {
      done: isBlockDone(id, day),
      ...now,
      onToggle: () => onBlockDone(id, day),
    }
  }

  const row = (item: DayItem) => (
    <AgendaRow
      key={`${item.entry.id}-${item.at.getTime()}`}
      item={item}
      done={!isAhead(item, now) && !waits(item)}
      tick={tickFor(item)}
      onOpen={open}
    />
  )

  return (
    <div className="today-view">
      <section className="up-next" aria-label="Now and next">
        {current ? (
          <>
            <p className="up-next-label">Now</p>
            <p className="up-next-title">{current.entry.title}</p>
            <p className="up-next-meta">
              Until {formatTime(current.end)},{' '}
              {formatDuration(minutesBetween(now, current.end))} left
            </p>
          </>
        ) : next ? (
          <>
            <p className="up-next-label">Next</p>
            <p className="up-next-title">{next.entry.title}</p>
            <p className="up-next-meta">
              {formatTime(next.at)}, in{' '}
              {formatDuration(minutesBetween(now, next.at))}
            </p>
          </>
        ) : (
          <>
            <p className="up-next-label">Nothing else today</p>
            <p className="up-next-meta">{sayTomorrow}</p>
          </>
        )}
        {current && next && (
          <p className="up-next-then">
            Then {next.entry.title} at {formatTime(next.at)}
          </p>
        )}
      </section>

      <FocusCard
        timer={focusTimer}
        title={current?.entry.title}
        today={focusedOn(checks, thisDay)}
      />

      <RewardsEarned
        checklists={checklists}
        checks={checks}
        blocks={blocks}
        today={thisDay}
        onTake={onTakeReward}
      />

      <section className="energy" aria-label="Energy today">
        <EnergyBattery
          key={dayKey(now)}
          level={energy}
          onChange={(level) => onEnergy(dayKey(now), level)}
        />
        {heavy.length > 0 && (
          <TooMuch
            moves={laterDays(heavy, now, reminders, blocks)}
            onMove={onMoveLater}
          />
        )}
      </section>

      <TopThree
        checks={checks}
        day={dayKey(now)}
        onText={(place, text) => onTopText(dayKey(now), place, text)}
        onToggle={(place) => onTopToggle(dayKey(now), place)}
        onBringOver={(texts) => onTopFill(dayKey(now), texts)}
      />

      <ChecklistSummary
        checklists={checklists}
        checks={checks}
        blocks={blocks}
        day={thisDay}
        onOpen={() => onOpenChecklists(thisDay)}
      />

      {waiting.length > 0 && (
        <section>
          <h2 className="section-title">Over, not ticked off yet</h2>
          <ul className="agenda">{waiting.map(row)}</ul>
        </section>
      )}

      {ahead.length > 0 && (
        <section>
          <h2 className="section-title">Rest of today</h2>
          <ul className="agenda">{ahead.map(row)}</ul>
        </section>
      )}

      <CountdownsToday
        reminders={reminders}
        blocks={blocks}
        now={now}
        onOpen={open}
      />

      <HabitsToday
        checklists={checklists}
        checks={checks}
        day={dayKey(now)}
        onToggle={(habit) => onHabitToggle(habit, dayKey(now))}
        onAmount={(habit, amount) => onHabitAmount(habit, dayKey(now), amount)}
      />

      <AvoidToday
        checklists={checklists}
        checks={checks}
        day={dayKey(now)}
        onHappened={(item) => onHappened(item, dayKey(now))}
      />

      <LineToday
        checks={checks}
        day={dayKey(now)}
        onText={onLine}
        asked={lineAsked}
        onAnswered={onLineAnswered}
      />

      <WeekLink
        checklists={checklists}
        checks={checks}
        blocks={blocks}
        today={thisDay}
        onOpen={onOpenWeek}
      />

      <YearLink
        checklists={checklists}
        checks={checks}
        blocks={blocks}
        today={thisDay}
        onOpen={onOpenYear}
      />

      {tomorrow.length > 0 && (
        <section>
          <h2 className="section-title">
            Tomorrow,{' '}
            {addDays(now, 1).toLocaleDateString(undefined, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </h2>
          <ul className="agenda">
            {tomorrow.map(row)}
            {/* To pack the evening before. */}
            {blockListsOn(checklists, nextDay, checks, blocks).map((list) => (
              <ChecklistRow
                key={list.id}
                list={list}
                checks={checks}
                blocks={blocks}
                day={nextDay}
                onOpen={() => onOpenChecklists(nextDay)}
              />
            ))}
          </ul>
        </section>
      )}

      {earlier.length > 0 && (
        <details className="earlier">
          <summary>Earlier today ({earlier.length})</summary>
          <ul className="agenda">{earlier.map(row)}</ul>
        </details>
      )}
    </div>
  )
}
