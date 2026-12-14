import { useState, type FormEvent } from 'react'
import { formatTime } from '../calendar/dates'
import { cleanServerUrl, needsServerUrl } from './api'
import type { SyncStatus } from './useSync'

interface Props {
  status: SyncStatus
  pending: number
  serverUrl: string
  onConnect: (serverUrl: string, token: string) => void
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
  serverUrl,
  onConnect,
  onDisconnect,
  onSyncNow,
}: Props) {
  const [open, setOpen] = useState(false)
  const [token, setToken] = useState('')
  const [address, setAddress] = useState(serverUrl)
  const [error, setError] = useState('')

  function handleConnect(e: FormEvent) {
    e.preventDefault()
    const url = cleanServerUrl(address)
    if (url === null) return setError("That server address doesn't look right.")
    if (needsServerUrl && !url) return setError("Enter your server's address.")
    if (!token.trim()) return setError('Enter the token.')
    setError('')
    setAddress(url)
    onConnect(url, token.trim())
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
                Server address
                <input
                  type="text"
                  inputMode="url"
                  autoComplete="url"
                  placeholder={
                    needsServerUrl
                      ? 'https://calendar.example.com'
                      : "Leave empty to use this page's server"
                  }
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </label>
              <label>
                Token
                <input
                  type="password"
                  autoComplete="off"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </label>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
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
                  ? `Last synced at ${formatTime(new Date(status.at))}${serverUrl ? ` with ${serverUrl}` : ''}.`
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
