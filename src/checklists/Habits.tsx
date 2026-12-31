import { Icon } from '../Icon'
import { daysLabel } from '../calendar/dates'
import type { Checklist, ChecklistItem, DayChecks } from '../calendar/types'
import {
  HABITS,
  emptyHabits,
  habitsResting,
  isDone,
  isRestDay,
  itemsOn,
  pauseOn,
} from './checklist'
import { longDate } from './dayNames'
import { HabitTile } from './HabitTile'
import { isWanted } from './perWeek'
import { useHabitRuns } from './useHabitRuns'
import { freeMissOf } from '../streaks/freeMiss'

interface Props {
  checklists: Checklist[]
  checks: DayChecks[]
  /** The day shown. */
  day: string
  today: string
  onNew: () => void
  onEdit: (habit: ChecklistItem) => void
  /** Opens the group's own sheet: its order, name and reminder. */
  onEditGroup: (list: Checklist) => void
  onToggle: (habit: string) => void
  onAmount: (habit: ChecklistItem, amount: number) => void
  onRestDay: (rest: boolean) => void
}

/** The habits group: things to keep up every day, each tracked its own way. */
export function Habits({
  checklists,
  checks,
  day,
  today,
  onNew,
  onEditGroup,
  onRestDay,
  ...rest
}: Props) {
  const ahead = day > today
  const saved = checklists.find((x) => x.id === HABITS)
  const list = saved ?? emptyHabits()
  const habits = itemsOn(list, day, checks)
  const resting = habitsResting(list, day, checks)
  const isPaused = (habit: ChecklistItem) => !!pauseOn(habit, day)
  /** The days a habit not on today is for, or when it is back on. */
  const whenOn = (habit: ChecklistItem) => {
    const pause = pauseOn(habit, day)
    if (!pause) return daysLabel(habit.days ?? [])
    return pause.until && `until ${longDate(pause.until)}`
  }
  const freeMiss = freeMissOf(checklists)
  const runs = useHabitRuns(saved, checks, day, today, freeMiss)
  const isDoneNow = (x: ChecklistItem) => isDone(list, checks, x, day)
  const done = habits.filter(isDoneNow).length
  // One that was done often enough this week isn't asked for any more.
  const counted = habits.filter(
    (x) => isDoneNow(x) || isWanted(checks, x, day),
  ).length
  const off = isRestDay(checks, HABITS, day)
  return (
    <section className="card checklist" aria-labelledby="habits-title">
      <header className="checklist-head">
        <div>
          <h2 id="habits-title">{list.title}</h2>
          {habits.length > 0 && (
            <p className="checklist-meta">
              {off && 'Day off · '}
              {ahead
                ? 'Not yet'
                : counted === 0
                  ? 'Done for the week'
                  : `${done} of ${counted} done`}
            </p>
          )}
        </div>
        {list.items.length > 0 && (
          <button
            className="icon-button check-remove"
            aria-label={`Edit “${list.title}”`}
            title="Edit"
            onClick={() => onEditGroup(list)}
          >
            <Icon name="edit" />
          </button>
        )}
      </header>
      {habits.length + resting.length === 0 ? (
        <p className="card-note">
          Things to keep up every day, such as water, reading or sleep. Each can
          be a tick, a bar, a row of stars, or a ring, ball or glass that fills
          up as you go.
        </p>
      ) : (
        <ul className="habits">
          {habits.map((habit) => (
            <HabitTile
              key={habit.id}
              habit={habit}
              checks={checks}
              day={day}
              ahead={ahead}
              run={runs.get(habit.id)}
              {...rest}
            />
          ))}
        </ul>
      )}
      {[
        { title: 'On other days', all: resting.filter((x) => !isPaused(x)) },
        { title: 'On hold', all: resting.filter(isPaused) },
      ]
        .filter(({ all }) => all.length > 0)
        .map(({ title, all }) => (
          <div className="habits-resting" key={title}>
            <span>{title}</span>
            {all.map((habit) => (
              <button
                key={habit.id}
                title="Edit"
                onClick={() => rest.onEdit(habit)}
              >
                <span className="visually-hidden">Edit </span>
                {habit.title}
                {whenOn(habit) && <small>{whenOn(habit)}</small>}
              </button>
            ))}
          </div>
        ))}
      <div className="checklist-all">
        <button onClick={onNew}>New habit</button>
        {counted > done && (
          <button
            title="What isn't done this day won't count as missed"
            onClick={() => onRestDay(!off)}
          >
            {off ? 'Count this day' : 'Day off'}
          </button>
        )}
      </div>
    </section>
  )
}
