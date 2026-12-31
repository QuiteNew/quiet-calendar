import { createHash, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http'
import { dirname } from 'node:path'
import { pushDueAlerts } from './alerts.ts'
import { canSnooze } from '../src/notifications/snooze.ts'
import { noteHabit, snoozeAlert, subscriberOf } from './note.ts'
import { createVapidKeys, sendPush, type VapidKeys } from './push.ts'
import { createStaticHandler } from './static.ts'
import { openStore } from './store.ts'
import { parsePushSubscription, parseSyncRequest } from './validate.ts'

const PORT = Number(process.env.PORT ?? 8787)
const TOKEN = process.env.QC_TOKEN ?? ''
const DB_PATH = process.env.QC_DB ?? 'data/quiet-calendar.db'
const MAX_BODY_BYTES = 1024 * 1024
const WEB_ROOT = process.env.QC_WEB_ROOT ?? 'dist'
const PUSH_CONTACT = process.env.QC_PUSH_CONTACT || undefined
const PUSH_CHECK_EVERY_MS = 15_000

if (TOKEN.length < 16) {
  console.error(
    'Set QC_TOKEN to a secret of at least 16 characters, for example in a .env file.',
  )
  process.exit(1)
}

mkdirSync(dirname(DB_PATH), { recursive: true })
const store = openStore(DB_PATH)
const serveWebApp = createStaticHandler(WEB_ROOT)

/** Made on the first start and kept, since browsers subscribe with them. */
function loadVapidKeys(): VapidKeys {
  const saved = store.getSetting('vapid')
  if (saved) return JSON.parse(saved)
  const keys = createVapidKeys()
  store.setSetting('vapid', JSON.stringify(keys))
  return keys
}
const vapidKeys = loadVapidKeys()

const digest = (s: string) => createHash('sha256').update(s).digest()
const tokenDigest = digest(TOKEN)

function isAuthorized(req: IncomingMessage) {
  const header = req.headers.authorization ?? ''
  const given = header.startsWith('Bearer ') ? header.slice(7) : ''
  return timingSafeEqual(digest(given), tokenDigest)
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new RangeError('Body too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

type Handler = (body: unknown, res: ServerResponse) => void

/** Wraps a POST route that needs the token and a JSON body. */
function authorizedPost(handle: Handler) {
  const post = jsonPost(handle)
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method === 'POST' && !isAuthorized(req)) {
      return send(res, 401, { error: 'Wrong token.' })
    }
    return post(req, res)
  }
}

/** Wraps a POST route with a JSON body. */
function jsonPost(handle: Handler) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' })

    let body: unknown
    try {
      body = await readJson(req)
    } catch (error) {
      return error instanceof RangeError
        ? send(res, 413, { error: 'Request is too large.' })
        : send(res, 400, { error: 'Body is not valid JSON.' })
    }
    handle(body, res)
  }
}

const routes: Record<
  string,
  (req: IncomingMessage, res: ServerResponse) => Promise<void> | void
> = {
  '/api/health': (_req, res) => send(res, 200, { ok: true }),

  '/api/sync': authorizedPost((body, res) => {
    const request = parseSyncRequest(body)
    if (typeof request === 'string') return send(res, 400, { error: request })
    // Before the changes are saved, which moves the database on.
    const server = store.identify(request.since)
    store.apply(request.changes)
    send(res, 200, { ...store.changesSince(request.since), server })
  }),

  // The public key browsers need to subscribe to push from this server.
  '/api/push/key': (_req, res) =>
    send(res, 200, { publicKey: vapidKeys.publicKey }),

  '/api/push/subscribe': authorizedPost((body, res) => {
    const subscription = parsePushSubscription(body)
    if (typeof subscription === 'string') {
      return send(res, 400, { error: subscription })
    }
    store.addSubscription(subscription)
    send(res, 200, { ok: true })
  }),

  '/api/push/unsubscribe': authorizedPost((body, res) => {
    const { endpoint } = (body ?? {}) as Record<string, unknown>
    if (typeof endpoint !== 'string') {
      return send(res, 400, { error: '"endpoint" is missing.' })
    }
    store.removeSubscription(endpoint)
    send(res, 200, { ok: true })
  }),

  // The buttons on a pushed reminder, pressed while no page is open.
  '/api/push/note': jsonPost((body, res) => {
    const browser = subscriberOf(store, body)
    if (!browser) return send(res, 401, { error: 'Not a subscribed browser.' })
    const { habit, snooze } = body as Record<string, unknown>
    const now = Date.now()
    const noted = snooze
      ? snoozeAlert(store, snooze, browser.clock?.zone, now)
      : noteHabit(store, habit, now)
    send(res, noted ? 200 : 404, noted ? { ok: true } : { error: 'Not there.' })
  }),
}

/**
 * The Android app loads its pages from the phone, so its calls to the API come
 * from another origin. Any origin may call it: the token travels in a header,
 * not a cookie, so a page without the token gets nothing.
 */
function allowOtherOrigins(res: ServerResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
  res.setHeader('Access-Control-Max-Age', '86400')
}

const server = createServer((req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost')

  if (pathname.startsWith('/api/')) {
    allowOtherOrigins(res)
    if (req.method === 'OPTIONS') return res.writeHead(204).end()
  }
  const route = Object.hasOwn(routes, pathname) ? routes[pathname] : undefined
  if (route) {
    Promise.resolve(route(req, res)).catch((error) => {
      console.error(error)
      send(res, 500, { error: 'Something went wrong on the server.' })
    })
    return
  }
  if (pathname.startsWith('/api/') || !serveWebApp) {
    return send(res, 404, { error: 'Not found.' })
  }
  serveWebApp(req, res).catch((error) => {
    console.error(error)
    send(res, 500, { error: 'Something went wrong on the server.' })
  })
})

server.listen(PORT, () => {
  console.log(`Quiet Calendar sync server on http://localhost:${PORT}`)
  if (!serveWebApp) {
    console.log(
      `No web app found in ${WEB_ROOT}. Run npm run build to serve it here.`,
    )
  }
})

/** Looks for due alerts every few seconds and pushes them to subscribed browsers. */
let pushTimer: NodeJS.Timeout
async function checkAlerts() {
  try {
    await pushDueAlerts(store, Date.now(), (subscription, alert) =>
      sendPush(
        subscription,
        JSON.stringify({
          title: alert.title,
          body: alert.body,
          tag: alert.key,
          habit: alert.habit,
          line: alert.line,
          snooze: canSnooze(alert.key),
        }),
        vapidKeys,
        PUSH_CONTACT,
      ),
    )
  } catch (error) {
    console.error(error)
  }
  pushTimer = setTimeout(checkAlerts, PUSH_CHECK_EVERY_MS)
}
checkAlerts()

function shutDown() {
  clearTimeout(pushTimer)
  server.close(() => {
    store.close()
    process.exit(0)
  })
}
process.on('SIGINT', shutDown)
process.on('SIGTERM', shutDown)
