import { Icon } from '../Icon'
import { formatTime } from './dates'
import { entryMeta, type DayItem } from './day'
import { isRepeating } from './recurrence'

interface Props {
  item: DayItem
  /** Shown dimmed, for what has already happened. */
  done?: boolean
  /** Replaces the usual line under the title. */
  meta?: string
  onOpen: (item: DayItem) => void
}

/**
 * One entry in a list: its time on the left, a bar for a time block or an
 * icon for a reminder, then the title with a short line under it.
 */
export function AgendaRow({ item, done, meta, onOpen }: Props) {
  const line = meta ?? entryMeta(item)
  return (
    <li>
      <button
        className={done ? 'agenda-row done' : 'agenda-row'}
        onClick={() => onOpen(item)}
      >
        <span className="agenda-time">
          <span>{formatTime(item.at)}</span>
          {item.kind === 'block' && (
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
        </span>
      </button>
    </li>
  )
}
