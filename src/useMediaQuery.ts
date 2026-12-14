import { useSyncExternalStore } from 'react'

/** Whether a CSS media query matches right now, updated when it changes. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
  )
}

/** The width below which the app switches to its phone layout. */
export const PHONE_QUERY = '(max-width: 640px)'
