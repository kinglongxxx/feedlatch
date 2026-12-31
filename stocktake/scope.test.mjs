import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspectFile, reconcile } from './reconcile.ts'
import { reconcileWindow } from '../trading-window/window.mjs'

const read = file => readFileSync(new URL('./scope/' + file + '.csv', import.meta.url), 'utf8')
function compare(file, observed = read('returned')) {
  const r = reconcile(inspectFile(read(file), 'expected', 'base.csv'),
                      inspectFile(observed, 'counted', 'floor.csv'))
  assert.equal(r.compared, true)
  return r
}
const findings = r => Object.fromEntries(r.exceptions.map(row => [row.sku, row.finding]))

test('only assigned positions belong in the denominator', () => {
  const batch = compare('assigned')
  assert.equal(batch.equal, 1)
  assert.deepEqual(findings(batch), {
    B: 'explicit_zero', C: 'blank_count', E: 'quantity_difference', F: 'missing_count_row'
  })
  assert.equal(batch.totals.uncounted, 2)
  assert.deepEqual([batch.locations[0].short, batch.locations[0].over], [3n, 2n])
  const tooWide = compare('all')
  assert.equal(tooWide.totals.uncounted, 3)
  assert.equal(findings(tooWide).D, 'missing_count_row')
})

test('retain unexpected counts for review even if the assignment excluded them', () => {
  const withExtra = compare('assigned', read('returned').trimEnd() + '\nD,W1-B01,7\n')
  assert.equal(withExtra.totals.unknown, 1)
  assert.equal(withExtra.exceptions.find(x => x.sku === 'D').bucket, 'unknown')
})

test('substituting book stock for a blank creates a match without a count', () => {
  const copied = compare('assigned', read('returned').replace('C,W1-B01,\n','C,W1-B01,4\n'))
  assert.equal(copied.equal, 2)
  assert.equal(copied.totals.uncounted, 1)
  assert.equal(findings(copied).C, undefined)
})

const at = hhmm => '2026-12-31T' + hhmm
const sale = time => ({id:'OUT-1', at: at(time), delta:-2})
const itemA = moves => reconcileWindow({
  opening:10, counted:10, closing:8, start:at('09:00'), countAt:at('11:00'),
  end:at('12:00'), moves
})

test('a later shipment explains the two-unit gap at noon', () => {
  const a = itemA([sale('11:20')])
  assert.equal(a.ok, true)
  assert.deepEqual([a.expectedAtCount, a.projectedClosing, a.expectedClosing], [10,8,8])
  assert.deepEqual([a.countVariance, a.bookVariance, a.closingDifference], [0,0,0])
  const incomplete = itemA([])
  assert.deepEqual([incomplete.countVariance, incomplete.bookVariance, incomplete.closingDifference],[0,-2,2])
})

test('an earlier shipment and a shipment at the count minute require different review', () => {
  const before = itemA([sale('10:20')])
  assert.deepEqual([before.countVariance, before.bookVariance, before.closingDifference],[2,0,2])
  const uncertain = itemA([sale('11:00')])
  assert.equal(uncertain.ok, false)
  assert.equal(uncertain.errors[0].code,'boundary_minute')
})
