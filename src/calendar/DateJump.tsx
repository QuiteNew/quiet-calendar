import { useId, useRef, useState } from 'react'
import { Icon } from '../Icon'
import { usePlaced } from '../usePlaced'
import { useShortcuts } from '../useShortcuts'
import { DayPanel } from './DayPanel'

/** The date at the top of a view, which opens a calendar to go to another. */
export function DateJump({
  text,
  day,
  title = false,
  onGo,
}: {
  text: string
  /** The day the calendar opens on, as 2026-12-24. */
  day: string
  /** Whether it is the title of the page, or the line under it. */
  title?: boolean
  onGo: (day: string) => void
}) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  usePlaced(open, button, panel)
  useShortcuts({ g: () => panel.current?.togglePopover(true) })
  const Line = title ? 'h1' : 'p'
  return (
    <>
      <Line className={title ? undefined : 'page-sub'}>
        <button
          ref={button}
          type="button"
          className="date-jump"
          popoverTarget={id}
          aria-haspopup="dialog"
        >
          {text}
          <span className="visually-hidden">, go to a date</span>
          <Icon name="down" />
        </button>
      </Line>
      <div
        ref={panel}
        id={id}
        role="dialog"
        aria-label="Go to a date"
        popover="auto"
        className="picker"
        onToggle={(e) => setOpen(e.newState === 'open')}
      >
        {open && (
          <DayPanel
            value={day}
            onPick={(picked) => {
              onGo(picked)
              panel.current?.hidePopover()
              button.current?.focus()
            }}
          />
        )}
      </div>
    </>
  )
}
