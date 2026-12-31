import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readChoices, saveChoices } from './choices.ts'

test('choices are kept, and damaged ones fall back to the usual', () => {
  const folder = mkdtempSync(join(tmpdir(), 'qc-choices-'))
  const file = join(folder, 'choices.json')
  const usual = { keepRunning: true, toldAboutTray: false, dailyCopy: true }
  try {
    assert.deepEqual(readChoices(file), usual)
    const mine = { keepRunning: false, toldAboutTray: true, dailyCopy: false }
    saveChoices(file, mine)
    assert.deepEqual(readChoices(file), mine)
    // Saved by a version from before there were copies.
    writeFileSync(file, '{"keepRunning":false,"toldAboutTray":true}')
    assert.deepEqual(readChoices(file), { ...mine, dailyCopy: true })
    for (const damaged of ['', '{"keepRunn', 'null', '5', '[]']) {
      writeFileSync(file, damaged)
      assert.deepEqual(readChoices(file), usual, damaged)
    }
  } finally {
    rmSync(folder, { recursive: true })
  }
})
