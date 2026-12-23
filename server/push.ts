import {
  createECDH,
  createPrivateKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign,
  createCipheriv,
  type webcrypto,
} from 'node:crypto'
import type { Clock } from '../src/calendar/timeZones.ts'

/**
 * Web Push, written against RFC 8291 (encryption) and RFC 8292 (VAPID) with
 * nothing but node:crypto. The browser hands out an endpoint at its push
 * service; the server posts an encrypted message there and the push service
 * wakes the browser, which decrypts it. The push service never sees the text.
 */

/** Where to send a push, as the browser's PushSubscription gives it. */
export interface PushSubscriptionData {
  endpoint: string
  /** The browser's public key, base64url. */
  p256dh: string
  /** The browser's auth secret, base64url. */
  auth: string
  /** The clock of the device, which its alerts go by. */
  clock?: Clock
}

export interface VapidKeys {
  /** The server's public key, base64url, as the browser needs it. */
  publicKey: string
  privateJwk: webcrypto.JsonWebKey
}

const b64url = (data: Buffer | Uint8Array) =>
  Buffer.from(data).toString('base64url')

/** A new key pair that identifies this server to push services. */
export function createVapidKeys(): VapidKeys {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk = privateKey.export({ format: 'jwk' })
  const publicKey = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(jwk.x!, 'base64url'),
    Buffer.from(jwk.y!, 'base64url'),
  ])
  return { publicKey: b64url(publicKey), privateJwk: jwk }
}

/**
 * The Authorization header that proves the push came from this server.
 * `contact` is a mailto: or https: address the push service can reach the
 * server's owner at; some services, such as Apple's, insist on one.
 */
function vapidHeader(endpoint: string, keys: VapidKeys, contact?: string) {
  const header = b64url(
    Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })),
  )
  const claims = b64url(
    Buffer.from(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
        ...(contact ? { sub: contact } : {}),
      }),
    ),
  )
  const key = createPrivateKey({ key: keys.privateJwk, format: 'jwk' })
  const signature = sign('sha256', Buffer.from(`${header}.${claims}`), {
    key,
    dsaEncoding: 'ieee-p1363',
  })
  return `vapid t=${header}.${claims}.${b64url(signature)}, k=${keys.publicKey}`
}

/** Encrypts `payload` for one browser, in the aes128gcm format. */
export function encryptPayload(
  payload: string,
  subscription: PushSubscriptionData,
  salt: Buffer = randomBytes(16),
): Buffer {
  const browserKey = Buffer.from(subscription.p256dh, 'base64url')
  const authSecret = Buffer.from(subscription.auth, 'base64url')

  // A fresh key pair for every message; its public half travels in the header.
  const ecdh = createECDH('prime256v1')
  const serverKey = ecdh.generateKeys()
  const shared = ecdh.computeSecret(browserKey)

  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0'),
    browserKey,
    serverKey,
  ])
  const ikm = Buffer.from(hkdfSync('sha256', shared, authSecret, keyInfo, 32))
  const cek = Buffer.from(
    hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16),
  )
  const nonce = Buffer.from(
    hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12),
  )

  // One record: the text, then the delimiter 2 that marks the last record.
  const cipher = createCipheriv('aes-128-gcm', cek, nonce)
  const body = Buffer.concat([
    cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag(),
  ])

  const recordSize = Buffer.alloc(4)
  recordSize.writeUInt32BE(4096)
  return Buffer.concat([
    salt,
    recordSize,
    Buffer.from([serverKey.length]),
    serverKey,
    body,
  ])
}

/**
 * Sends `payload` to one browser. Returns false when the push service says
 * the subscription is gone, so it can be forgotten.
 */
export async function sendPush(
  subscription: PushSubscriptionData,
  payload: string,
  keys: VapidKeys,
  contact?: string,
): Promise<boolean> {
  const res = await fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: vapidHeader(subscription.endpoint, keys, contact),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      // Keep it for an hour if the device is offline; later it is stale.
      TTL: '3600',
      Urgency: 'high',
    },
    body: encryptPayload(payload, subscription),
  })
  if (res.status === 404 || res.status === 410) return false
  if (!res.ok) {
    throw new Error(`Push service answered ${res.status}: ${await res.text()}`)
  }
  return true
}
