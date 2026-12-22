import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { givenFile } from './givenFile.ts'

test('a calendar file is found among what the app was started with', () => {
  const folder = mkdtempSync(join(tmpdir(), 'qc-given-'))
  try {
    writeFileSync(join(folder, 'My invite.ICS'), 'BEGIN')
    writeFileSync(join(folder, 'secret.txt'), 'no')
    mkdirSync(join(folder, 'folder.ics'))
    const find = (...args: string[]) => givenFile(args, folder)
    const full = join(folder, 'My invite.ICS')
    for (const path of [full, 'My invite.ICS']) {
      const given = find('app.exe', '--hidden', path)
      assert.equal(given?.name, 'My invite.ICS')
      assert.equal(Buffer.from(given!.bytes).toString(), 'BEGIN')
    }
    assert.equal(find('app.exe'), null)
    assert.equal(find('secret.txt', 'gone.ics', 'folder.ics', '--x.ics'), null)
  } finally {
    rmSync(folder, { recursive: true })
  }
})
