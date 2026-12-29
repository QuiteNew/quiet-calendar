import type { Checklist, ChecklistItem, DayChecks } from '../calendar/types'
import { HABITS, isDone, itemsOn } from './checklist'
import { HabitTile } from './HabitTile'
import { useHabitRuns } from './useHabitRuns'
import { freeMissOf } from '../streaks/freeMiss'

interface Props {
  checklists: Checklist[]
  checks: DayChecks[]
  /** Today, as a local date (2026-12-18). */
  day: string
  onToggle: (habit: string) => void
  onAmount: (habit: ChecklistItem, amount: number) => void
}

/** The habits for today on the Today view, to track without leaving it. */
export function HabitsToday({ checklists, checks, day, ...rest }: Props) {
  const list = checklists.find((x) => x.id === HABITS)
  const runs = useHabitRuns(list, checks, day, day, freeMissOf(checklists))
  const habits = list ? itemsOn(list, day, checks) : []
  if (!list || habits.length === 0) return null
  const done = habits.filter((x) => isDone(list, checks, x, day)).length
  return (
    <section aria-labelledby="today-habits">
      <h2 className="section-title" id="today-habits">
        {list.title},{' '}
        {done === habits.length
          ? 'all done'
          : `${done} of ${habits.length} done`}
      </h2>
      <ul className="habits">
        {habits.map((habit) => (
          <HabitTile
            key={habit.id}
            habit={habit}
            checks={checks}
            day={day}
            ahead={false}
            run={runs.get(habit.id)}
            {...rest}
          />
        ))}
      </ul>
    </section>
  )
}
