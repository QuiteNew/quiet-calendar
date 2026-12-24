import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { Icon } from '../Icon'
import { useMediaQuery } from '../useMediaQuery'
import { usePlaced } from '../usePlaced'
import { QUARTERS, readTime, showTime, usesHalves } from './timeText'

/**
 * A time to type or to pick from a list of quarter hours. `value` is a time
 * such as 17:30, or empty where `optional` allows that.
 */
export function TimeField({
  value,
  onChange,
  label,
  optional = false,
}: {
  value: string
  onChange: (time: string) => void
  /** What it is the time of, for screen readers. */
  label: string
  optional?: boolean
}) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [open, setOpen] = useState(false)
  /** The text while it is being typed; otherwise the time itself shows. */
  const [typed, setTyped] = useState<string | null>(null)
  /** The time pointed at in the list with the arrow keys. */
  const [at, setAt] = useState('')
  const touch = useMediaQuery('(pointer: coarse)')
  // The quarter at or just before the time, to start from in the list.
  const near = (time: string) =>
    QUARTERS.findLast((q) => q <= (time || '09:00')) ?? QUARTERS[0]

  // Shown first and then put in its place, both before anything is drawn.
  useLayoutEffect(() => {
    if (!open) return
    const panel = list.current
    panel?.showPopover()
    return () => panel?.hidePopover()
  }, [open])
  usePlaced(open, box, list)
  useEffect(() => {
    if (!open) return
    list.current
      ?.querySelector('[data-at]')
      ?.scrollIntoView({ block: 'center' })
  }, [open, at])

  function show() {
    setAt(near(value))
    setOpen(true)
  }
  function pick(time: string) {
    onChange(time)
    setTyped(null)
    setOpen(false)
  }
  function type(text: string) {
    setTyped(text)
    if (optional && !text.trim()) return onChange('')
    // What was typed counts from the first moment it makes a time.
    const time = readTime(text, value)
    if (!time) return
    onChange(time)
    setAt(near(time))
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return show()
      const by = e.key === 'ArrowDown' ? 1 : -1
      const next = QUARTERS.indexOf(at) + by
      const time = QUARTERS[(next + QUARTERS.length) % QUARTERS.length]
      setAt(time)
      onChange(time)
      setTyped(null)
    } else if (open && (e.key === 'Enter' || e.key === 'Escape')) {
      // Only closes the list, not the form around it.
      e.preventDefault()
      setTyped(null)
      setOpen(false)
    }
  }

  return (
    <div className="picker-field time-field" ref={box}>
      <input
        ref={input}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="none"
        aria-activedescendant={open ? `${id}-${at}` : undefined}
        autoComplete="off"
        inputMode={touch && !usesHalves() ? 'numeric' : 'text'}
        placeholder={optional ? 'No time' : undefined}
        value={typed ?? showTime(value)}
        onChange={(e) => type(e.target.value)}
        onFocus={(e) => e.target.select()}
        onClick={() => !open && show()}
        onKeyDown={onKeyDown}
        onBlur={() => {
          setTyped(null)
          setOpen(false)
        }}
      />
      {optional && value ? (
        <button
          type="button"
          className="picker-clear"
          aria-label={`Clear ${label.toLowerCase()}`}
          onClick={() => {
            pick('')
            input.current?.focus()
          }}
        >
          <Icon name="close" />
        </button>
      ) : (
        <Icon name="clock" />
      )}
      <ul
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-label={label}
        popover="manual"
        className="picker time-list"
        // Pressing the list keeps the focus, and with it the list, in place.
        onPointerDown={(e) => e.preventDefault()}
        onMouseDown={(e) => e.preventDefault()}
      >
        {open &&
          QUARTERS.map((time) => (
            <li
              key={time}
              id={`${id}-${time}`}
              role="option"
              aria-selected={time === value}
              data-at={time === at || undefined}
              onClick={() => pick(time)}
            >
              {showTime(time)}
            </li>
          ))}
      </ul>
    </div>
  )
}
