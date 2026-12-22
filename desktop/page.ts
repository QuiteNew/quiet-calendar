import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { findFile, typeOf } from '../server/static.ts'

/** The app's own address. Its data is kept under it, so it never changes. */
export const APP_ORIGIN = 'app://calendar'

/**
 * What the page may load: only the app's own files, and the one script
 * written into index.html, allowed by its hash.
 */
export function contentPolicy(html: string): string {
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    ([, code]) =>
      `'sha256-${createHash('sha256').update(code).digest('base64')}'`,
  )
  return [
    "default-src 'self'",
    ["script-src 'self'", ...inline].join(' '),
    // React sets sizes and places of entries as style attributes.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-src 'none'",
  ].join('; ')
}

/** Answers the window's requests for the app's files in `root`. */
export function pageServer(root: string) {
  const base = resolve(root)
  return async (request: Request): Promise<Response> => {
    const { origin, host, protocol, pathname } = new URL(request.url)
    const own = origin === APP_ORIGIN || `${protocol}//${host}` === APP_ORIGIN
    const file = own ? await findFile(base, pathname) : null
    const body = file && (await readFile(file).catch(() => null))
    if (!file || !body) return new Response('Not found', { status: 404 })
    const type = typeOf(file)
    const headers: Record<string, string> = {
      'Content-Type': type,
      'X-Content-Type-Options': 'nosniff',
    }
    if (type.startsWith('text/html')) {
      headers['Content-Security-Policy'] = contentPolicy(body.toString('utf8'))
    }
    return new Response(new Uint8Array(body), { headers })
  }
}

/** The address a sync request goes to, or null if it isn't a web server's. */
export function syncAddress(serverUrl: unknown): string | null {
  if (typeof serverUrl !== 'string') return null
  try {
    const { protocol } = new URL(serverUrl)
    if (protocol !== 'http:' && protocol !== 'https:') return null
    return `${serverUrl}/api/sync`
  } catch {
    return null
  }
}
