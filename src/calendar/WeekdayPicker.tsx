import { WEEKDAY_LABELS, weekOrder } from './dates'

/** The seven weekdays as round buttons to switch on and off. */
export function WeekdayPicker({
  days,
  onToggle,
}: {
  days: number[]
  onToggle: (day: number) => void
}) {
  return (
    <div className="weekdays">
      {weekOrder().map((i) => (
        <label key={i}>
          <input
            type="checkbox"
            checked={days.includes(i)}
            onChange={() => onToggle(i)}
          />
          <span>{WEEKDAY_LABELS[i]}</span>
        </label>
      ))}
    </div>
  )
}
