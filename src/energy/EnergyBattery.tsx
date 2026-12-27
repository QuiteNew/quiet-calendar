import { useEffect, useRef, useState } from 'react'
import { ENERGY_STEP, LEAST_ENERGY, powerOf, type Power } from './energy'

const SAYS: Record<Power, string> = {
  low: 'Low. Small things, then rest.',
  half: 'Half. The big things can wait.',
  full: 'Full enough for everything.',
}

interface Props {
  /** The energy set for today, if it was. */
  level?: number
  onChange: (level: number | undefined) => void
}

/**
 * Today's energy as a battery to drag. It is a range input underneath, so the
 * arrow keys and screen readers work too.
 */
export function EnergyBattery({ level, onChange }: Props) {
  /** Where it is while being dragged. It is saved once let go. */
  const [dragged, setDragged] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const shown = dragged ?? level
  const power = shown === undefined ? undefined : powerOf(shown)

  // React's onChange is called at every step; the browser's own change event
  // comes once, when the battery is let go or a key was pressed.
  useEffect(() => {
    const el = input.current!
    const save = () => {
      setDragged(null)
      onChange(Math.max(LEAST_ENERGY, Number(el.value)))
    }
    el.addEventListener('change', save)
    return () => el.removeEventListener('change', save)
  }, [onChange])

  return (
    <section className="energy" aria-labelledby="energy-title">
      <div className="energy-said">
        <h2 id="energy-title">
          {shown === undefined ? (
            'Energy today'
          ) : (
            <>
              <span className="visually-hidden">Energy today: </span>
              <span className="energy-level">{shown}</span>%
            </>
          )}
        </h2>
        <p>{power ? SAYS[power] : 'Drag the battery to how you feel.'}</p>
      </div>
      <div className="battery" data-power={power}>
        <span
          className="battery-fill"
          style={{ width: `${shown ?? 0}%` }}
          aria-hidden
        />
        <input
          ref={input}
          type="range"
          min="0"
          max="100"
          step={ENERGY_STEP}
          value={shown ?? 0}
          onChange={(e) =>
            setDragged(Math.max(LEAST_ENERGY, Number(e.target.value)))
          }
          aria-label="Energy today"
          aria-valuetext={
            power ? `${shown}%. ${SAYS[power]}` : 'Not set for today'
          }
        />
      </div>
      {level !== undefined && (
        <button
          className="energy-clear"
          onClick={() => {
            onChange(undefined)
            // The button goes away with the level.
            input.current?.focus()
          }}
        >
          Clear
        </button>
      )}
    </section>
  )
}
