import { Icon } from './Icon'

/**
 * Says that the latest changes couldn't be saved on this device, which
 * happens when its storage is full, and how to keep them.
 */
export function SaveWarning({
  onOpenSettings,
}: {
  onOpenSettings: () => void
}) {
  return (
    <div className="save-warning" role="alert">
      <p>
        <Icon name="warning" />
        <strong>Your latest changes aren't saved on this device.</strong> Its
        storage is most likely full. They stay while the app is open: export a
        backup or turn on sync in Settings to keep them.
      </p>
      <button onClick={onOpenSettings}>Open Settings</button>
    </div>
  )
}
