import { Icon } from '../Icon'
import { MAX_STARS } from '../calendar/shape'
import type { ChecklistItem, DayChecks } from '../calendar/types'
import { amountOn, emptyHabits, isDone } from './checklist'
import { DaySquare } from './DaySquare'
import { HabitGauge, HabitRing, HabitStars } from './HabitGauge'
import { hueOf } from '../colours'
import { RewardLine } from '../streaks/RewardLine'
import type { HabitRun } from './useHabitRuns'

/** One habit on the day shown, tracked the way it was set up. */
export function HabitTile({
  habit,
  checks,
  day,
  ahead,
  run,
  onEdit,
  onToggle,
  onAmount,
}: {
  habit: ChecklistItem
  checks: DayChecks[]
  /** The day shown, and whether it is still to come. */
  day: string
  ahead: boolean
  /** Its last days up to the one shown, and its streak. */
  run?: HabitRun
  /** Opens its form. Without this the tile has no pencil. */
  onEdit?: (habit: ChecklistItem) => void
  onToggle: (habit: string) => void
  onAmount: (habit: ChecklistItem, amount: number) => void
}) {
  const { track, title } = habit
  const hue = hueOf(habit)
  const done = isDone(emptyHabits(), checks, habit, day)
  const edit = onEdit && (
    <button
      className="icon-button check-remove"
      aria-label={`Edit “${title}”`}
      title="Edit"
      onClick={() => onEdit(habit)}
    >
      <Icon name="edit" />
    </button>
  )

  const inARow = !!run && run.streak > 1 && habit.streak !== false
  const days = run && !ahead && (
    <>
      <span className="habit-run">
        <span className="habit-days" aria-hidden>
          {run.days.map((x) => (
            <DaySquare key={x.day} {...x} />
          ))}
        </span>
        {(run.week || inARow) && (
          <span>
            {[
              run.week,
              inARow && `${run.streak} in a row`,
              inARow && run.freeUsed && 'free miss used',
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
        )}
      </span>
      {run.rewards && <RewardLine rewards={run.rewards} run={run.streak} />}
    </>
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
        {days}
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
        {days}
      </li>
    )
  }
  if (track.as === 'stars' && track.goal <= MAX_STARS) {
    return (
      <li className="habit" data-done={done || undefined} data-hue={hue}>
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
        {days}
      </li>
    )
  }
  // A bar, and also anything a newer version may track with.
  return (
    <li className="habit" data-done={done || undefined} data-hue={hue}>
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
      {days}
    </li>
  )
}
