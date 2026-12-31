import { hueOf } from '../colours'
import { Icon } from '../Icon'
import { RewardLine } from '../streaks/RewardLine'
import type { RewardsNow } from '../streaks/rewards'
import { formatTime } from './dates'
import { entryMeta, isAllDay, type DayItem } from './day'
import { isRepeating } from './recurrence'

interface Props {
  item: DayItem
  /** Shown dimmed, for what has already happened. */
  done?: boolean
  /** Replaces the time on the left. */
  when?: string
  /** Replaces the usual line under the title. */
  meta?: string
  /** For a time block that keeps a streak: its tick for the day. */
  tick?: {
    done: boolean
    run: number
    rewards: RewardsNow
    onToggle: () => void
  }
  onOpen: (item: DayItem) => void
}

/**
 * One entry in a list: its time on the left, a bar for a time block or an
 * icon for a reminder, then the title with a short line under it.
 */
export function AgendaRow({ item, done, when, meta, tick, onOpen }: Props) {
  const line = [
    meta ?? entryMeta(item),
    ...(tick && tick.run > 1 ? [`${tick.run} in a row`] : []),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <li className={tick && 'agenda-ticked'} data-hue={hueOf(item.entry)}>
      <button
        className={done ? 'agenda-row done' : 'agenda-row'}
        onClick={() => onOpen(item)}
      >
        <span className="agenda-time">
          <span>
            {when ?? (isAllDay(item) ? 'All day' : formatTime(item.at))}
          </span>
          {item.kind === 'block' && !item.entry.allDay && !when && (
            <>
              <span className="visually-hidden"> to </span>
              <span className="agenda-dash" aria-hidden />
              <span>{formatTime(item.end)}</span>
            </>
          )}
        </span>
        <span className="agenda-mark" data-kind={item.kind} aria-hidden>
          {item.kind === 'reminder' && (
            <Icon name={isRepeating(item.entry) ? 'repeat' : 'bell'} />
          )}
        </span>
        <span className="agenda-text">
          <span className="agenda-title">{item.entry.title}</span>
          {line && <span className="agenda-meta">{line}</span>}
          {tick && <RewardLine rewards={tick.rewards} run={tick.run} />}
        </span>
      </button>
      {tick && (
        <label className="check">
          <input
            type="checkbox"
            checked={tick.done}
            onChange={tick.onToggle}
            aria-label={`Done: ${item.entry.title}`}
          />
          <span className="check-box">
            <Icon name="check" />
          </span>
        </label>
      )}
    </li>
  )
}
