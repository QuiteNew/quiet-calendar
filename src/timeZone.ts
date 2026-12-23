import { useEffect, useEffectEvent, useState } from 'react'
import { deviceZone, type Clock } from './calendar/timeZones'
import { readLocally, saveLocally } from './localSave'
import { keepNativeCopy } from './nativeCopy'

/** Whether entries keep their time on the clock when the time zone changes. */
export const TIME_ZONE_KEY = 'quiet-calendar:time-zone'
/** The zone the device was in when entries started to note theirs. */
export const HOME_ZONE_KEY = 'quiet-calendar:home-zone'

export type OnTravel = 'keep' | 'move'

/** Keeping the time is what an alarm clock does, so it is the usual one. */
export const savedOnTravel = (): OnTravel =>
  readLocally(TIME_ZONE_KEY) === 'move' ? 'move' : 'keep'

export function chooseOnTravel(choice: OnTravel): void {
  saveLocally(TIME_ZONE_KEY, choice)
  keepNativeCopy(TIME_ZONE_KEY, choice)
}

/** Notes the zone this device is in, the first time the app starts with it. */
export function noteHomeZone(): void {
  if (readLocally(HOME_ZONE_KEY)) return
  const zone = deviceZone()
  saveLocally(HOME_ZONE_KEY, zone)
  keepNativeCopy(HOME_ZONE_KEY, zone)
}

export const currentClock = (): Clock => ({
  zone: deviceZone(),
  keep: savedOnTravel() === 'keep',
  home: readLocally(HOME_ZONE_KEY) ?? deviceZone(),
})

/** How often to look whether the device's time zone changed. */
const LOOK_EVERY_MS = 10_000

/**
 * The clock entries go by, following the device's time zone and the setting
 * while the app is open. Calls `onZone` after the zone changed. `refresh`
 * looks at once, after the setting was changed here.
 */
export function useClock(onZone: () => void) {
  const [clock, setClock] = useState(currentClock)
  const zoneChanged = useEffectEvent(onZone)
  const look = useEffectEvent(() => {
    const now = currentClock()
    if (now.zone !== clock.zone) zoneChanged()
    if (
      now.zone !== clock.zone ||
      now.keep !== clock.keep ||
      now.home !== clock.home
    ) {
      setClock(now)
    }
  })
  useEffect(() => {
    const onLook = () => look()
    const timer = setInterval(onLook, LOOK_EVERY_MS)
    document.addEventListener('visibilitychange', onLook)
    window.addEventListener('focus', onLook)
    // The setting changed in another tab.
    window.addEventListener('storage', onLook)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onLook)
      window.removeEventListener('focus', onLook)
      window.removeEventListener('storage', onLook)
    }
  }, [])
  return { clock, refresh: () => setClock(currentClock()) }
}
