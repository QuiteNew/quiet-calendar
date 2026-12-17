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

/** Dragged blocks land on the quarter hour, and are never shorter. */
const SNAP_MINUTES = 15
const snap = (minutes: number) =>
  Math.round(minutes / SNAP_MINUTES) * SNAP_MINUTES

/** Dragging the middle of a block moves it, dragging its bottom edge resizes it. */
export type DragPart = 'block' | 'end'

/** Where a block being dragged would land if it were let go now. */
export interface DragPreview {
  id: string
  start: string
  end: string
}

/**
 * Lets the mouse or a pen drag time blocks in the week grid to another time,
 * and on larger screens to another day, or drag their bottom edge to change
 * when they end. `grid` holds the day columns, marked with the `day-column`
 * class. While a block is dragged `preview` says where it would land; letting
 * go calls `onChange` with the new times, Escape puts it back. A press that
 * doesn't move still opens the block as a click.
 */
export function useBlockDrag(
  grid: RefObject<HTMLElement | null>,
  hourPx: number,
  onChange: (block: TimeBlock, start: Date, end: Date) => void,
) {
  const [preview, setPreview] = useState<DragPreview | null>(null)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])

  const startDrag = (
    e: PointerEvent,
    block: TimeBlock,
    part: DragPart = 'block',
  ) => {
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
    const start = Date.parse(block.start)
    const end = Date.parse(block.end)

    // Where the block lands when the pointer is `days` and `minutes` away
    // from where it was pressed.
    const land = (days: number, minutes: number) => {
      if (part === 'end') {
        const to = new Date(end)
        to.setMinutes(snap(to.getMinutes() + minutes), 0, 0)
        const shortest = start + SNAP_MINUTES * 60_000
        return {
          start: new Date(start),
          end: new Date(Math.max(to.getTime(), shortest)),
        }
      }
      const from = addDays(new Date(start), days)
      from.setMinutes(snap(from.getMinutes() + minutes), 0, 0)
      return { start: from, end: new Date(from.getTime() + end - start) }
    }

    let dragging = false
    let cancelled = false
    let landing: { start: Date; end: Date } | null = null

    const onPointerMove = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== pointer || cancelled) return
      const moved = Math.hypot(ev.clientX - pressX, ev.clientY - pressY)
      if (!dragging && moved < DRAG_START_PX) return
      dragging = true
      const to = pointAt(ev.clientX, ev.clientY)
      landing = land(to.day - from.day, to.minutes - from.minutes)
      setPreview({
        id: block.id,
        start: landing.start.toISOString(),
        end: landing.end.toISOString(),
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
        if (
          landing.start.getTime() !== start ||
          landing.end.getTime() !== end
        ) {
          onChange(block, landing.start, landing.end)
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
