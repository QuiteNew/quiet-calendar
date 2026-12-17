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

/**
 * A finger has to rest on a block this long to pick it up. Moving further
 * than TOUCH_SLOP_PX before that is a scroll or a swipe instead.
 */
const LONG_PRESS_MS = 400
const TOUCH_SLOP_PX = 8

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
 * Lets time blocks in the week grid be dragged to another time, and on larger
 * screens to another day, or their bottom edge dragged to change when they
 * end. The mouse and pens drag straight away, a finger after a long press, so
 * that scrolling and swiping still work over blocks. `grid` holds the day
 * columns, marked with the `day-column` class. While a block is dragged
 * `preview` says where it would land; letting go calls `onChange` with the new
 * times, Escape puts it back. A press that doesn't move still opens the block
 * as a click.
 */
export function useBlockDrag(
  grid: RefObject<HTMLElement | null>,
  hourPx: number,
  onChange: (block: TimeBlock, start: Date, end: Date) => void,
) {
  const [preview, setPreview] = useState<DragPreview | null>(null)
  const pressed = useRef<{ pointer: number; cleanUp: () => void } | null>(null)
  useEffect(() => () => pressed.current?.cleanUp(), [])

  const startDrag = (
    e: PointerEvent,
    block: TimeBlock,
    part: DragPart = 'block',
  ) => {
    const touch = e.pointerType === 'touch'
    if (!grid.current || (!touch && e.button !== 0)) return
    // The bottom edge sits inside the block, which sees the same press next.
    if (pressed.current?.pointer === e.pointerId) return
    // Keeps a pen drag from also counting as a swipe to another week.
    if (!touch) e.stopPropagation()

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
      const to = addDays(new Date(start), days)
      to.setMinutes(snap(to.getMinutes() + minutes), 0, 0)
      return { start: to, end: new Date(to.getTime() + end - start) }
    }

    let dragging = false
    let cancelled = false
    let landing: { start: Date; end: Date } | null = null

    // A finger picks the block up where it is once it has rested long enough.
    const holding = touch
      ? setTimeout(() => {
          dragging = true
          setPreview({ id: block.id, start: block.start, end: block.end })
        }, LONG_PRESS_MS)
      : undefined

    const onPointerMove = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== pointer || cancelled) return
      const moved = Math.hypot(ev.clientX - pressX, ev.clientY - pressY)
      if (touch && !dragging) {
        if (moved > TOUCH_SLOP_PX) cleanUp()
        return
      }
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

    // Once a finger holds a block, it moves the block rather than the page,
    // and no menu opens for the long press.
    const onTouchMove = (ev: TouchEvent) => {
      if (dragging) ev.preventDefault()
    }
    const onContextMenu = (ev: Event) => ev.preventDefault()

    const onPointerUp = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== pointer) return
      cleanUp()
      if (!dragging) return
      // Nor does letting go of a block count as a swipe.
      ev.stopPropagation()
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
      clearTimeout(holding)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp, true)
      window.removeEventListener('pointercancel', onPointerUp, true)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('contextmenu', onContextMenu)
      pressed.current = null
    }
    // Listening on the window lets the drag go on when the block is drawn in
    // another day's column. Letting go is caught before React sees it, so it
    // can be kept from the swipe handler.
    pressed.current?.cleanUp()
    pressed.current = { pointer, cleanUp }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp, true)
    window.addEventListener('pointercancel', onPointerUp, true)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('contextmenu', onContextMenu)
  }

  return { preview, startDrag }
}
