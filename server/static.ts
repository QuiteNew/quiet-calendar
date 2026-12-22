import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
}

export const typeOf = (file: string) =>
  TYPES[extname(file)] ?? 'application/octet-stream'

/**
 * The file in `base` for a page's `pathname`: index.html when it isn't one,
 * or null when it can't be read or lies outside the folder.
 */
export async function findFile(
  base: string,
  pathname: string,
): Promise<string | null> {
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  const file = resolve(base, '.' + normalize(decoded))
  if (file !== base && !file.startsWith(base + sep)) return null
  const info = await stat(file).catch(() => null)
  return info?.isFile() ? file : join(base, 'index.html')
}

/**
 * Serves the built web app from `root` (the dist folder). Paths that aren't a
 * file get index.html. Returns null when there is no build to serve.
 */
export function createStaticHandler(root: string) {
  const base = resolve(root)
  if (!existsSync(join(base, 'index.html'))) return null

  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end()
      return
    }
    const { pathname } = new URL(req.url ?? '/', 'http://localhost')
    const file = await findFile(base, pathname)
    if (!file) {
      res.writeHead(404).end()
      return
    }

    const body = await readFile(file)
    res.writeHead(200, {
      'Content-Type': typeOf(file),
      // Built files have a hash in their name, so they can be kept forever.
      'Cache-Control': file.includes(`${sep}assets${sep}`)
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    })
    res.end(req.method === 'HEAD' ? undefined : body)
  }
}
