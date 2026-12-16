import { Icon } from '../Icon'
import { useNow } from '../useNow'
import { addDays, formatTime } from './dates'
import { formatDuration, isAhead, itemsOn, type DayItem } from './day'
import { isRepeating } from './recurrence'
import type { Reminder, TimeBlock } from './types'

interface Props {
  reminders: Reminder[]
  blocks: TimeBlock[]
  onEditReminder: (r: Reminder) => void
  onEditBlock: (b: TimeBlock) => void
}

const minutesBetween = (from: Date, to: Date) =>
  (to.getTime() - from.getTime()) / 60_000

/**
 * Today at a glance: what is on now or next, the rest of the day, and
 * tomorrow. What has already happened is folded away at the bottom.
 */
export function TodayView({
  reminders,
  blocks,
  onEditReminder,
  onEditBlock,
}: Props) {
  const now = useNow()
  const today = itemsOn(now, reminders, blocks)
  const tomorrow = itemsOn(addDays(now, 1), reminders, blocks)
  const ahead = today.filter((x) => isAhead(x, now))
  const earlier = today.filter((x) => !isAhead(x, now))

  const current = ahead.find(
    (x): x is Extract<DayItem, { kind: 'block' }> =>
      x.kind === 'block' && x.at <= now,
  )
  const next = ahead.find((x) => x.at > now)

  const open = (item: DayItem) =>
    item.kind === 'block' ? onEditBlock(item.entry) : onEditReminder(item.entry)

  function row(item: DayItem) {
    const done = !isAhead(item, now)
    return (
      <li key={`${item.kind}-${item.entry.id}`}>
        <button
          className={done ? 'agenda-row done' : 'agenda-row'}
          onClick={() => open(item)}
        >
          <span className="agenda-time">
            {formatTime(item.at)}
            {item.kind === 'block' && <small>{formatTime(item.end)}</small>}
          </span>
          <span className="agenda-mark" data-kind={item.kind} aria-hidden>
            {item.kind === 'reminder' && (
              <Icon name={isRepeating(item.entry) ? 'repeat' : 'bell'} />
            )}
          </span>
          <span className="agenda-text">
            <span className="agenda-title">{item.entry.title}</span>
            {meta(item) && <span className="agenda-meta">{meta(item)}</span>}
          </span>
        </button>
      </li>
    )
  }

  return (
    <div className="today">
      <section className="up-next" aria-label="Now and next">
        {current ? (
          <>
            <p className="up-next-label">Now</p>
            <p className="up-next-title">{current.entry.title}</p>
            <p className="up-next-meta">
              Until {formatTime(current.end)},{' '}
              {formatDuration(minutesBetween(now, current.end))} left
            </p>
          </>
        ) : next ? (
          <>
            <p className="up-next-label">Next</p>
            <p className="up-next-title">{next.entry.title}</p>
            <p className="up-next-meta">
              {formatTime(next.at)}, in{' '}
              {formatDuration(minutesBetween(now, next.at))}
            </p>
          </>
        ) : (
          <>
            <p className="up-next-label">Nothing else today</p>
            <p className="up-next-meta">
              {tomorrow.length > 0
                ? `Tomorrow starts with ${tomorrow[0].entry.title} at ${formatTime(tomorrow[0].at)}.`
                : 'Tomorrow is clear too.'}
            </p>
          </>
        )}
        {current && next && (
          <p className="up-next-then">
            Then {next.entry.title} at {formatTime(next.at)}
          </p>
        )}
      </section>

      {ahead.length > 0 && (
        <section>
          <h2 className="section-title">Rest of today</h2>
          <ul className="agenda">{ahead.map(row)}</ul>
        </section>
      )}

      {tomorrow.length > 0 && (
        <section>
          <h2 className="section-title">
            Tomorrow,{' '}
            {addDays(now, 1).toLocaleDateString(undefined, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </h2>
          <ul className="agenda">{tomorrow.map(row)}</ul>
        </section>
      )}

      {earlier.length > 0 && (
        <details className="earlier">
          <summary>Earlier today ({earlier.length})</summary>
          <ul className="agenda">{earlier.map(row)}</ul>
        </details>
      )}
    </div>
  )
}

/** The small line under a title: how long a block runs, or a repeat. */
function meta(item: DayItem): string {
  if (item.kind === 'block') {
    const alert = item.entry.alertMinutesBefore
    const length = formatDuration(minutesBetween(item.at, item.end))
    return alert == null ? length : `${length}, alert ${alert} min before`
  }
  if (isRepeating(item.entry)) return 'Repeats weekly'
  return item.entry.description ?? ''
}
