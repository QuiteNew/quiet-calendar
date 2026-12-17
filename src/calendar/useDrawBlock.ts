import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { swallowNextClick } from './useBlockDrag'

/** How far the pointer has to move before a press becomes a drawn range. */
const DRAW_START_PX = 4

/** Drawn ranges start and end on the quarter hour. */
const QUARTER = 15

/** The range being drawn on a day, in minutes since its midnight. */
export interface Draft {
  day: number
  from: number
  to: number
}

/**
 * Lets the mouse or a pen draw a new time block by dragging down (or up) an
 * empty part of a day in the week grid. While drawing, `draft` says which
 * range is covered; letting go calls `onDraw` with its start and end, Escape
 * drops it. A press that doesn't move is left to the click that follows.
 * Fingers are left alone, since dragging the grid with one scrolls it.
 */
export function useDrawBlock(
  hourPx: number,
  onDraw: (start: Date, end: Date) => void,
) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])

  const startDraw = (e: PointerEvent<HTMLElement>, day: Date) => {
    if (e.pointerType === 'touch' || e.button !== 0) return
    if (e.target !== e.currentTarget) return
    // Keeps a pen from also swiping to another week.
    e.stopPropagation()

    const column = e.currentTarget
    const minutesAt = (y: number) => {
      const top = column.getBoundingClientRect().top
      return Math.min(Math.max(((y - top) / hourPx) * 60, 0), 24 * 60)
    }
    const pointer = e.pointerId
    const pressY = e.clientY
    const pressed = Math.floor(minutesAt(pressY) / QUARTER) * QUARTER
    let drawing = false
    let range: Draft | null = null

    const onPointerMove = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== pointer) return
      if (!drawing && Math.abs(ev.clientY - pressY) < DRAW_START_PX) return
      drawing = true
      // At least a quarter hour, from the quarter pressed to the one reached.
      const reached = Math.round(minutesAt(ev.clientY) / QUARTER) * QUARTER
      const from = Math.min(pressed, reached)
      const to = Math.max(pressed + (reached > pressed ? 0 : QUARTER), reached)
      range = { day: day.getTime(), from, to: Math.max(to, from + QUARTER) }
      setDraft(range)
    }

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !drawing) return
      ev.preventDefault()
      range = null
      setDraft(null)
    }

    const onPointerUp = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== pointer) return
      cleanUp()
      if (!drawing) return
      setDraft(null)
      swallowNextClick()
      if (ev.type === 'pointerup' && range) {
        const at = (minutes: number) => {
          const d = new Date(day)
          d.setMinutes(minutes)
          return d
        }
        onDraw(at(range.from), at(range.to))
      }
    }

    const cleanUp = () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('keydown', onKeyDown)
      stop.current = null
    }
    stop.current?.()
    stop.current = cleanUp
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
    window.addEventListener('keydown', onKeyDown)
  }

  return { draft, startDraw }
}
