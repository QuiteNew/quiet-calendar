import { useEffect, useState } from 'react'
import { formatTime } from '../calendar/dates'
import { formatDuration } from '../calendar/day'
import {
  LONGEST,
  focusAt,
  isLength,
  timeLeft,
  type Focus,
  type FocusLengths,
  type FocusNow,
} from './focus'
import type { FocusTimer } from './useFocus'

/** ", then 5 minutes of break", if there is to be one. */
const thenBreak = ({ rest }: FocusLengths) =>
  rest > 0 ? `, then ${formatDuration(rest)} of break` : ''

/** How long to focus and to rest, folded under what they are now. */
function Lengths({
  lengths,
  onChange,
}: {
  lengths: FocusLengths
  onChange: (to: FocusLengths) => void
}) {
  const field = (part: keyof FocusLengths, label: string) => (
    <input
      type="number"
      min={part === 'work' ? 1 : 0}
      max={LONGEST[part]}
      inputMode="numeric"
      aria-label={label}
      defaultValue={lengths[part]}
      onChange={(e) => {
        const minutes = e.target.value === '' ? NaN : Number(e.target.value)
        if (isLength(part, minutes)) onChange({ ...lengths, [part]: minutes })
      }}
      // What can't be a length goes back to the last one that can.
      onBlur={(e) => {
        e.target.value = String(lengths[part])
      }}
    />
  )
  return (
    <details>
      <summary>{formatDuration(lengths.work) + thenBreak(lengths)}</summary>
      <p className="sentence">
        Focus for {field('work', 'Minutes to focus')}{' '}
        {lengths.work === 1 ? 'minute' : 'minutes'}, then{' '}
        {field('rest', 'Minutes of break')}{' '}
        {lengths.rest === 1 ? 'minute' : 'minutes'} of break.
      </p>
    </details>
  )
}

/** Under the time left: until when it is, and what comes after it. */
function whatFollows(focus: Focus, { part, left }: FocusNow, now: number) {
  if (focus.since === undefined) return 'Paused'
  const until = `Until ${formatTime(new Date(now + left))}`
  return part === 'work' ? until + thenBreak(focus) : until
}

/** The focus timer on the Today page: started here, and counting down here. */
export function FocusCard({
  timer,
  title,
  today,
}: {
  timer: FocusTimer
  /** The time block that is on now, to start it for. */
  title?: string
  /** The minutes focused today, by all devices. */
  today: number
}) {
  const { focus } = timer
  const [now, setNow] = useState(Date.now)
  const at = focus && focusAt(focus, now)
  const runs = !!at && focus.since !== undefined
  // Once a second, just after the time left has changed.
  useEffect(() => {
    if (!runs) return
    const timer = setTimeout(
      () => setNow(Date.now()),
      (at.left % 1000 || 1000) + 5,
    )
    return () => clearTimeout(timer)
  }, [runs, at?.left])

  if (!at) {
    return (
      <section className="focus" aria-labelledby="focus">
        <h2 id="focus">{title ? `Focus on ${title}` : 'Focus'}</h2>
        <button onClick={() => timer.start(title)}>Start</button>
        <Lengths lengths={timer.lengths} onChange={timer.setLengths} />
        {today > 0 && <p>{formatDuration(today)} focused today</p>}
      </section>
    )
  }
  const resting = at.part === 'rest'
  return (
    <section className="focus on" aria-labelledby="focus">
      <h2 id="focus">
        {resting ? 'Break' : focus.title ? `Focus on ${focus.title}` : 'Focus'}
      </h2>
      <p className="focus-left" role="timer">
        {timeLeft(at.left)}
      </p>
      <p>{whatFollows(focus, at, now)}</p>
      <span className="focus-bar" aria-hidden>
        <span style={{ width: `${(1 - at.left / at.of) * 100}%` }} />
      </span>
      <div className="focus-actions">
        {runs ? (
          <button onClick={timer.pause}>Pause</button>
        ) : (
          <button className="primary" onClick={timer.resume}>
            Go on
          </button>
        )}
        <button onClick={timer.stop}>
          {resting ? 'End the break' : 'Stop'}
        </button>
      </div>
    </section>
  )
}
