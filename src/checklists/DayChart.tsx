import { useState, type PointerEvent } from 'react'
import { longDate } from './dayNames'

interface Bar {
  day: string
  amount: number
  /** What the bar looks like: done, missed, open or off. */
  look: string
}

/**
 * An amount for each day as a bar. Pointing at a day, or touching it, says
 * how much it was. It is hidden from screen readers, so the numbers beside it
 * have to say the same in short.
 */
export function DayChart({
  bars,
  most,
  line,
  say,
}: {
  bars: Bar[]
  /** The amount as high as the chart. */
  most: number
  /** A dashed line at an amount, with what is written at its end. */
  line?: { at: number; label: string }
  /** What pointing at a day says, after its date. */
  say: (bar: Bar) => string
}) {
  /** The day pointed at, by its place. */
  const [at, setAt] = useState<number | null>(null)
  const shown = at === null ? undefined : bars[at]

  function point(e: PointerEvent<HTMLDivElement>) {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    const i = Math.floor(((e.clientX - left) / width) * bars.length)
    setAt(Math.min(Math.max(i, 0), bars.length - 1))
  }

  return (
    <div className="habit-chart" aria-hidden>
      <div className="chart-plot">
        <div
          className="chart-bars"
          style={{ columnGap: bars.length > 30 ? 1 : 2 }}
          onPointerDown={point}
          onPointerMove={point}
          onPointerLeave={() => setAt(null)}
        >
          {bars.map((x, i) => (
            <span
              key={x.day}
              className={`chart-day ${x.look}`}
              data-at={i === at || undefined}
            >
              {x.amount > 0 && (
                <span style={{ height: `${(x.amount / most) * 100}%` }} />
              )}
            </span>
          ))}
        </div>
        {line && (
          <span
            className="chart-goal"
            style={{ bottom: `${(line.at / most) * 100}%` }}
          >
            <span>{line.label}</span>
          </span>
        )}
      </div>
      <div className="chart-foot">
        {shown ? (
          <span className="chart-said">
            {longDate(shown.day)}: {say(shown)}
          </span>
        ) : (
          <>
            <span>{longDate(bars[0].day)}</span>
            <span>Today</span>
          </>
        )}
      </div>
    </div>
  )
}
