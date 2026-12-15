import assert from 'node:assert/strict'
import {
  createDecipheriv,
  createECDH,
  hkdfSync,
  randomBytes,
} from 'node:crypto'
import { test } from 'node:test'
import { createVapidKeys, encryptPayload } from './push.ts'

/** Decrypts a push message the way the browser does (RFC 8291). */
function decryptAsBrowser(
  message: Buffer,
  browser: ReturnType<typeof createECDH>,
  auth: Buffer,
) {
  const salt = message.subarray(0, 16)
  const idLength = message[20]
  const serverKey = message.subarray(21, 21 + idLength)
  const body = message.subarray(21 + idLength)

  const shared = browser.computeSecret(serverKey)
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0'),
    browser.getPublicKey(),
    serverKey,
  ])
  const ikm = Buffer.from(hkdfSync('sha256', shared, auth, keyInfo, 32))
  const cek = Buffer.from(
    hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16),
  )
  const nonce = Buffer.from(
    hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12),
  )

  const decipher = createDecipheriv('aes-128-gcm', cek, nonce)
  decipher.setAuthTag(body.subarray(-16))
  const padded = Buffer.concat([
    decipher.update(body.subarray(0, -16)),
    decipher.final(),
  ])
  assert.equal(padded.at(-1), 2, 'the last record ends with the delimiter 2')
  return padded.subarray(0, -1).toString()
}

test('a browser can decrypt what the server sends', () => {
  const browser = createECDH('prime256v1')
  browser.generateKeys()
  const auth = randomBytes(16)
  const message = encryptPayload('{"title":"Tea"}', {
    endpoint: 'https://push.example.com/abc',
    p256dh: browser.getPublicKey('base64url'),
    auth: auth.toString('base64url'),
  })
  assert.equal(message.readUInt32BE(16), 4096)
  assert.equal(decryptAsBrowser(message, browser, auth), '{"title":"Tea"}')
})

test('the public key is an uncompressed P-256 point', () => {
  const { publicKey } = createVapidKeys()
  const raw = Buffer.from(publicKey, 'base64url')
  assert.equal(raw.length, 65)
  assert.equal(raw[0], 4)
})
