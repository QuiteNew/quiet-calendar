import { Capacitor } from '@capacitor/core'
import { useEffect, useMemo, useState } from 'react'
import type { CalendarData } from './calendar/types'
import { desktop } from './desktop'

/** Whether the browser has promised to keep the app's data, if it says. */
type Kept = 'yes' | 'no' | 'refused' | 'unknown'

const megabytes = new Intl.NumberFormat(undefined, {
  style: 'unit',
  unit: 'megabyte',
  maximumFractionDigits: 1,
})

/** "about 2.4 MB", or "less than 0.1 MB". */
function sizeOf(characters: number): string {
  const mb = characters / 1_000_000
  return mb < 0.1
    ? `less than ${megabytes.format(0.1)}`
    : `about ${megabytes.format(mb)}`
}

/** An installed app's storage is its own and isn't cleared to make room. */
const native = Capacitor.isNativePlatform() || !!desktop
const canAsk =
  !native && typeof navigator !== 'undefined' && !!navigator.storage?.persist

/**
 * How much room the calendar takes here, and whether the browser keeps it
 * when the device runs low on space, with a way to ask it to.
 */
export function StorageSettings({ data }: { data: CalendarData }) {
  const size = useMemo(() => JSON.stringify(data).length, [data])
  const [kept, setKept] = useState<Kept>('unknown')

  useEffect(() => {
    if (!canAsk) return
    navigator.storage
      .persisted()
      .then((yes) => setKept(yes ? 'yes' : 'no'))
      .catch(() => {})
  }, [])

  async function ask() {
    const yes = await navigator.storage.persist().catch(() => false)
    setKept(yes ? 'yes' : 'refused')
  }

  return (
    <div className="storage-settings">
      <p>The calendar takes {sizeOf(size)} on this device.</p>
      {native && <p>It is kept in the app's own storage.</p>}
      {kept === 'yes' && (
        <p>The browser keeps it even when the device runs low on space.</p>
      )}
      {(kept === 'no' || kept === 'refused') && (
        <>
          <p>
            When the device runs low on space, the browser may clear it to make
            room. Asking the browser to keep it prevents that; a backup or sync
            keeps a copy elsewhere as well.
          </p>
          {kept === 'refused' && (
            <p role="status">
              The browser said no. It tends to agree once the app is installed
              or allowed to send notifications.
            </p>
          )}
          <div className="sync-actions">
            <button onClick={ask}>Ask the browser to keep it</button>
          </div>
        </>
      )}
    </div>
  )
}
