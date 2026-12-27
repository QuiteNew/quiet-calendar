import { Icon } from '../Icon'
import type { DayChecks } from '../calendar/types'
import { leftFromBefore, topOn } from './top'

/** The three things that matter most today, written down and ticked off. */
export function TopThree({
  checks,
  day,
  onText,
  onToggle,
  onBringOver,
}: {
  checks: DayChecks[]
  /** Today, as a local date (2026-12-18). */
  day: string
  onText: (place: string, text: string) => void
  onToggle: (place: string) => void
  /** Puts what yesterday left undone on today. */
  onBringOver: (texts: string[]) => void
}) {
  const left = leftFromBefore(checks, day)
  return (
    <section className="top-three" aria-labelledby="top-three">
      <h2 id="top-three">Top 3</h2>
      <ol>
        {topOn(checks, day).map((item) => (
          <li key={item.id}>
            <label className="check">
              <input
                type="checkbox"
                checked={item.done}
                disabled={!item.text}
                onChange={() => onToggle(item.id)}
                aria-label={`Done: ${item.text || item.hint}`}
              />
              <span className="check-box">
                <Icon name="check" />
              </span>
            </label>
            <input
              className={item.done ? 'top-text done' : 'top-text'}
              value={item.text}
              placeholder={item.hint}
              aria-label={item.hint}
              maxLength={200}
              onChange={(e) => onText(item.id, e.target.value)}
              onBlur={() => {
                const text = item.text.trim()
                if (text !== item.text) onText(item.id, text)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.currentTarget.blur()
                }
              }}
            />
          </li>
        ))}
      </ol>
      {left.length > 0 && (
        <div className="top-left">
          <p>Not done yesterday: {left.join(', ')}</p>
          <button onClick={() => onBringOver(left)}>Bring over</button>
        </div>
      )}
    </section>
  )
}
