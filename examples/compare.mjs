// Run from any directory with Node.js 20+. This example only reads synthetic data.
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { compare, inspect, issuesCSV } from '../engine.mjs'

const fixture = name => readFile(new URL('../fixtures/' + name, import.meta.url), 'utf8')
const baseline = await fixture('baseline.csv')
const { rows, mapping } = inspect(baseline)
console.log('Baseline', rows, 'items', mapping)

const risky = compare(baseline, await fixture('incoming.csv'))
assert.equal(risky.status, 'hold')
assert.equal(risky.totalIssues, 6)
console.log('\nincoming.csv', risky.status.toUpperCase(), risky.totalIssues, 'issues')
console.table(risky.issues.map(({ code, sku, before, after }) => ({ code, sku, before, after })))
assert.equal(inspect(issuesCSV(risky)).rows, 6)

for (const [file, expected] of [
  ['approved-update.csv', 'clear'],
  ['new-item.csv', 'review'],
  ['stale.csv', 'hold'],
  ['invalid-rows.csv', 'hold'],
  ['header-only.csv', 'hold']
]) {
  const report = compare(baseline, await fixture(file))
  assert.equal(report.status, expected)
  console.log(file, report.status.toUpperCase(), report.totalIssues, 'issues')
}
