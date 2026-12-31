import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { build } from './build.mjs'

const source = new URL(process.env.FEEDLATCH_SOURCE || '../', import.meta.url)
const html = await readFile(new URL('feedlatch-offline.html', import.meta.url), 'utf8')
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]
const css = html.match(/<style>([\s\S]*?)<\/style>/)[1]
const sha = value => createHash('sha256').update(value, 'utf8').digest('base64')
const tick = () => new Promise(resolve => setImmediate(resolve))

test('the release file rebuilds deterministically from the current engine and fixtures', async () => {
  assert.equal(await build(source), html)
  assert.ok(html.includes('Copyright (c) 2026 FeedLatch contributors'))
  assert.doesNotMatch(html, /@@[A-Z_]+@@/)
  assert.equal((html.match(/<script>/g) ?? []).length, 1)
  assert.equal((html.match(/<style>/g) ?? []).length, 1)
})

test('the static artifact only allows the two hashed blocks and one explicit outbound action', () => {
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1]
  assert.equal(policy, "default-src 'none'; script-src 'sha256-" + sha(script) + "'; style-src 'sha256-" + sha(css) + "'; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'")
  assert.doesNotMatch(html, /<(?:script|img|object|a|form|iframe|link|audio|video|source)\b[^>]*\b(?:src|href|action|data)\s*=/i)
  assert.doesNotMatch(css, /@import|url\(/i)
  assert.doesNotMatch(script, /\b(?:fetch|WebSocket|XMLHttpRequest|sendBeacon|localStorage|indexedDB|sessionStorage|document\.cookie|innerHTML|outerHTML|insertAdjacentHTML|eval|import)\s*[.(=]/)
  assert.deepEqual(html.match(/https?:\/\/[^'"\s]+/g), ['https://feedlatch.pages.dev/kit?src=offline'])
  assert.match(script, /if \(event\.isTrusted\) window\.open\('https:\/\/feedlatch\.pages\.dev\/kit\?src=offline', '_blank', 'noopener,noreferrer'\)/)
})

// Tiny event and text harness, deliberately independent of a browser and network.
// It executes the exact generated script, including the inline comparison engine.
function start() {
  const opened = [], downloads = [], objects = new Map(), nodes = new Map()
  class Node {
    constructor(tag) {
      this.tag = tag
      this.attrs = new Map()
      this.listeners = new Map()
      this.children = []
      this.textContent = ''
      this.classList = { add() {}, remove() {}, toggle() {} }
      this.value = ''
      this.disabled = false
      this.hidden = false
      this.files = []
    }
    append(...children) { this.children.push(...children) }
    replaceChildren(...children) { this.children = children; this.textContent = '' }
    setAttribute(name, value) { this.attrs.set(name, value) }
    addEventListener(name, callback) { this.listeners.set(name, callback) }
    dispatch(name, event = {}) { this.listeners.get(name)?.(event) }
    focus() { this.focused = true }
    click() {
      if (this.disabled) return
      if (this.tag === 'a') {
        assert.match(this.href, /^blob:local/)
        downloads.push({ name: this.download, blob: objects.get(this.href) })
      }
      this.dispatch('click', { isTrusted: false })
    }
    remove() {}
  }
  for (const match of html.matchAll(/<([a-z0-9]+)\b[^>]*?\bid="([^"]+)"[^>]*>/gi)) {
    const [, tag, id] = match
    assert.ok(!nodes.has(id), 'Duplicate ID ' + id)
    const element = new Node(tag)
    element.hidden = /\bhidden\b/.test(match[0])
    element.disabled = /\bdisabled\b/.test(match[0])
    nodes.set(id, element)
  }
  const get = id => {
    assert.ok(nodes.has(id), 'Unknown DOM ID ' + id)
    return nodes.get(id)
  }
  const document = { body: new Node('body'), getElementById: get, createElement: tag => new Node(tag), addEventListener() {} }
  const context = {
    document, window: { open: (...args) => opened.push(args) },
    TextEncoder, TextDecoder, Blob, setTimeout: fn => fn(),
    URL: {
      createObjectURL(blob) { const url = 'blob:local-' + objects.size; objects.set(url,blob); return url },
      revokeObjectURL(url) { objects.delete(url) },
    },
  }
  runInNewContext(script, context, { timeout: 5000 })
  const select = async (side, value, name = 'supplier.csv') => {
    const data = typeof value === 'string' ? new Blob([value]) : value
    const input = get(side)
    input.files = [{ name, size: data.size, arrayBuffer: () => data.arrayBuffer() }]
    input.dispatch('change')
    await tick()
  }
  const column = (side, index, value) => {
    const control = get('map-' + side).children[index].children[0]
    control.value = value
    control.dispatch('change')
  }
  return { get, downloads, opened, select, column }
}

test('demo switching, export, the corrected sample and the repeated feed work offline', async () => {
  const { get, downloads, opened } = start()
  assert.equal(get('app').hidden, false)
  assert.equal(get('startup').hidden, true)
  assert.equal(get('run').disabled, true)
  assert.equal(get('report').hidden, true)
  get('mode-risk').click()
  assert.equal(get('result').textContent, 'Hold this import')
  assert.equal(get('count').textContent, '6 issues')
  assert.equal(get('rows').children.length, 6)
  assert.equal(get('workspace').hidden, true)
  get('export').click()
  assert.equal(downloads[0].name, 'feedlatch-sample-hold-issues.csv')
  const rows = await downloads[0].blob.text()
  assert.match(rows, /"LAMP-204","price","49.00","4.90"/)
  assert.match(rows, /"DESK-110","qty","12","0"/)
  get('mode-pass').click()
  assert.equal(get('result').textContent, 'Checks passed')
  assert.equal(get('export').hidden, true)
  get('mode-repeat').click()
  assert.equal(get('count').textContent, '1 issue')
  assert.equal(get('rows').children[0].children[0].textContent, 'Repeated snapshot')
  get('own').click()
  assert.equal(get('workspace').hidden, false)
  assert.equal(get('report').hidden, true)
  get('kit').click()
  assert.equal(opened.length, 0)
})

test('custom mapping, leading zeros, adjustable limits and stale report invalidation', async () => {
  const { get, select, column, opened } = start()
  await select('previous', 'ID;Units;Value\n001;9;10.00\n1;2;8')
  await select('incoming', 'SKU\tQty\tPrice\n001\t8\t11.00\n1\t1\t8')
  assert.equal(get('run').disabled, false)
  get('run').click()
  assert.match(get('error').textContent, /SKU and quantity/)
  for (const [i, field] of ['ID', 'Units', 'Value'].entries()) column('previous', i, field)
  get('run').click()
  assert.equal(get('result').textContent, 'Checks passed')
  get('price').value = '10'
  get('price').dispatch('input')
  assert.equal(get('report').hidden, true)
  get('run').click()
  assert.equal(get('count').textContent, '1 issue')
  assert.equal(get('rows').children[0].children[1].children[0].textContent, '001')
  column('incoming', 2, '')
  assert.equal(get('report').hidden, true)
  get('run').click()
  assert.match(get('error').textContent, /Skip price/)
  column('previous', 2, '')
  get('run').click()
  assert.equal(get('result').textContent, 'Checks passed')
  get('drop').value = '101'
  get('drop').dispatch('input')
  get('run').click()
  assert.match(get('error').textContent, /Row count drop/)
  assert.equal(get('settings').open, true)
  assert.equal(opened.length, 0)
})

test('untrusted names and SKUs stay text, spreadsheet formula prefixes are escaped', async () => {
  const { get, select, downloads, opened } = start()
  const marker = '<img src=x onerror=alert(1)>'
  await select('previous', 'SKU,Qty\n' + marker + ',5\n=1+1,2', marker)
  await select('incoming', 'SKU,Qty\n' + marker + ',0\n=1+1,0')
  get('run').click()
  assert.equal(get('name-previous').textContent, marker)
  assert.equal(get('rows').children[0].children[1].children[0].textContent, marker)
  get('export').click()
  const data = await downloads[0].blob.text()
  assert.match(data, /"'=1\+1"/)
  assert.equal(opened.length, 0)
  get('reset').click()
  assert.equal(get('rows').children.length, 0)
  assert.equal(get('map-previous').children.length, 0)
  assert.equal(get('run').disabled, true)
  assert.equal(get('report').hidden, true)
  assert.doesNotMatch(get('name-previous').textContent, /onerror/)
})

test('bad files, size and stale asynchronous reads cannot leave a previous result active', async () => {
  const { get, select } = start()
  await select('previous', 'SKU,Qty\nA,2')
  await select('incoming', 'SKU,Qty\nA,3')
  get('run').click()
  assert.equal(get('report').hidden, false)
  await select('incoming', 'SKU,Qty\nA,3,7')
  assert.equal(get('report').hidden, true)
  assert.equal(get('run').disabled, true)
  assert.match(get('error').textContent, /fields/)
  await select('incoming', new Blob([Uint8Array.of(0xff)]))
  assert.match(get('error').textContent, /encoding|UTF-8/)
  await select('incoming', { size: 5242881, arrayBuffer() { assert.fail('Read oversized input') } })
  assert.match(get('error').textContent, /5 MiB/)
  let resolve
  const pending = new Promise(done => { resolve = done })
  await select('incoming', { size: 20, arrayBuffer: () => pending })
  get('reset').click()
  resolve(await new Blob(['SKU,Qty\nA,6']).arrayBuffer())
  await tick()
  assert.equal(get('run').disabled, true)
  assert.equal(get('map-incoming').children.length, 0)
  assert.equal(get('error').hidden, true)
})

test('pagination, item review, header-only file and 5000-issue export cap', async () => {
  const { get, select, downloads } = start()
  const text = 'SKU,Qty\n' + Array.from({length: 5001}, (_,i) => i+',1').join('\n')
  await select('previous', text)
  await select('incoming', text + '\nnew-item,2')
  get('run').click()
  assert.equal(get('result').textContent, 'Review new items')
  await select('incoming', 'SKU,Qty')
  get('run').click()
  assert.equal(get('count').textContent, '5,002 issues')
  assert.equal(get('cap').hidden, false)
  assert.equal(get('rows').children.length, 25)
  get('next').click()
  assert.equal(get('page').textContent, '2 / 200')
  get('back').click()
  assert.equal(get('page').textContent, '1 / 200')
  get('export').click()
  assert.match(await downloads[0].blob.text(), /2 more issues omitted/)
})
