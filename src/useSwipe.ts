import { useRef, useState, type PointerEvent } from 'react'

/** How far a finger has to travel sideways before it counts as a swipe. */
const MIN_SWIPE_PX = 60

/**
 * Pointer handlers that turn a sideways swipe into a step: `onSwipe(1)` for a
 * swipe to the left, which brings in what comes next, and `onSwipe(-1)` for a
 * swipe to the right. Only fingers and pens swipe, and a drag that is more up
 * and down than sideways is left to scrolling. The element also needs
 * `touch-action: pan-y` so the browser doesn't take sideways drags itself.
 */
export function useSwipe(onSwipe: (by: 1 | -1) => void) {
  const start = useRef<{ id: number; x: number; y: number } | null>(null)
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return
      start.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    },
    onPointerUp: (e: PointerEvent) => {
      const from = start.current
      start.current = null
      if (from?.id !== e.pointerId) return
      const dx = e.clientX - from.x
      const dy = e.clientY - from.y
      if (Math.abs(dx) < MIN_SWIPE_PX || Math.abs(dx) < 2 * Math.abs(dy)) return
      onSwipe(dx < 0 ? 1 : -1)
    },
    onPointerCancel: () => {
      start.current = null
    },
  }
}

export type SlideDirection = 'next' | 'prev'

/**
 * Which way the view moved when `position` (a date's time, say) last
 * changed: 'next' for later, 'prev' for earlier. Nothing until it first
 * changes, so a view doesn't slide in when it opens.
 */
export function useSlideDirection(
  position: number,
): SlideDirection | undefined {
  const [last, setLast] = useState<{
    position: number
    direction?: SlideDirection
  }>({ position })
  if (last.position === position) return last.direction
  const direction = position > last.position ? 'next' : 'prev'
  setLast({ position, direction })
  return direction
}
