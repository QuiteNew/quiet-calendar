import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { APP_ORIGIN, contentPolicy, pageServer, syncAddress } from './page.ts'

test('the window gets the app and nothing outside its folder', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'qc-page-'))
  try {
    const root = join(folder, 'dist')
    mkdirSync(join(root, 'assets'), { recursive: true })
    writeFileSync(join(root, 'index.html'), '<script>go()</script>')
    writeFileSync(join(root, 'assets', 'app.js'), 'go')
    writeFileSync(join(folder, 'secret.txt'), 'secret')
    const answer = async (path: string) => {
      const res = await pageServer(root)(new Request(APP_ORIGIN + path))
      return [res.status, res.headers.get('Content-Type'), await res.text()]
    }
    const page = [200, 'text/html; charset=utf-8', '<script>go()</script>']
    assert.deepEqual(await answer('/'), page)
    assert.deepEqual(await answer('/week'), page)
    assert.deepEqual(await answer('/assets/app.js'), [
      200,
      'text/javascript; charset=utf-8',
      'go',
    ])
    for (const path of [
      '/../secret.txt',
      '/%2e%2e/secret.txt',
      '/..%2fsecret.txt',
      '/..%5csecret.txt',
      '/assets/..%2f..%2f..%2fsecret.txt',
      '/%zz',
    ]) {
      assert.notEqual((await answer(path))[2], 'secret', path)
    }
    const other = await pageServer(root)(new Request('app://other/'))
    assert.equal(other.status, 404)
  } finally {
    rmSync(folder, { recursive: true })
  }
})

test('only the script written into the page may run besides its files', () => {
  const policy = contentPolicy('<script>one()</script><script src="/a.js">')
  const hash = createHash('sha256').update('one()').digest('base64')
  assert.match(policy, /default-src 'self'/)
  assert.ok(policy.includes(`script-src 'self' 'sha256-${hash}';`), policy)
})

test('sync only goes to web servers', () => {
  assert.equal(
    syncAddress('http://192.168.1.20:8787'),
    'http://192.168.1.20:8787/api/sync',
  )
  for (const wrong of ['', 'file:///C:/x', 'app://calendar', 'home', null, 5]) {
    assert.equal(syncAddress(wrong), null, String(wrong))
  }
})
