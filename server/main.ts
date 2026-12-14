import { createHash, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http'
import { dirname } from 'node:path'
import { createStaticHandler } from './static.ts'
import { openStore } from './store.ts'
import { parseSyncRequest } from './validate.ts'

const PORT = Number(process.env.PORT ?? 8787)
const TOKEN = process.env.QC_TOKEN ?? ''
const DB_PATH = process.env.QC_DB ?? 'data/quiet-calendar.db'
const MAX_BODY_BYTES = 1024 * 1024
const WEB_ROOT = process.env.QC_WEB_ROOT ?? 'dist'

if (TOKEN.length < 16) {
  console.error(
    'Set QC_TOKEN to a secret of at least 16 characters, for example in a .env file.',
  )
  process.exit(1)
}

mkdirSync(dirname(DB_PATH), { recursive: true })
const store = openStore(DB_PATH)
const serveWebApp = createStaticHandler(WEB_ROOT)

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

async function handleSync(req: IncomingMessage, res: ServerResponse) {
  if (!isAuthorized(req)) return send(res, 401, { error: 'Wrong token.' })

  let body: unknown
  try {
    body = await readJson(req)
  } catch (error) {
    return error instanceof RangeError
      ? send(res, 413, { error: 'Request is too large.' })
      : send(res, 400, { error: 'Body is not valid JSON.' })
  }

  const request = parseSyncRequest(body)
  if (typeof request === 'string') return send(res, 400, { error: request })

  store.apply(request.changes)
  send(res, 200, store.changesSince(request.since))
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
  if (pathname === '/api/health') return send(res, 200, { ok: true })
  if (pathname === '/api/sync') {
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' })
    handleSync(req, res).catch((error) => {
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

function shutDown() {
  server.close(() => {
    store.close()
    process.exit(0)
  })
}
process.on('SIGINT', shutDown)
process.on('SIGTERM', shutDown)
