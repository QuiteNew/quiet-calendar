import { Capacitor, registerPlugin } from '@capacitor/core'
import { useEffect, useState } from 'react'

interface PhoneServerStatus {
  running: boolean
  port: number
  /** The phone's addresses on the local network. */
  addresses: string[]
  error?: string | null
}

interface PhoneServerPlugin {
  start(options: { token: string }): Promise<PhoneServerStatus>
  stop(): Promise<void>
  status(): Promise<PhoneServerStatus>
}

/** The sync server inside the Android app (android/.../server). */
const PhoneServer = registerPlugin<PhoneServerPlugin>('PhoneServer')

export const canRunPhoneServer = Capacitor.isNativePlatform()

/** Where the phone's own app reaches the server running beside it. */
export const PHONE_SERVER_URL = 'http://127.0.0.1:8787'

/** A random token of 24 characters for a new phone server. */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
}

/**
 * Runs the phone's sync server whenever this app syncs with it, and stops it
 * when sync is turned off or pointed elsewhere. Starting it again on every
 * launch brings it back after the phone restarts.
 */
export function usePhoneServer(serverUrl: string, token: string) {
  const on = canRunPhoneServer && serverUrl === PHONE_SERVER_URL && !!token
  const [status, setStatus] = useState<PhoneServerStatus | null>(null)

  useEffect(() => {
    if (!canRunPhoneServer) return
    if (!on) {
      PhoneServer.stop().catch(() => {})
      return
    }
    let cancelled = false
    PhoneServer.start({ token })
      // The service takes a moment to open its port.
      .then(() => new Promise((r) => setTimeout(r, 1000)))
      .then(() => PhoneServer.status())
      .then((s) => {
        if (!cancelled) setStatus(s)
      })
      .catch((error) =>
        setStatus({
          running: false,
          port: 8787,
          addresses: [],
          error: String(error?.message ?? error),
        }),
      )
    return () => {
      cancelled = true
    }
  }, [on, token])

  return { on, status: on ? status : null, token }
}
