import { useId } from 'react'
import type { HabitTrack } from '../calendar/types'

/** The middle of the ball in the drawing, and its size. */
const BALL = { x: 32, y: 32, r: 28 }
/** The inside of the glass: its rim, its bottom, and half its width at both. */
const GLASS = { top: 8, bottom: 57, atTop: 19, atBottom: 14 }

/** The ring's size, and how far it is around. */
const RING = 25
const AROUND = 2 * Math.PI * RING

const STAR =
  'M12 3.4l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.8l-5.2 2.8 1-5.9L3.5 9.6l5.9-.8z'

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
  as: Extract<HabitTrack['as'], 'ball' | 'glass'>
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

/** A ring that closes with `share` of it, around the number itself. */
export function HabitRing({
  share,
  amount,
}: {
  share: number
  amount?: number
}) {
  const full = Math.min(1, Math.max(0, share))
  return (
    <svg className="habit-gauge" viewBox="0 0 64 64" aria-hidden="true">
      <circle className="ring-back" cx="32" cy="32" r={RING} />
      <circle
        className="ring-fill"
        cx="32"
        cy="32"
        r={RING}
        strokeDasharray={AROUND}
        strokeDashoffset={AROUND * (1 - full)}
        // Its round ends would show as a dot on an empty ring.
        opacity={full > 0 ? 1 : 0}
        transform="rotate(-90 32 32)"
      />
      {amount !== undefined && (
        <text
          className="ring-amount"
          x="32"
          y="32"
          style={{ fontSize: amount < 100 ? 19 : amount < 1000 ? 15 : 12 }}
        >
          {amount}
        </text>
      )}
    </svg>
  )
}

/** A row of stars, the first `amount` of them filled. */
export function HabitStars({
  goal,
  amount,
  onPick,
}: {
  goal: number
  amount: number
  /** Called with the star pressed, counted from 1. */
  onPick?: (star: number) => void
}) {
  return (
    <span className="habit-stars" aria-hidden="true">
      {Array.from({ length: goal }, (_, i) => (
        <svg
          key={i}
          viewBox="0 0 24 24"
          className={i < amount ? 'star filled' : 'star'}
          onClick={onPick && (() => onPick(i + 1))}
        >
          <path d={STAR} />
        </svg>
      ))}
    </span>
  )
}
