import { useId } from 'react'
import type { HabitTrack } from '../calendar/types'

/** The middle of the ball in the drawing, and its size. */
const BALL = { x: 32, y: 32, r: 28 }
/** The inside of the glass: its rim, its bottom, and half its width at both. */
const GLASS = { top: 8, bottom: 57, atTop: 19, atBottom: 14 }

/** The outline of the glass, with its lower corners rounded. */
const GLASS_PATH = (() => {
  const { top, bottom, atTop, atBottom } = GLASS
  const [left, right] = [32 - atBottom, 32 + atBottom]
  return (
    `M${32 - atTop} ${top}L${left} ${bottom - 3}` +
    `Q${left + 0.4} ${bottom} ${left + 3.4} ${bottom}H${right - 3.4}` +
    `Q${right - 0.4} ${bottom} ${right} ${bottom - 3}L${32 + atTop} ${top}Z`
  )
})()

/**
 * How high it is filled for a `share` of 0 to 1, and half the width of the
 * surface there.
 */
function surface(as: 'ball' | 'glass', share: number) {
  if (as === 'ball') {
    const level = BALL.y + BALL.r - 2 * BALL.r * share
    const half = Math.sqrt(Math.max(0, BALL.r ** 2 - (level - BALL.y) ** 2))
    return { level, half }
  }
  // A full glass is filled to just under its rim.
  const level = GLASS.bottom - (GLASS.bottom - GLASS.top - 5) * share
  const up = (GLASS.bottom - level) / (GLASS.bottom - GLASS.top)
  const half = GLASS.atBottom + (GLASS.atTop - GLASS.atBottom) * up
  return { level, half }
}

/**
 * A ball or a glass filled up to `share` of it. Only a picture: the number
 * beside it says the same.
 */
export function HabitGauge({
  as,
  share,
}: {
  as: Exclude<HabitTrack['as'], 'bar'>
  share: number
}) {
  const id = useId()
  const full = Math.min(1, Math.max(0, share))
  const { level, half } = surface(as, full)
  const outline = (className?: string) =>
    as === 'ball' ? (
      <circle className={className} cx={BALL.x} cy={BALL.y} r={BALL.r} />
    ) : (
      <path className={className} d={GLASS_PATH} />
    )
  return (
    <svg className="habit-gauge" viewBox="0 0 64 64" aria-hidden="true">
      <clipPath id={id}>{outline()}</clipPath>
      {outline('gauge-back')}
      <g clipPath={`url(#${id})`}>
        <g
          className="gauge-fill"
          style={{ transform: `translateY(${level}px)` }}
        >
          <rect width="64" height="64" />
          {/* Seen from slightly above, so the surface is round. */}
          {full > 0 && full < 1 && (
            <ellipse className="gauge-surface" cx="32" rx={half} ry="2.6" />
          )}
        </g>
      </g>
      {/* Light on its upper left. */}
      <path
        className="gauge-shine"
        d={
          as === 'ball' ? 'M12.5 26A20.5 20.5 0 0 1 24 13.2' : 'M18.6 16l1.5 13'
        }
      />
      {outline('gauge-edge')}
    </svg>
  )
}
