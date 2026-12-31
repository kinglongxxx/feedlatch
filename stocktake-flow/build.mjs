import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const stem = 'reconcile-stocktake-by-location'
const read = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/\r\n?/g, '\n')
const uuid = label => {
  const hex = createHash('sha256').update(stem + '/' + label).digest('hex')
  return [hex.slice(0,8),hex.slice(8,12),'4'+hex.slice(13,16),'a'+hex.slice(17,20),hex.slice(20,32)].join('-')
}
const node = (name, type, typeVersion, x, y, parameters, extra = {}) => ({
  id: uuid(name), name, type: 'n8n-nodes-base.' + type, typeVersion, position: [x,y], parameters, ...extra,
})
const link = node => ({ node, type: 'main', index: 0 })
const file = (name, y, sourceProperty, fileName, mimeType) => node(name, 'convertToFile', 1.1, 770, y, {
  operation: 'toBinary', sourceProperty, binaryPropertyName: 'data', options: { fileName, mimeType },
})

export async function build() {
  const settings = {
    expectedCsv: await read('fixtures/stocktake-expected.csv'),
    countedCsv: await read('fixtures/stocktake-counted.csv'),
    expectedSkuColumn: 'SKU', expectedLocationColumn: 'Location', expectedQtyColumn: 'Expected',
    countedSkuColumn: 'SKU', countedLocationColumn: 'Location', countedQtyColumn: 'Counted',
  }
  const assignments = Object.entries(settings).map(([name,value]) => ({ id: uuid(name), name, value, type: 'string' }))
  const engine = (await read('reconcile.mjs')).replace(/^export (?=(?:function|const) )/gm, '')
  if (/^(?:import|export)\b/m.test(engine)) throw new Error('Review module dependencies before embedding.')
  const license = await read(stem + '.LICENSE')
  if (license.includes('*/')) throw new Error('Unexpected license text.')
  const jsCode = ['/*\n' + license.trim() + '\n*/', engine.trimEnd(), await read('count-node.js.txt')].join('\n\n')
  const nodes = [
    node('Run manually', 'manualTrigger', 1, 0, 0, {}),
    node('Enter both CSVs', 'set', 3.4, 240, 0, { mode: 'manual', assignments: { assignments }, options: {} },
      { notesInFlow: true, notes: 'Two fictional snapshots. Replace both text fields for your own check.' }),
    node('Reconcile by location', 'code', 2, 490, 0, { mode: 'runOnceForAllItems', language: 'javaScript', jsCode }),
    file('Count summary JSON', -125, 'summaryBase64', 'stocktake-summary.json', 'application/json'),
    file('Review worksheet CSV', 115, 'reviewBase64', 'stocktake-review.csv', 'text/csv'),
    node('Start here', 'stickyNote', 1, -70, -390, {
      width: 690, height: 310, color: 5,
      content: [
        '## Reconcile a physical count by SKU and location',
        'Click **Execute workflow**. The fictional example has **10 review rows**. LAMP-204 is short by 2 in East and over by 2 in West.',
        '',
        'In **Enter both CSVs**, replace **expectedCsv** and **countedCsv** with complete UTF-8 CSV text including headers. Use **Fixed** values and match all six column names. Each input supports 1 MiB and 5,000 data rows.',
        '',
        'Use current on-hand stock at the same cutoff. A blank or missing count remains open. Enter 0 only for a verified zero.',
      ].join('\n'),
    }),
    node('Read the result', 'stickyNote', 1, 1040, -180, {
      width: 450, height: 455, color: 4,
      content: [
        '## Download both files',
        'Open each final node and download **Binary → data**. Read **status** in the summary JSON first.',
        '',
        '- **review** means investigate the CSV rows.',
        '- **stopped** means fix invalid or duplicate records. No stock differences were calculated.',
        '- **agrees** means the supplied pairs match. The CSV has headers only.',
        '',
        'The worksheet is for review only. No stock is updated. The workflow makes no external calls. Your n8n instance can retain inputs and executions. Remove private data before sharing a copy.',
      ].join('\n'),
    }),
  ]
  return {
    name: 'Reconcile physical inventory by SKU and location',
    active: false, nodes, connections: {
      'Run manually': { main: [[link('Enter both CSVs')]] },
      'Enter both CSVs': { main: [[link('Reconcile by location')]] },
      'Reconcile by location': { main: [[link('Count summary JSON'), link('Review worksheet CSV')]] },
    },
    settings: { executionOrder: 'v1', saveManualExecutions: false, saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none' },
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = JSON.stringify(await build(), null, 2) + '\n'
  await writeFile(new URL(stem + '.json', import.meta.url), data)
  console.log(stem + '.json', Buffer.byteLength(data), 'bytes', createHash('sha256').update(data).digest('hex'))
}
