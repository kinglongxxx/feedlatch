import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { createHash } from 'node:crypto'
import { build } from './build.mjs'

const source = new URL(process.env.FEEDLATCH_SOURCE || '../', import.meta.url)
const { compare, issuesCSV } = await import(new URL('engine.mjs', source))
const fixture = name => readFile(new URL('fixtures/' + name + '.csv', source), 'utf8')
const artifact = await readFile(new URL('feedlatch-supplier-check.json', import.meta.url), 'utf8')
const graph = JSON.parse(artifact)
const select = type => graph.nodes.find(n => n.type === 'n8n-nodes-base.' + type)
const parameters = Object.fromEntries(select('set').parameters.assignments.assignments.map(a => [a.name, a.value]))
const script = select('code').parameters.jsCode
const run = async (overrides = {}) => {
  const values = { ...parameters, ...overrides }
  const input = { all: () => [{ json: values }] }
  const rows = await runInNewContext('(async () => {\n' + script + '\n})()', { TextEncoder, Buffer, $input: input }, { timeout: 5000 })
  assert.equal(rows.length, 1)
  return rows[0].json
}
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

test('template rebuilds exactly and contains only manual, local built-in nodes', async () => {
  assert.equal(JSON.stringify(await build(source), null, 2) + '\n', artifact)
  assert.equal(graph.active, false)
  assert.equal(graph.settings.saveManualExecutions, false)
  assert.deepEqual(graph.nodes.map(n => n.type.slice(15)), [
    'manualTrigger', 'set', 'code', 'if', 'convertToFile', 'convertToFile', 'convertToFile', 'stickyNote', 'stickyNote',
  ])
  assert.equal(new Set(graph.nodes.map(n => n.id)).size, graph.nodes.length)
  assert.doesNotMatch(artifact, /"pinData"|"credentials"|"webhookId"|https?:\/\/|\bfetch\(|\brequire\(|\bprocess\.|\$env\b/)
  const route = select('if').parameters.conditions.conditions[0]
  assert.equal(route.leftValue, '={{ $json.status }}')
  assert.equal(route.rightValue, 'clear')
  assert.equal(route.operator.operation, 'equals')
  assert.deepEqual(graph.connections['All checks clear?'].main.map(branch => branch.map(link => link.node)),
    [['Clear report JSON'], ['Inspection report JSON','Issues CSV']])
})

for (const [scenario, name, status, total] of [
  ['files', 'incoming', 'hold', 6], ['corrected', 'approved-update', 'clear', 0],
  ['new', 'new-item', 'review', 1], ['repeated', 'stale', 'hold', 1],
  ['invalid', 'invalid-rows', 'hold', 5], ['empty', 'header-only', 'hold', 11],
]) {
  test(scenario + ' matches the browser engine and its CSV output', async () => {
    const expected = compare(await fixture('baseline'), await fixture(name))
    const row = await run({ scenario })
    assert.equal(row.status, status)
    assert.equal(row.totalIssues, total)
    const json = Buffer.from(row.reportBase64, 'base64')
    const csv = Buffer.from(row.issuesBase64, 'base64')
    assert.deepEqual(JSON.parse(json.toString('utf8')), {
      ...expected, scenario, pricePct: 25, dropPct: 20, priceChecked: true, omittedIssues: 0,
    })
    assert.equal(csv.toString('utf8'), issuesCSV(expected))
    if (scenario === 'files') {
      assert.equal(sha(json), 'ca9fa8847925eeb515482655db50c1d0e913e4f5508617aed2b2d7f7ab7471e9')
      assert.equal(sha(csv), 'fcfd905964e814587e28146fed79d3742788a1ff020f8431931de27ffe7e4547')
    }
  })
}

test('bad mappings, malformed rows and unrecognized scenarios stop execution', async () => {
  await assert.rejects(run({ skuColumn: 'Missing' }), /sku column/)
  await assert.rejects(run({ incomingCsv: 'SKU,Qty,Price\n001,3' }), /Expected 3/)
  await assert.rejects(run({ scenario: 'unknown' }), /Choose files/)
})

test('custom stock-only headers preserve SKU strings and neutralize formula prefixes', async () => {
  const row = await run({
    skuColumn: 'Code', quantityColumn: 'Stock', priceColumn: '',
    approvedCsv: 'Code;Stock\n001;9\n=1+1;2', incomingCsv: 'Code;Stock\n001;0\n=1+1;0',
  })
  assert.equal(row.zeroed,2)
  const csv = Buffer.from(row.issuesBase64,'base64').toString('utf8')
  assert.match(csv, /"001"/)
  assert.match(csv, /"'=1\+1"/)
})
