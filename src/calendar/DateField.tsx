import { useId, useRef, useState } from 'react'
import { Icon } from '../Icon'
import { usePlaced } from '../usePlaced'
import { fromDayKey } from './dates'
import { DayPanel } from './DayPanel'

/** A day to pick from a small calendar. `value` is a date as 2026-12-24. */
export function DateField({
  value,
  onChange,
  label,
  optional = false,
}: {
  value: string
  onChange: (day: string) => void
  /** What it is the date of, for screen readers. */
  label: string
  /** Whether it can be left empty, or cleared again. */
  optional?: boolean
}) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  usePlaced(open, button, panel)
  const text = value
    ? fromDayKey(value).toLocaleDateString(undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : optional
      ? 'No date'
      : 'Pick a day'
  return (
    <div className="picker-field date-field">
      <button
        ref={button}
        type="button"
        className="picker-open"
        popoverTarget={id}
        aria-haspopup="dialog"
        aria-label={`${label}: ${text}`}
      >
        {text}
        {!(optional && value) && <Icon name="week" />}
      </button>
      {optional && value && (
        <button
          type="button"
          className="picker-clear"
          aria-label={`Clear ${label.toLowerCase()}`}
          onClick={() => {
            onChange('')
            button.current?.focus()
          }}
        >
          <Icon name="close" />
        </button>
      )}
      <div
        ref={panel}
        id={id}
        role="dialog"
        aria-label={label}
        popover="auto"
        className="picker"
        onToggle={(e) => setOpen(e.newState === 'open')}
      >
        {open && (
          <DayPanel
            value={value}
            onPick={(day) => {
              onChange(day)
              panel.current?.hidePopover()
              button.current?.focus()
            }}
          />
        )}
      </div>
    </div>
  )
}
