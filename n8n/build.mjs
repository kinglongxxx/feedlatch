import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = new URL('./', import.meta.url)
const read = async url => (await readFile(url, 'utf8')).replace(/\r\n?/g, '\n')
const uuid = label => {
  const hex = createHash('sha256').update('FeedLatch manual template ' + label).digest('hex')
  return [hex.slice(0,8),hex.slice(8,12),'4'+hex.slice(13,16),'a'+hex.slice(17,20),hex.slice(20,32)].join('-')
}
const node = (name, type, typeVersion, x, y, parameters, extra = {}) => ({
  id: uuid(name), name, type: 'n8n-nodes-base.' + type, typeVersion, position: [x,y], parameters, ...extra,
})
const link = node => ({ node, type: 'main', index: 0 })

export async function build(source = new URL('../', here)) {
  const csv = name => read(new URL('fixtures/' + name + '.csv', source))
  const engine = (await read(new URL('engine.mjs', source)))
    .replace(/^export function (inspect|compare|issuesCSV)\(/gm, 'function $1(')
  if (/^(?:import|export)\s/m.test(engine)) throw new Error('Review module dependencies before embedding.')
  const scenarios = {
    corrected: await csv('approved-update'), repeated: await csv('stale'), new: await csv('new-item'),
    invalid: await csv('invalid-rows'), empty: await csv('header-only'),
  }
  const settings = {
    scenario: 'files',
    approvedCsv: await csv('baseline'),
    incomingCsv: await csv('incoming'),
    pricePct: 25,
    dropPct: 20,
    skuColumn: 'SKU',
    quantityColumn: 'Qty',
    priceColumn: 'Price',
  }
  const assignments = Object.entries(settings).map(([name,value]) => ({ id: uuid(name), name, value, type: typeof value }))
  const code = [
    '// FeedLatch supplier snapshot check · MIT · Copyright (c) 2026 FeedLatch contributors',
    '// The files scenario reads two UTF-8 CSV strings from the preceding Edit Fields node.',
    engine.trimEnd(),
    'const examples = ' + JSON.stringify(scenarios, null, 2),
    await read(new URL('compare-node.js.txt', here)),
  ].join('\n\n')
  const download = (name, y, sourceProperty, fileName, mimeType) => node(name, 'convertToFile', 1.1, 960, y, {
    operation: 'toBinary', sourceProperty, binaryPropertyName: 'data',
    options: { fileName, mimeType },
  })
  const nodes = [
    node('Run manually', 'manualTrigger', 1, 0, 0, {}),
    node('Choose CSV snapshots', 'set', 3.4, 230, 0, { mode: 'manual', assignments: { assignments }, options: {} },
      { notesInFlow: true, notes: 'Try files, corrected, repeated, new, invalid or empty.' }),
    node('Compare supplier data', 'code', 2, 460, 0, { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: code }),
    node('All checks clear?', 'if', 2.2, 690, 0, {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [{ id: uuid('is clear'), leftValue: '={{ $json.status }}', rightValue: 'clear', operator: { type: 'string', operation: 'equals' } }],
        combinator: 'and',
      },
      options: {},
    }),
    download('Clear report JSON', -180, 'reportBase64', 'feedlatch-clear.json', 'application/json'),
    download('Inspection report JSON', 40, 'reportBase64', 'feedlatch-inspection.json', 'application/json'),
    download('Issues CSV', 240, 'issuesBase64', 'feedlatch-issues.csv', 'text/csv'),
    node('How to try the sample', 'stickyNote', 1, -70, -315, {
      width: 660, height: 224, color: 5,
      content: '## Check a supplier feed before importing\nClick **Execute workflow**. The built-in example falls from 10 rows to 8. Expect **6 issues** and a hold.\n\nIn **Choose CSV snapshots**, change **scenario** to **corrected** and execute again to see the clear path. Use **files** to compare the two CSV text fields. Use synthetic data while testing.',
    }),
    node('Download the outputs', 'stickyNote', 1, 1200, -180, {
      width: 405, height: 380, color: 4,
      content: '## Read the result\nOpen an executed output node, then use **Binary** and download **data**.\n\n**True** produces a clear JSON report.\n\n**False** produces an inspection JSON report and an issues CSV. Check the report for hold or review.\n\nA successful run can still mean **hold**. The workflow never changes inventory or contacts a store. n8n may retain execution data.',
    }),
  ]
  return {
    name: 'FeedLatch · Check supplier inventory and price CSVs before import',
    active: false, nodes, connections: {
      'Run manually': { main: [[link('Choose CSV snapshots')]] },
      'Choose CSV snapshots': { main: [[link('Compare supplier data')]] },
      'Compare supplier data': { main: [[link('All checks clear?')]] },
      'All checks clear?': { main: [[link('Clear report JSON')], [link('Inspection report JSON'), link('Issues CSV')]] },
    },
    settings: { executionOrder: 'v1', saveManualExecutions: false, saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none' },
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const source = process.argv[2] ? new URL(process.argv[2].replace(/\/?$/, '/'), here) : undefined
  const data = JSON.stringify(await build(source), null, 2) + '\n'
  await writeFile(new URL('feedlatch-supplier-check.json', here), data)
  console.log('Workflow bytes', Buffer.byteLength(data), 'SHA-256', createHash('sha256').update(data).digest('hex'))
}
