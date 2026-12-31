import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from '../Icon'
import { formatDuration } from '../calendar/day'
import { usePlaced } from '../usePlaced'
import { SNOOZE_LENGTHS, laterTimes } from './snooze'

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000)

/** Puts an alert off as long as last time, or as long as picked beside it. */
export function SnoozeButton({
  title,
  length,
  todayOnly,
  onLength,
  onSnooze,
}: {
  /** What the alert is about, for screen readers. */
  title: string
  /** The minutes picked last. */
  length: number
  /** Whether the alert makes no sense anymore on another day. */
  todayOnly: boolean
  onLength: (minutes: number) => void
  onSnooze: (until: Date) => void
}) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  usePlaced(open, button, panel)
  useEffect(() => {
    if (!open) return
    panel.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus()
  }, [open])
  return (
    <span className="snooze">
      <button
        aria-label={`Snooze ${formatDuration(length)}`}
        onClick={() => onSnooze(inMinutes(length))}
      >
        Snooze
        {/* Left out on a phone, for all buttons to fit in a row. */}
        <span className="snooze-time"> {formatDuration(length)}</span>
      </button>
      <button
        ref={button}
        className="snooze-more"
        popoverTarget={id}
        aria-haspopup="dialog"
        aria-label="Pick how long to snooze"
      >
        <Icon name="down" />
      </button>
      <div
        ref={panel}
        id={id}
        role="dialog"
        aria-label={`Snooze ${title}`}
        popover="auto"
        className="picker snooze-list"
        onToggle={(e) => setOpen(e.newState === 'open')}
      >
        {open && (
          <>
            {SNOOZE_LENGTHS.map((minutes) => (
              <button
                key={minutes}
                aria-pressed={minutes === length}
                onClick={() => {
                  onLength(minutes)
                  onSnooze(inMinutes(minutes))
                }}
              >
                {formatDuration(minutes)}
              </button>
            ))}
            {!todayOnly &&
              laterTimes(new Date()).map(({ label, at }) => (
                <button key={label} onClick={() => onSnooze(at)}>
                  {label}
                </button>
              ))}
          </>
        )}
      </div>
    </span>
  )
}
