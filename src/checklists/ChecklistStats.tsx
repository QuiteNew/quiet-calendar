import { useMemo, useState } from 'react'
import { weekOrder } from '../calendar/dates'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { firstEnergyDay } from '../energy/energy'
import { EnergyStatistics } from '../energy/EnergyStatistics'
import { FocusStatistics } from '../focus/FocusStatistics'
import { firstFocusDay } from '../focus/log'
import { AvoidStatistics } from './AvoidStatistics'
import { AVOID, inOrder, isListed, listsToTick } from './checklist'
import { DaySquare } from './DaySquare'
import { longDate, weekdayName } from './dayNames'
import { HabitChart } from './HabitChart'
import { hueOf } from '../colours'
import { freeMissOf, type FreeMiss } from '../streaks/freeMiss'
import { KEPT_BLOCKS, keptLists } from '../streaks/streaks'
import {
  listStats,
  percentOf,
  shareBefore,
  weekdayShares,
  type WeekdayShare,
} from './stats'
import { WeekdayBars } from './WeekdayBars'

interface Props {
  checklists: Checklist[]
  checks: DayChecks[]
  blocks: TimeBlock[]
  today: string
}

/** The periods the statistics can cover, in days. */
const SPANS = [7, 30, 90] as const
type Span = (typeof SPANS)[number]

/** 6, or 6.4: an average with one decimal where it has any. */
const average = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 1 })

/**
 * How often a list was done on each weekday, as a bar per day with its share
 * written above it, and the day it is missed most. Left out until at least
 * two weekdays have something to count.
 */
function WeekdayShares({ shares }: { shares: WeekdayShare[] }) {
  const shown = weekOrder().map((d) => shares[d])
  const counted = shown.filter((s) => s.counted > 0)
  if (counted.length < 2) return null
  const worst = [...counted].sort((a, b) => percentOf(a) - percentOf(b))[0]
  const best = Math.max(...counted.map(percentOf))
  return (
    <div className="weekday-shares">
      <WeekdayBars shares={shown} />
      {percentOf(worst) < best && (
        <p className="stats-numbers">
          Missed most on {weekdayName(worst.weekday, 'long')}s, done{' '}
          {percentOf(worst)}% of the time.
        </p>
      )}
    </div>
  )
}

/** Lists ticked each day that are shown as one, such as all time blocks. */
interface Group {
  id: string
  title: string
  lists: Checklist[]
}

/** How something that is ticked each day went, item by item. */
function DailyStats({
  title,
  lists,
  span,
  freeMiss,
  ...rest
}: Omit<Props, 'checklists'> & {
  title: string
  lists: Checklist[]
  span: Span
  freeMiss: FreeMiss
}) {
  const { checks, blocks, today } = rest
  // Worked out again only when the ticks, blocks or day change: the app
  // redraws on its own, for one at each sync, and years of ticks take time.
  const stats = useMemo(
    () =>
      lists.flatMap((list) =>
        listStats(list, checks, blocks, today, span, today, freeMiss),
      ),
    [lists, checks, blocks, today, span, freeMiss],
  )
  const share = useMemo(
    () => shareBefore(lists, checks, blocks, today, span),
    [lists, checks, blocks, today, span],
  )
  if (stats.length === 0) return null
  const done = stats.reduce((n, x) => n + x.done, 0)
  const counted = stats.reduce((n, x) => n + x.counted, 0)
  const now = Math.round((done / counted) * 100)
  const before = share === null ? null : Math.round(share * 100)
  return (
    <section className="card checklist" aria-label={title}>
      <h2>{title}</h2>
      <p className="checklist-meta">
        {counted === 0
          ? 'Nothing to count yet'
          : `${now}% done in the last ${span} days${
              before === null
                ? ''
                : before === now
                  ? `, the same as the ${span} days before`
                  : `, ${before < now ? 'up' : 'down'} from ${before}% the ${span} days before`
            }`}
      </p>
      <WeekdayShares shares={weekdayShares(stats)} />
      <ul className="stats-items">
        {stats.map((s) => (
          <li key={s.item.id} data-hue={hueOf(s.item)}>
            <div className="stats-line">
              <span className="check-title">{s.item.title}</span>
              <span className="stats-numbers">
                {[
                  lists.every((x) => x.streak !== false) &&
                    s.item.streak !== false &&
                    `Streak ${s.streak}, best ${s.best}`,
                  s.counted > 0 &&
                    `${s.done} of ${s.counted} ${s.item.perWeek ? 'times' : 'days'}`,
                  s.average !== undefined &&
                    `average ${average(s.average)} of ${s.item.track!.goal} ${s.item.track!.unit ?? ''}`,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </div>
            {s.item.track ? (
              <HabitChart stats={s} checks={checks} />
            ) : (
              // The days of the period, oldest first, at most 30 to a row.
              // The numbers beside it say the same for screen readers.
              <div
                className="stats-strip"
                aria-hidden
                style={{
                  gridTemplateColumns: `repeat(${Math.min(span, 30)}, minmax(0, 0.75rem))`,
                }}
              >
                {s.days.map((x) => (
                  <DaySquare key={x.day} {...x} />
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** How far a goal has got: each step, and the day it was done. */
function GoalStats({ list, today }: { list: Checklist; today: string }) {
  const steps = list.items.filter((x) => !x.until)
  const done = steps.filter((x) => x.doneOn)
  return (
    <section className="card checklist" aria-label={list.title}>
      <h2>{list.title}</h2>
      <p className="checklist-meta">
        {done.length} of {steps.length} steps done
        {list.to! < today
          ? `, ended ${longDate(list.to!)}`
          : `, due ${longDate(list.to!)}`}
      </p>
      <ul className="stats-items">
        {steps.map((step) => (
          <li key={step.id} className="stats-line">
            <span className="check-title">{step.title}</span>
            <span className="stats-numbers">
              {step.doneOn ? `Done ${longDate(step.doneOn)}` : 'Not done yet'}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Every checklist with something on it: for lists ticked each day, each
 * item's streak, best run and how the last 7, 30 or 90 days went; for goals,
 * each step. Time blocks that keep a streak are after them, as one. The day's energy and the time focused come first, once there is any,
 * and things to avoid last.
 */
export function ChecklistStats({ checklists, checks, blocks, today }: Props) {
  const [span, setSpan] = useState<Span>(30)
  const groups = useMemo((): Group[] => {
    const kept = keptLists(blocks, today)
    return [
      ...inOrder(listsToTick(checklists))
        .filter((x) => x.items.length > 0)
        .map((list) => ({ id: list.id, title: list.title, lists: [list] })),
      ...(kept.length > 0
        ? [{ id: KEPT_BLOCKS, title: 'Time blocks', lists: kept }]
        : []),
    ]
  }, [checklists, blocks, today])
  const energy = firstEnergyDay(checks) !== undefined
  const focused = firstFocusDay(checks) !== undefined
  const avoided = checklists.find(
    (x) => x.id === AVOID && x.items.some((y) => isListed(y, today)),
  )
  if (groups.length === 0 && !energy && !focused && !avoided) {
    return (
      <p className="list-empty">
        Statistics show here once a checklist has something on it, a time block
        keeps a streak, or the day’s energy was set or the focus timer used on
        Today.
      </p>
    )
  }
  return (
    <>
      <fieldset className="segmented stats-span">
        <legend className="visually-hidden">Period</legend>
        {SPANS.map((days) => (
          <label key={days}>
            <input
              type="radio"
              name="stats-span"
              checked={span === days}
              onChange={() => setSpan(days)}
            />
            {days} days
          </label>
        ))}
      </fieldset>
      {energy && <EnergyStatistics checks={checks} today={today} span={span} />}
      {focused && <FocusStatistics checks={checks} today={today} span={span} />}
      {groups.map(({ id, title, lists }) =>
        lists[0].kind === 'goal' ? (
          <GoalStats key={id} list={lists[0]} today={today} />
        ) : (
          <DailyStats
            key={id}
            title={title}
            lists={lists}
            span={span}
            freeMiss={freeMissOf(checklists)}
            checks={checks}
            blocks={blocks}
            today={today}
          />
        ),
      )}
      {avoided && (
        <AvoidStatistics
          list={avoided}
          checks={checks}
          today={today}
          span={span}
        />
      )}
    </>
  )
}
