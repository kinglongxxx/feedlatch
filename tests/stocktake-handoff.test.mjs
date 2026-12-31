// Run from the repository root with node --test tests/stocktake-handoff.test.mjs.
// All inputs are invented. The test only removes temporary directories that it created.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const runner = fileURLToPath(new URL('../skills/reconcile-stocktake/scripts/run.mjs', import.meta.url))

function lab(t) {
  const root = mkdtempSync(join(tmpdir(), 'handoff-test-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const file = (...parts) => join(root, ...parts)
  const book = 'SKU,Location,Expected\nW12,North,15\n'
  writeFileSync(file('books.csv'), book)
  function count(rows, creationTarget, ...extra) {
    const floor = 'SKU,Location,Counted\n' + rows + '\n'
    writeFileSync(file('floor.csv'), floor)
    const result = spawnSync(process.execPath, [
      runner, '--expected', 'books.csv', '--counted', 'floor.csv', '--out', creationTarget, ...extra
    ], { cwd: root, encoding: 'utf8', timeout: 8000 })
    assert.ifError(result.error)
    assert.equal(result.signal, null)
    assert.equal(readFileSync(file('books.csv'), 'utf8'), book)
    assert.equal(readFileSync(file('floor.csv'), 'utf8'), floor)
    return result
  }
  function read(out) {
    assert.deepEqual(readdirSync(file(out)).sort(), ['recount.csv', 'summary.json'])
    return {
      json: readFileSync(file(out, 'summary.json'), 'utf8'),
      csv: readFileSync(file(out, 'recount.csv'), 'utf8')
    }
  }
  return { file, count, read }
}

test('a refused retry can leave two valid but unrelated result files in place', t => {
  const { count, read } = lab(t)
  const first = count('W12,North,12', 'round-1')
  assert.equal(first.status, 2)
  const previous = read('round-1')
  const summary = JSON.parse(previous.json)
  assert.equal(summary.status, 'review')
  assert.equal(summary.compared, true)
  assert.equal(summary.reviewRows, 1)
  assert.equal(summary.locations[0].shortUnits, '3')
  assert.match(previous.csv, /"short","quantity_difference"/)

  // A corrected count is a different observation. Reusing the folder must fail.
  const refused = count('W12,North,15', 'round-1')
  assert.equal(refused.status, 3)
  assert.match(refused.stderr, /Output exists/)
  assert.equal(refused.stdout, '')
  assert.deepEqual(read('round-1'), previous)

  const retry = count('W12,North,15', 'round-2')
  assert.equal(retry.status, 0)
  const current = read('round-2')
  const fixed = JSON.parse(current.json)
  assert.equal(fixed.status, 'agrees')
  assert.equal(fixed.compared, true)
  assert.equal(fixed.counts.equalPairs, 1)
  assert.equal(fixed.reviewRows, 0)
  assert.equal(current.csv.trim().split('\n').length, 1)
  assert.deepEqual(read('round-1'), previous)
})

test('exit 3 with a new folder can mean diagnostics only or no output at all', t => {
  const { count, read, file } = lab(t)
  const duplicate = count('W12,North,12\nW12,North,12', 'dupes')
  assert.equal(duplicate.status, 3)
  const diagnostics = read('dupes')
  const stopped = JSON.parse(diagnostics.json)
  assert.equal(stopped.status, 'stopped')
  assert.equal(stopped.compared, false)
  assert.equal(stopped.counts, null)
  assert.equal(stopped.locations, null)
  assert.equal(stopped.duplicateRows, 1)
  assert.match(diagnostics.csv, /"duplicate","duplicate_pair"/)
  assert.doesNotMatch(diagnostics.csv, /"short"|"over"/)

  const badHeader = count('W12,North,15', 'unmapped', '--counted-qty', 'Absent')
  assert.equal(badHeader.status, 3)
  assert.equal(existsSync(file('unmapped')), false)
  assert.deepEqual(read('dupes'), diagnostics)
})

test('zero short units does not clear an uncounted shelf', t => {
  const { count, read } = lab(t)
  const blank = count('W12,North,', 'blank')
  assert.equal(blank.status, 2)
  const { csv, json } = read('blank')
  const summary = JSON.parse(json)
  assert.equal(summary.compared, true)
  assert.equal(summary.locations[0].shortUnits, '0')
  assert.equal(summary.locations[0].uncounted, 1)
  assert.equal(summary.counts.blankCountsWithExpectedRow, 1)
  assert.equal(summary.counts.equalPairs, 0)
  assert.match(csv, /"uncounted","blank_count"/)
})
