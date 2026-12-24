import { Icon } from '../Icon'
import { daysLabel } from '../calendar/dates'
import type { Checklist, ChecklistItem, DayChecks } from '../calendar/types'
import {
  HABITS,
  amountOn,
  emptyHabits,
  habitsResting,
  isDone,
  isRestDay,
  itemsOn,
} from './checklist'
import { MAX_STARS } from '../calendar/shape'
import { HabitGauge, HabitRing, HabitStars } from './HabitGauge'
import { hueOf } from './habitColours'

interface Props {
  checklists: Checklist[]
  checks: DayChecks[]
  /** The day shown, and whether it is still to come. */
  day: string
  ahead: boolean
  onNew: () => void
  onEdit: (habit: ChecklistItem) => void
  /** Opens the group's own sheet: its order, name and reminder. */
  onEditGroup: (list: Checklist) => void
  onToggle: (habit: string) => void
  onAmount: (habit: ChecklistItem, amount: number) => void
  onRestDay: (rest: boolean) => void
}

/** One habit on the day shown, tracked the way it was set up. */
function HabitTile({
  habit,
  checks,
  day,
  ahead,
  onEdit,
  onToggle,
  onAmount,
}: { habit: ChecklistItem } & Pick<
  Props,
  'checks' | 'day' | 'ahead' | 'onEdit' | 'onToggle' | 'onAmount'
>) {
  const { track, title } = habit
  const hue = hueOf(habit)
  const done = isDone(emptyHabits(), checks, habit, day)
  const edit = (
    <button
      className="icon-button check-remove"
      aria-label={`Edit “${title}”`}
      title="Edit"
      onClick={() => onEdit(habit)}
    >
      <Icon name="edit" />
    </button>
  )

  if (!track) {
    return (
      <li className="habit" data-done={done || undefined} data-hue={hue}>
        <label className="check habit-check">
          <input
            type="checkbox"
            checked={done}
            disabled={ahead}
            onChange={() => onToggle(habit.id)}
          />
          <span className="check-box" aria-hidden>
            <Icon name="check" />
          </span>
          <span className="habit-text">
            <span className="habit-title">{title}</span>
            <span className="habit-amount">{done ? 'Done' : 'Not yet'}</span>
          </span>
        </label>
        {edit}
      </li>
    )
  }

  const amount = amountOn(checks, habit, day)
  const share = amount / track.goal
  const said = `${amount} of ${track.goal}${track.unit ? ` ${track.unit}` : ''}`
  const step = (by: number) => onAmount(habit, amount + by)
  const text = (
    <span className="habit-text">
      <span className="habit-title">{title}</span>
      <span className="habit-amount" aria-live="polite">
        {said}
      </span>
    </span>
  )
  const steps = (
    <span className="habit-steps">
      <button
        className="icon-button"
        aria-label={`One less: ${title}`}
        disabled={ahead || amount === 0}
        onClick={() => step(-1)}
      >
        <Icon name="minus" />
      </button>
      <button
        className="icon-button"
        aria-label={`One more: ${title}`}
        disabled={ahead || amount >= track.goal}
        onClick={() => step(1)}
      >
        <Icon name="plus" />
      </button>
    </span>
  )

  if (track.as === 'ball' || track.as === 'glass' || track.as === 'ring') {
    return (
      <li className="habit" data-done={done || undefined} data-hue={hue}>
        {/* Pressing the picture adds one too; the button beside it is the one
            for keyboards and screen readers. */}
        <span
          className="habit-picture"
          aria-hidden
          onClick={() => !ahead && amount < track.goal && step(1)}
        >
          {track.as === 'ring' ? (
            <HabitRing share={share} amount={amount} />
          ) : (
            <HabitGauge as={track.as} share={share} />
          )}
        </span>
        {text}
        {steps}
        {edit}
      </li>
    )
  }
  if (track.as === 'stars' && track.goal <= MAX_STARS) {
    return (
      <li
        className="habit habit-wide"
        data-done={done || undefined}
        data-hue={hue}
      >
        {text}
        {steps}
        {edit}
        {/* Pressing the last filled star takes it back. */}
        <HabitStars
          goal={track.goal}
          amount={amount}
          onPick={
            ahead
              ? undefined
              : (star) => onAmount(habit, star === amount ? star - 1 : star)
          }
        />
      </li>
    )
  }
  // A bar, and also anything a newer version may track with.
  return (
    <li
      className="habit habit-wide"
      data-done={done || undefined}
      data-hue={hue}
    >
      {text}
      {steps}
      {edit}
      <input
        type="range"
        className="habit-bar"
        aria-label={title}
        aria-valuetext={said}
        min={0}
        max={track.goal}
        value={amount}
        disabled={ahead}
        style={{
          ['--share' as string]: share,
          // Steps to tell apart, or one piece when there are too many.
          ['--parts' as string]: track.goal <= 20 ? track.goal : 1,
        }}
        // Dragging it sideways isn't a swipe to another day.
        onPointerDown={(e) => e.stopPropagation()}
        onChange={(e) => onAmount(habit, Number(e.target.value))}
      />
    </li>
  )
}

/** The habits group: things to keep up every day, each tracked its own way. */
export function Habits({
  checklists,
  checks,
  day,
  ahead,
  onNew,
  onEditGroup,
  onRestDay,
  ...rest
}: Props) {
  const list = checklists.find((x) => x.id === HABITS) ?? emptyHabits()
  const habits = itemsOn(list, day, checks)
  const resting = habitsResting(list, day, checks)
  const done = habits.filter((x) => isDone(list, checks, x, day)).length
  const off = isRestDay(checks, HABITS, day)
  return (
    <section className="card checklist" aria-labelledby="habits-title">
      <header className="checklist-head">
        <div>
          <h2 id="habits-title">{list.title}</h2>
          {habits.length > 0 && (
            <p className="checklist-meta">
              {off && 'Day off · '}
              {ahead ? 'Not yet' : `${done} of ${habits.length} done`}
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
              {...rest}
            />
          ))}
        </ul>
      )}
      {resting.length > 0 && (
        <div className="habits-resting">
          <span>On other days</span>
          {resting.map((habit) => (
            <button
              key={habit.id}
              title="Edit"
              onClick={() => rest.onEdit(habit)}
            >
              <span className="visually-hidden">Edit </span>
              {habit.title}
              <small>{daysLabel(habit.days ?? [])}</small>
            </button>
          ))}
        </div>
      )}
      <div className="checklist-all">
        <button onClick={onNew}>New habit</button>
        {habits.length > done && (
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
