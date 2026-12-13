import { useState } from 'react'

const supported = typeof Notification !== 'undefined'

/** Shows whether notifications are allowed, with a button to ask for them. */
export function NotificationToggle() {
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    supported ? Notification.permission : 'denied',
  )

  if (!supported) {
    return (
      <span className="notif-status">
        This browser can't show notifications
      </span>
    )
  }
  if (permission === 'granted') {
    return <span className="notif-status">🔔 Notifications on</span>
  }
  if (permission === 'denied') {
    return (
      <span className="notif-status">
        Notifications are blocked in your browser settings
      </span>
    )
  }
  return (
    <button
      onClick={async () =>
        setPermission(await Notification.requestPermission())
      }
    >
      Turn on notifications
    </button>
  )
}
