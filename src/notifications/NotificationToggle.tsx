import { useEffect, useState } from 'react'
import {
  isNativeApp,
  nativePermission,
  requestNativePermission,
} from './useNativeNotifications'

/** Browsers only show notifications for https pages (and localhost). */
const insecurePage = !isNativeApp && !window.isSecureContext
const supported =
  isNativeApp || (typeof Notification !== 'undefined' && !insecurePage)

type Permission = 'granted' | 'denied' | 'default'

/** Shows whether notifications are allowed, with a button to ask for them. */
export function NotificationToggle({
  onGranted,
}: {
  /** Called once permission is given, so alerts can be scheduled right away. */
  onGranted?: () => void
}) {
  const [permission, setPermission] = useState<Permission>(() =>
    isNativeApp ? 'default' : supported ? Notification.permission : 'denied',
  )

  // Android's answer arrives asynchronously.
  useEffect(() => {
    if (!isNativeApp) return
    nativePermission().then((allowed) =>
      setPermission(
        allowed === true ? 'granted' : allowed === false ? 'denied' : 'default',
      ),
    )
  }, [])

  async function ask() {
    const granted = isNativeApp
      ? await requestNativePermission()
      : (await Notification.requestPermission()) === 'granted'
    setPermission(granted ? 'granted' : 'denied')
    if (granted) onGranted?.()
  }

  if (!supported) {
    return (
      <span className="notif-status">
        {insecurePage
          ? 'Notifications need an https page'
          : "This browser can't show notifications"}
      </span>
    )
  }
  if (permission === 'granted') {
    return <span className="notif-status">Notifications are on</span>
  }
  if (permission === 'denied') {
    return (
      <span className="notif-status">
        Notifications are blocked in your {isNativeApp ? 'phone' : 'browser'}{' '}
        settings
      </span>
    )
  }
  return <button onClick={ask}>Turn on notifications</button>
}
