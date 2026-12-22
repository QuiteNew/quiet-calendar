import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readChoices, saveChoices } from './choices.ts'

test('choices are kept, and damaged ones fall back to the usual', () => {
  const folder = mkdtempSync(join(tmpdir(), 'qc-choices-'))
  const file = join(folder, 'choices.json')
  const usual = { keepRunning: true, toldAboutTray: false }
  try {
    assert.deepEqual(readChoices(file), usual)
    const mine = { keepRunning: false, toldAboutTray: true }
    saveChoices(file, mine)
    assert.deepEqual(readChoices(file), mine)
    for (const damaged of ['', '{"keepRunn', 'null', '5', '[]']) {
      writeFileSync(file, damaged)
      assert.deepEqual(readChoices(file), usual, damaged)
    }
  } finally {
    rmSync(folder, { recursive: true })
  }
})
