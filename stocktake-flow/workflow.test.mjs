import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { build, stem } from './build.mjs'
import { parse } from './reconcile.mjs'

const read = path => readFile(new URL(path, import.meta.url), 'utf8')
const fixture = name => read('fixtures/' + name + '.csv')
const source = await read(stem + '.json')
const workflow = JSON.parse(source)
const nodes = workflow.nodes
const node = name => nodes.find(item => item.name === name)
const values = node('Enter both CSVs').parameters.assignments.assignments
const defaults = Object.fromEntries(values.map(field => [field.name, field.value]))
const script = node('Reconcile by location').parameters.jsCode
const run = (options = {}, items = [{ json: { ...defaults, ...options } }]) => {
  const output = runInNewContext('(function(){\n' + script + '\n})()', { $input: { all: () => items }, Buffer }, { timeout: 5000 })
  assert.equal(output.length, 1)
  const { summaryBase64, reviewBase64, ...summary } = output[0].json
  const report = Buffer.from(summaryBase64,'base64').toString('utf8')
  const csv = Buffer.from(reviewBase64,'base64').toString('utf8')
  const document = JSON.parse(report)
  const { locations, ...contents } = document
  assert.deepEqual(contents, JSON.parse(JSON.stringify(summary)))
  assert.ok(csv.startsWith('\ufeff"review_bucket"'))
  assert.ok(csv.endsWith('\r\n'))
  assert.ok(report.endsWith('\n'))
  return { document, csv, report }
}

test('self-contained build, inactive export, minimal graph, no network or private references', async () => {
  assert.equal(source, JSON.stringify(await build(), null, 2) + '\n')
  assert.equal(workflow.active, false)
  assert.equal(new Set(nodes.map(item => item.id)).size, nodes.length)
  assert.equal(new Set(nodes.map(item => item.name)).size, nodes.length)
  assert.deepEqual(nodes.map(item => item.type.split('.')[1]), ['manualTrigger','set','code','convertToFile','convertToFile','stickyNote','stickyNote'])
  assert.deepEqual(Object.keys(workflow.connections), ['Run manually', 'Enter both CSVs', 'Reconcile by location'])
  const graph = Object.values(workflow.connections).map(edge => edge.main[0].map(end => end.node))
  assert.deepEqual(graph, [['Enter both CSVs'],['Reconcile by location'],['Count summary JSON', 'Review worksheet CSV']])
  for (const [label, field, name, mimeType] of [
    ['Count summary JSON', 'summaryBase64', 'stocktake-summary.json', 'application/json'],
    ['Review worksheet CSV', 'reviewBase64', 'stocktake-review.csv', 'text/csv'],
  ]) {
    const output = node(label).parameters
    assert.deepEqual(output, { operation: 'toBinary', sourceProperty: field, binaryPropertyName: 'data', options: {fileName: name,mimeType} })
  }
  assert.doesNotMatch(source, /https?:|@[-a-z]+\.[a-z]+\b|\b(?:fetch|readFile|writeFile|setInterval|setTimeout|require|import|eval)\s*\(|\$env|\bprocess\.|"credentials"|"pinData"|"meta"|"webhookId"|"instanceId"/i)
  assert.ok(script.includes((await read(stem + '.LICENSE')).trim()))
  assert.equal(workflow.settings.saveManualExecutions, false)
  assert.equal(workflow.settings.saveDataSuccessExecution, 'none')
  assert.equal(workflow.settings.saveDataErrorExecution, 'none')
  assert.equal(defaults.expectedCsv, await fixture('stocktake-expected'))
  assert.equal(defaults.countedCsv, await fixture('stocktake-counted'))
})

test('built-in sample exactly reproduces the original worksheet, separating missing, blank, zero and unknown', async () => {
  const { document, csv } = run()
  assert.equal(document.status, 'review')
  assert.equal(document.reviewRows, 10)
  assert.equal(csv, (await fixture('review')).replace(/\r?\n/g, '\r\n'))
  assert.deepEqual(document.counts, { shortPairs:2, overPairs:1, equalPairs:2, uncountedPairs:4, unknownPairs:3, missingCountRows:3, blankCountsWithExpectedRow:1, explicitZeros:2, identifierHints:4 })
  assert.deepEqual(document.locations.map(row => [row.location,row.shortUnits,row.overUnits]), [['East','5','0'],['West','0','2']])
  assert.match(csv, /"short","explicit_zero"/)
  assert.match(csv, /"uncounted","blank_count"/)
  assert.match(csv, /"uncounted","missing_count_row"/)
  assert.match(csv, /"unknown","no_expected_row"/)
  assert.match(csv, /"'00124"/)
  assert.match(csv, /"'124"/)
})

test('a corrected count yields a header-only review and zeros remain explicit', async () => {
  const { document, csv } = run({ countedCsv: await fixture('corrected') })
  assert.equal(document.status, 'agrees')
  assert.equal(document.reviewRows, 0)
  assert.equal(document.counts.explicitZeros, 1)
  assert.equal(document.counts.equalPairs, 9)
  assert.equal(csv.trimEnd().split('\n').length,1)
})

test('one invalid row or repeated pair suppresses every numerical comparison', async () => {
  for (const [countedCsv, problem] of [[await fixture('duplicate'),'duplicateRows'], ['SKU,Location,Counted\nA,B,-1','invalidRows']]) {
    const { document, csv } = run({ countedCsv })
    assert.equal(document.status,'stopped')
    assert.equal(document.compared,false)
    assert.equal(document[problem],1)
    assert.equal(document.locations,null)
    assert.equal(document.counts,null)
    assert.doesNotMatch(csv,/quantity_difference|explicit_zero|blank_count|missing_count_row/)
  }
})

test('custom mapping, BOM, pipe and tabs preserve leading zeros and exact BigInt totals', () => {
  const { document, csv, report } = run({
    expectedCsv: '\ufeffID|Store|On hand (current)|Private\n001|East|999999999999999999|extra-private\n002|East|9|extra-private',
    countedCsv: 'Item\tWh\tUnits\n001\tEast\t0\n002\tEast\t0',
    expectedSkuColumn:'ID', expectedLocationColumn:'Store', expectedQtyColumn:'On hand (current)',
    countedSkuColumn:'Item', countedLocationColumn:'Wh', countedQtyColumn:'Units',
  })
  assert.equal(document.locations[0].shortUnits,'1000000000000000008')
  assert.equal(document.counts.shortPairs,2)
  assert.match(csv, /"'001"/)
  assert.doesNotMatch(csv + report, /extra-private/)
})

test('a proposed on-hand update cannot hide a two-unit shortage, even when it equals the physical count', () => {
  const options = {
    expectedCsv: '货号,地点,现货（当前）,现货（新值）\n001,东仓,12,10',
    countedCsv: '货号,地点,实盘数量,现货（当前）\n001,东仓,10,12',
    expectedSkuColumn:'货号', expectedLocationColumn:'地点', expectedQtyColumn:'现货（当前）',
    countedSkuColumn:'货号', countedLocationColumn:'地点', countedQtyColumn:'实盘数量',
  }
  assert.throws(() => run({...options, expectedQtyColumn:'现货（新值）'}), /expectedCsv.*current on-hand/)
  assert.throws(() => run({...options, countedQtyColumn:'现货（当前）'}), /countedCsv.*physical count/)
  const { document, csv } = run(options)
  assert.equal(document.status,'review')
  assert.equal(document.reviewRows,1)
  assert.equal(document.counts.equalPairs,0)
  assert.equal(document.locations[0].shortUnits,'2')
  assert.match(csv, /"short","quantity_difference"/)
})

test('bilingual quantity safeguards reject the wrong snapshot and preserve custom mappings', () => {
  const input = (expectedQtyColumn, countedQtyColumn) => ({
    expectedQtyColumn, countedQtyColumn,
    expectedCsv: 'SKU,Location,' + expectedQtyColumn + '\nA,Shop,12',
    countedCsv: 'SKU,Location,' + countedQtyColumn + '\nA,Shop,10',
  })
  const shared = ['On hand (new)','New on-hand','Available','已承诺库存','可用数量','在途','在手库存（新）','新现有量','现货 (新值)']
  for (const header of [...shared,'实盘数量','盘点数','Counted quantity','Qty counted']) {
    assert.throws(() => run(input(header,'Counted')), /expectedCsv.*current on-hand/, header)
  }
  for (const header of [...shared,'账面库存','现有量（当前）','Current on hand','Expected quantity']) {
    assert.throws(() => run(input('Expected',header)), /countedCsv.*physical count/, header)
  }
  for (const [book, floor] of [['Current on hand','Counted quantity'],['当前现货','盘点数'],['ERP 数量','Floor units']]) {
    const { document } = run(input(book,floor))
    assert.equal(document.locations[0].shortUnits,'2')
  }
})

test('balanced totals at separate sites stay on the review list', () => {
  const { document } = run({
    expectedCsv: 'SKU,Location,Expected\nLAMP,East,12\nLAMP,West,7',
    countedCsv: 'SKU,Location,Counted\nLAMP,East,10\nLAMP,West,9',
  })
  assert.equal(document.reviewRows,2)
  assert.equal(document.locations[0].shortUnits,'2')
  assert.equal(document.locations[1].overUnits,'2')
})

test('data with quotes, separators, spreadsheet prefixes and case-only collisions stays text', () => {
  const { csv, document } = run({
    expectedCsv: 'SKU,Location,Expected\n"=A,""x""",+Warehouse,4\n@ID,B,1\n@id,B,2',
    countedCsv: 'SKU,Location,Counted\n"=A,""x""",+Warehouse,0\n@ID,B,1\n@id,B,2',
  })
  assert.match(csv, /"'\+Warehouse","'=A,""x"""/)
  assert.match(csv, /"'@ID"/)
  assert.equal(document.counts.identifierHints,2)
  assert.equal(document.reviewRows,3)
  assert.match(csv, /possible_collision/)
})

test('rejected input, mapping and same-file mistakes do not yield a successful worksheet', () => {
  assert.throws(() => run({},[]), /exactly one item/)
  assert.throws(() => run({ countedCsv: null }), /plain text/)
  assert.throws(() => run({ countedCsv: 'SKU,Location,Counted' }), /headers only/)
  assert.throws(() => run({ countedCsv: 'SKU,Location,Counted\nA,B,3,4' }), /fields/)
  assert.throws(() => run({ countedCsv: 'SKU,Location,Counted\nA,B,3\n\n' }), /fields/)
  assert.throws(() => run({ countedCsv: 'SKU,Location,Counted\nA,B,"3' }), /Unclosed quote/)
  assert.throws(() => run({ expectedQtyColumn: 'Available', expectedCsv: 'SKU,Location,Available\nA,B,1' }), /current on-hand/)
  assert.throws(() => run({ countedQtyColumn: 'Location' }), /different columns/)
  assert.throws(() => run({ countedSkuColumn: 'Missing' }), /Choose the SKU/)
  assert.throws(() => run({ expectedCsv: 'SKU,Location,Qty\nA,B,1', countedCsv: 'SKU,Location,Qty\nA,B,1', expectedQtyColumn: 'Qty', countedQtyColumn:'Qty' }), /separate files/)
})

test('row and byte caps are per input and independently enforced', () => {
  const header = 'SKU,Location,Expected\n'
  const data = Array.from({length:5000},(_,i) => i+',East,1\n').join('')
  assert.equal(parse(header+data).rows,5000)
  assert.equal(run({expectedCsv:header+data,countedCsv:header.replace('Expected','Counted')+data}).document.counts.equalPairs,5000)
  assert.throws(() => run({expectedCsv:header+data+'A,East,4'}),/5,000/)
  assert.throws(() => run({expectedCsv:header+'中'.repeat(350000)}),/1 MiB/)
  assert.throws(() => run({countedCsv:'A'.repeat(1048577)}),/1 MiB/)
})
