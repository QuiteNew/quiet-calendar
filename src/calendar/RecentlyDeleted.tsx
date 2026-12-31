import { useMemo, useRef, useState } from 'react'
import { KEPT_DAYS, inBin, itemOf } from './bin'
import { addDays, dayKey, shortDay } from './dates'
import { describe } from './describe'
import { blocksHere, remindersHere, type Clock } from './timeZones'
import type { Binned, CalendarData } from './types'
import { useNow } from '../useNow'

/** How many are shown before the rest is asked for. */
const FIRST = 5

/** What it was, such as "Reminder on Fri, Jan 1 at 9:00 AM". */
function whatItWas(x: Binned, data: CalendarData, clock: Clock): string {
  if (x.kind === 'item') return itemOf(x.list, data.checklists)
  if (x.kind === 'checklist') {
    const n = x.entry.items.filter((item) => !item.until).length
    return `Checklist with ${n === 1 ? '1 item' : `${n} items`}`
  }
  if (x.kind === 'reminder') {
    const [{ at, ...rest }] = remindersHere([x.entry], clock)
    return describe({ ...rest, kind: 'reminder', at: new Date(at) })
  }
  const [{ start, end, ...rest }] = blocksHere([x.entry], clock)
  const times = { start: new Date(start), end: new Date(end) }
  return describe({ ...rest, kind: 'block', ...times })
}

/** What was deleted in the last weeks, each with a button to put it back. */
export function RecentlyDeleted({
  data,
  clock,
  onPutBack,
  onEmpty,
}: {
  data: CalendarData
  clock: Clock
  onPutBack: (x: Binned) => void
  onEmpty: () => void
}) {
  const now = useNow()
  const [all, setAll] = useState(false)
  const [said, setSaid] = useState('')
  const status = useRef<HTMLParagraphElement>(null)
  const gone = useMemo(() => inBin(data, now.getTime()), [data, now])

  const dayOf = (at: number) => {
    const day = dayKey(new Date(at))
    if (day === dayKey(now)) return 'today'
    return day === dayKey(addDays(now, -1))
      ? 'yesterday'
      : `on ${shortDay(day)}`
  }
  // The button pressed goes away, so the focus goes to what is said instead.
  const say = (text: string) => {
    setSaid(text)
    status.current?.focus()
  }

  return (
    <div className="recently-deleted">
      <p className="card-note">
        {gone.length === 0
          ? `What you delete can be put back from here for ${KEPT_DAYS} days.`
          : `Each can be put back for ${KEPT_DAYS} days after it was deleted. This is only kept on this device.`}
      </p>
      <p ref={status} role="status" tabIndex={-1}>
        {said}
      </p>
      {gone.length > 0 && (
        <>
          <ul>
            {(all ? gone : gone.slice(0, FIRST)).map((x) => (
              <li key={x.entry.id}>
                <span>
                  {x.entry.title}
                  <small>
                    {whatItWas(x, data, clock)}, deleted {dayOf(x.at)}
                  </small>
                </span>
                <button
                  onClick={() => {
                    onPutBack(x)
                    say(`“${x.entry.title}” is back.`)
                  }}
                >
                  Put back
                  <span className="visually-hidden">: {x.entry.title}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="sync-actions">
            {gone.length > FIRST && !all && (
              <button onClick={() => setAll(true)}>
                Show all {gone.length}
              </button>
            )}
            <button
              onClick={() => {
                onEmpty()
                say('')
              }}
            >
              Delete all for good
            </button>
          </div>
        </>
      )}
    </div>
  )
}
