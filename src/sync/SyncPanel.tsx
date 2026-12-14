import { useState, type FormEvent } from 'react'
import { formatTime } from '../calendar/dates'
import type { SyncStatus } from './useSync'

interface Props {
  status: SyncStatus
  pending: number
  onConnect: (token: string) => void
  onDisconnect: () => void
  onSyncNow: () => void
}

function summary(status: SyncStatus, pending: number) {
  switch (status.state) {
    case 'off':
      return 'Sync off'
    case 'syncing':
      return 'Syncing…'
    case 'error':
      return 'Sync problem'
    case 'ok':
      return pending > 0
        ? `${pending} change${pending === 1 ? '' : 's'} waiting`
        : `Synced ${formatTime(new Date(status.at))}`
  }
}

/** A toolbar button that opens the sync settings and shows how syncing is going. */
export function SyncPanel({
  status,
  pending,
  onConnect,
  onDisconnect,
  onSyncNow,
}: Props) {
  const [open, setOpen] = useState(false)
  const [token, setToken] = useState('')

  function handleConnect(e: FormEvent) {
    e.preventDefault()
    if (!token.trim()) return
    onConnect(token.trim())
    setToken('')
  }

  return (
    <div className="sync">
      <button
        className={
          status.state === 'error' ? 'sync-button problem' : 'sync-button'
        }
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {summary(status, pending)}
      </button>

      {open && (
        <div className="sync-panel">
          {status.state === 'off' ? (
            <form onSubmit={handleConnect}>
              <p>
                Sync keeps this calendar the same on all your devices through
                your own Quiet Calendar server. Enter the token the server was
                started with.
              </p>
              <label>
                Token
                <input
                  type="password"
                  autoComplete="off"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </label>
              <button type="submit">Connect</button>
            </form>
          ) : (
            <>
              {status.state === 'error' && (
                <p className="form-error" role="alert">
                  {status.message}
                </p>
              )}
              <p>
                {status.state === 'ok'
                  ? `Last synced at ${formatTime(new Date(status.at))}.`
                  : status.state === 'syncing'
                    ? 'Syncing now.'
                    : 'Will try again in a moment.'}
              </p>
              <div className="sync-actions">
                <button onClick={onSyncNow}>Sync now</button>
                <button
                  onClick={() => {
                    onDisconnect()
                    setOpen(false)
                  }}
                >
                  Turn off sync
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
