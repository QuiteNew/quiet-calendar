import { useState, type FormEvent } from 'react'
import { formatTime } from '../calendar/dates'
import { cleanServerUrl, needsServerUrl } from './api'
import {
  PHONE_SERVER_URL,
  canRunPhoneServer,
  newToken,
  type usePhoneServer,
} from './usePhoneServer'
import type { SyncStatus } from './useSync'

interface Props {
  status: SyncStatus
  pending: number
  serverUrl: string
  onConnect: (serverUrl: string, token: string) => void
  onDisconnect: () => void
  onSyncNow: () => void
  phoneServer: ReturnType<typeof usePhoneServer>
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
  phoneServer,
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
              {canRunPhoneServer && (
                <>
                  <p className="sync-or">
                    Or let this phone be the server, so your other devices on
                    the same Wi-Fi sync with it.
                  </p>
                  <button
                    type="button"
                    onClick={() => onConnect(PHONE_SERVER_URL, newToken())}
                  >
                    Use this phone as the server
                  </button>
                </>
              )}
            </form>
          ) : (
            <>
              {status.state === 'error' && (
                <p className="form-error" role="alert">
                  {status.message}
                </p>
              )}
              {phoneServer.on ? (
                <PhoneServerInfo phoneServer={phoneServer} />
              ) : (
                <p>
                  {status.state === 'ok'
                    ? `Last synced at ${formatTime(new Date(status.at))}${serverUrl ? ` with ${serverUrl}` : ''}.`
                    : status.state === 'syncing'
                      ? 'Syncing now.'
                      : 'Will try again in a moment.'}
                </p>
              )}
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

/** What other devices need to sync with this phone. */
function PhoneServerInfo({
  phoneServer,
}: {
  phoneServer: ReturnType<typeof usePhoneServer>
}) {
  const { status, token } = phoneServer
  if (!status) return <p>Starting the server on this phone…</p>
  if (!status.running) {
    return (
      <p className="form-error" role="alert">
        The server on this phone isn't running. {status.error ?? ''}
      </p>
    )
  }
  return (
    <>
      <p>
        This phone is the server. On your other devices, turn on sync and enter:
      </p>
      <dl className="phone-server">
        <dt>Server address</dt>
        {status.addresses.length > 0 ? (
          status.addresses.map((a) => (
            <dd key={a}>
              http://{a}:{status.port}
            </dd>
          ))
        ) : (
          <dd>Connect the phone to Wi-Fi to see it.</dd>
        )}
        <dt>Token</dt>
        <dd>{token}</dd>
      </dl>
    </>
  )
}
