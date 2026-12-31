import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const here = new URL('./', import.meta.url)
const read = async url => (await readFile(url, 'utf8')).replace(/\r\n?/g, '\n')
const digest = value => createHash('sha256').update(value, 'utf8').digest('base64')

export async function build(source = new URL('../', here)) {
  const [template, style, ui, module] = await Promise.all([
    read(new URL('template.html', here)), read(new URL('ui.css', here)),
    read(new URL('ui.js', here)), read(new URL('engine.mjs', source)),
  ])
  const samples = {}
  for (const name of ['baseline','incoming','approved-update','stale']) {
    samples[name] = await read(new URL('fixtures/' + name + '.csv', source))
  }
  const embedded = JSON.stringify(samples).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  const engine = module.replace(/^export function (inspect|compare|issuesCSV)\(/gm, 'function $1(')
  if (/^(?:import|export)\s/m.test(engine)) throw new Error('Review the engine imports and exports before embedding it.')
  const script = [
    "(() => {", "  'use strict'", engine, 'const samples = ' + embedded, ui, '})()', '',
  ].join('\n')
  if (/<\/script/i.test(script) || /<\/style/i.test(style)) throw new Error('Unexpected raw closing tag.')
  const tokens = { SCRIPT: script, STYLE: style, SRI_SCRIPT: digest(script), SRI_STYLE: digest(style) }
  return template.replace(/@@([A-Z_]+)@@/g, (token, key) => {
    if (!Object.hasOwn(tokens, key)) throw new Error('Unknown template variable ' + token)
    return tokens[key]
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Default layout: feedlatch/portable/ sits below the engine and fixtures.
  const source = process.argv[2] ? new URL(process.argv[2].replace(/\/?$/, '/'), here) : undefined
  const html = await build(source)
  const output = new URL('feedlatch-offline.html', here)
  await writeFile(output, html, 'utf8')
  console.log(fileURLToPath(output))
  console.log(Buffer.byteLength(html), 'bytes')
  console.log('SHA-256', createHash('sha256').update(html).digest('hex'))
}
