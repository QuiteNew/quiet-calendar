import { useState } from 'react'
import { formatTime } from '../calendar/dates'
import { Icon } from '../Icon'
import { effortLabel } from './effort'
import type { Move } from './lighter'

interface Props {
  /** What doesn't fit today's energy, each with a later day for it. */
  moves: Move[]
  onMove: (moves: Move[]) => void
}

/**
 * What today's energy isn't enough for, to move to later days in one go. The
 * ones that don't say what they take, such as an appointment, are only moved
 * when ticked.
 */
export function TooMuch({ moves, onMove }: Props) {
  /** Ticked or unticked here, by id. The rest go by whether they say. */
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const isPicked = ({ item: { entry } }: Move) =>
    picked[entry.id] ?? effortLabel(entry.effort) !== ''
  const going = moves.filter(isPicked)
  return (
    <details
      className="too-much"
      open={moves.some((x) => effortLabel(x.item.entry.effort) !== '')}
    >
      <summary>
        {moves.length === 1
          ? 'One thing may be too much today'
          : `${moves.length} things may be too much today`}
      </summary>
      <ul>
        {moves.map((move) => {
          const { entry, at } = move.item
          const takes = effortLabel(entry.effort)
          return (
            <li key={entry.id}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={isPicked(move)}
                  onChange={(e) =>
                    setPicked({ ...picked, [entry.id]: e.target.checked })
                  }
                />
                <span className="check-box" aria-hidden>
                  <Icon name="check" />
                </span>
                <span className="too-much-text">
                  <span className="check-title">{entry.title}</span>
                  <span className="too-much-meta">
                    {formatTime(at)}, {takes || 'doesn’t say what it takes'}
                  </span>
                </span>
              </label>
              <span className="too-much-day">
                {isPicked(move)
                  ? `to ${move.at.toLocaleDateString(undefined, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })}`
                  : 'stays today'}
              </span>
            </li>
          )
        })}
      </ul>
      <button disabled={going.length === 0} onClick={() => onMove(going)}>
        {going.length === 0
          ? 'Tick what to move'
          : going.length === 1
            ? 'Move 1 to a later day'
            : `Move ${going.length} to later days`}
      </button>
    </details>
  )
}
