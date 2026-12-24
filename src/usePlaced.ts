import { useLayoutEffect, type RefObject } from 'react'

/** Room kept between a panel and the edge of the screen. */
const EDGE = 8

/** Puts `panel` under `control`, or above it when there is more room there. */
function placeBeside(control: HTMLElement, panel: HTMLElement) {
  const by = control.getBoundingClientRect()
  // The part of the page that is seen, without an on-screen keyboard.
  const seen = window.visualViewport
  const height = seen?.height ?? window.innerHeight
  const width = seen?.width ?? window.innerWidth
  const below = height - by.bottom - EDGE
  const above = by.top - EDGE
  panel.style.maxHeight = ''
  const up = panel.offsetHeight + 4 > below && above > below
  panel.style.maxHeight = `${Math.max(120, (up ? above : below) - 4)}px`
  const tall = panel.offsetHeight
  const top = up ? by.top - tall - 4 : by.bottom + 4
  const left = Math.min(by.left, width - panel.offsetWidth - EDGE)
  panel.style.top = `${Math.max(EDGE, Math.min(top, height - tall - EDGE))}px`
  panel.style.left = `${Math.max(EDGE, left)}px`
  // Hidden by its style until it has its place.
  panel.style.visibility = 'visible'
}

/** Keeps an open panel beside the control it belongs to, also in a scroll. */
export function usePlaced(
  open: boolean,
  control: RefObject<HTMLElement | null>,
  panel: RefObject<HTMLElement | null>,
) {
  useLayoutEffect(() => {
    if (!open) return
    const box = panel.current
    const place = (e?: Event) => {
      // Its own list scrolling moves nothing.
      if (e?.target instanceof Node && box?.contains(e.target)) return
      if (control.current && box) placeBeside(control.current, box)
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    window.visualViewport?.addEventListener('resize', place)
    return () => {
      box?.style.removeProperty('visibility')
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('resize', place)
    }
  }, [open, control, panel])
}
