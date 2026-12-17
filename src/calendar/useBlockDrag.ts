import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from 'react'
import { addDays } from './dates'
import type { TimeBlock } from './types'

/** How far the pointer has to move before a press on a block becomes a drag. */
const DRAG_START_PX = 4

/** Dragged blocks land on the quarter hour. */
const SNAP_MINUTES = 15

/** Where a block being dragged would land if it were let go now. */
export interface DragPreview {
  id: string
  start: string
  end: string
}

/**
 * Lets the mouse or a pen drag time blocks in the week grid to another time,
 * and on larger screens to another day. `grid` holds the day columns, marked
 * with the `day-column` class. While a block is dragged `preview` says where
 * it would land; letting go calls `onMove` with the new times, Escape puts it
 * back. A press that doesn't move still opens the block as a click.
 */
export function useBlockDrag(
  grid: RefObject<HTMLElement | null>,
  hourPx: number,
  onMove: (block: TimeBlock, start: Date, end: Date) => void,
) {
  const [preview, setPreview] = useState<DragPreview | null>(null)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])

  const startDrag = (e: PointerEvent, block: TimeBlock) => {
    if (e.pointerType === 'touch' || e.button !== 0 || !grid.current) return
    // Keeps a pen drag from also counting as a swipe to another week.
    e.stopPropagation()

    const columns = [...grid.current.querySelectorAll('.day-column')]
    // The day column under a point, and how far down that day it is.
    const pointAt = (x: number, y: number) => {
      const rects = columns.map((c) => c.getBoundingClientRect())
      const i = rects.findIndex((r) => x < r.right)
      const day = i === -1 ? rects.length - 1 : i
      return { day, minutes: ((y - rects[day].top) / hourPx) * 60 }
    }

    const pointer = e.pointerId
    const pressX = e.clientX
    const pressY = e.clientY
    const from = pointAt(pressX, pressY)
    const length = Date.parse(block.end) - Date.parse(block.start)
    let dragging = false
    let cancelled = false
    let landing: { start: Date; end: Date } | null = null

    const onPointerMove = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== pointer || cancelled) return
      const moved = Math.hypot(ev.clientX - pressX, ev.clientY - pressY)
      if (!dragging && moved < DRAG_START_PX) return
      dragging = true
      const to = pointAt(ev.clientX, ev.clientY)
      const start = addDays(new Date(block.start), to.day - from.day)
      const minutes = start.getMinutes() + to.minutes - from.minutes
      start.setMinutes(Math.round(minutes / SNAP_MINUTES) * SNAP_MINUTES, 0, 0)
      const end = new Date(start.getTime() + length)
      landing = { start, end }
      setPreview({
        id: block.id,
        start: start.toISOString(),
        end: end.toISOString(),
      })
    }

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !dragging) return
      ev.preventDefault()
      cancelled = true
      landing = null
      setPreview(null)
    }

    const onPointerUp = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== pointer) return
      cleanUp()
      if (!dragging) return
      setPreview(null)
      // The click that ends a drag isn't meant to open the block.
      const swallow = (click: MouseEvent) => click.stopPropagation()
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() =>
        window.removeEventListener('click', swallow, { capture: true }),
      )
      if (ev.type === 'pointerup' && landing) {
        if (landing.start.getTime() !== Date.parse(block.start)) {
          onMove(block, landing.start, landing.end)
        }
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

  return { preview, startDrag }
}
