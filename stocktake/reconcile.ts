// FeedLatch · SPDX-License-Identifier: MIT. CSV reader adapted from lib/engine.mjs.
// Pure local functions. No browser APIs beyond the standard text encoders.
export const maxBytes = 5 * 1024 * 1024
export const sides = ['expected', 'counted'] as const
export const fields = ['sku', 'location', 'qty'] as const
export type Side = typeof sides[number]
export type Field = typeof fields[number]
export type Mapping = Record<Field,string>
export type Sheet = {
  name: string
  headers: string[]
  rows: number
  text: string
  mapping: Mapping
}

export const buckets = ['short', 'over', 'uncounted', 'unknown', 'identifier', 'duplicate', 'invalid'] as const
export type Bucket = typeof buckets[number]
export type Flag = {
  bucket: Bucket, finding: string, location: string, sku: string,
  expectedRecord: number | null, countRecord: number | null,
  expected: string, counted: string, evidence: string, next: string, hint: string
}
type Location = {
  location: string, short: bigint, over: bigint, uncounted: number, unknown: number, zeros: number
}
export type Report = {
  compared: boolean, exceptions: Flag[], locations: Location[], equal: number, zeros: number, hints: number,
  totals: Record<Bucket, number>
}

function fold(value: string) {
  // Fold each code point separately to avoid context-dependent final sigma.
  if (/^[\p{ASCII}]+$/u.test(value)) return value.toLowerCase()
  return Array.from(value, c => c === 'ı' ? c : c === 'ẞ' ? 'ss' : c.toUpperCase().toLowerCase()).join('')
}

function visible(value: string, length: number) {
  return !!value && value.length <= length * 2 && value.trim() === value &&
    !/[\p{Cf}\p{Cc}]/u.test(value) && Array.from(value).length <= length
}

function delimiterFor(text: string) {
  let quoted = false
  const separators = new Set<string>()
  for (const ch of text) {
    if (ch === '"') quoted = !quoted
    else if (!quoted) {
      if (ch === '\n' || ch === '\r') break
      if (ch === '\t' || ch === ',' || ch === ';' || ch === '|') separators.add(ch)
    }
  }
  if (quoted) throw new Error('Unclosed quote in the header row.')
  if (separators.size !== 1) throw new Error('Use one delimiter in the header and quote any separators inside column names.')
  return [...separators][0]
}

// Skip unmapped data after each record. Blank records are rejected to keep
// record numbers aligned with the downloadable review and the Python tool.
function parse(text: string, row?: (cells: string[], record: number) => void) {
  if (text.length > maxBytes || new TextEncoder().encode(text).length > maxBytes) {
    throw new Error('Choose a file up to 5 MiB.')
  }
  text = text.replace(/^\uFEFF/, '')
  if (!text.trim()) throw new Error('This file is empty. Include a header row and data.')
  if (/(?![\r\n\t])[\p{Cc}\uFFFD\uD800-\uDFFF]/u.test(text)) {
    throw new Error('Invalid text or encoding. Export a UTF-8 CSV and try again.')
  }
  const delimiter = delimiterFor(text)
  let headers: string[] = []
  let pos = 0, rows = 0
  while (pos < text.length) {
    const cells: string[] = []
    const record = headers.length ? rows + 2 : 1
    while (true) {
      if (cells.length >= 256) throw new Error('Use up to 256 columns per file.')
      if (text[pos] === '"') {
        const start = ++pos
        let escaped = false
        while (true) {
          const quote = text.indexOf('"', pos)
          if (quote < 0) throw new Error('Unclosed quote in record ' + record + '.')
          pos = quote + 1
          if (text[pos] !== '"') break
          escaped = true
          pos++
        }
        if (pos < text.length && ![delimiter, '\r', '\n'].includes(text[pos])) {
          throw new Error('Unexpected text after a quote in record ' + record + '.')
        }
        const raw = text.slice(start, pos - 1)
        if (raw.length > 262144) throw new Error('Field too long in record ' + record + '.')
        cells.push(escaped ? raw.replaceAll('""', '"') : raw)
      } else {
        const start = pos
        while (pos < text.length && ![delimiter, '\n', '\r'].includes(text[pos])) {
          if (text[pos] === '"') throw new Error('Unexpected quote in record ' + record + '.')
          pos++
        }
        cells.push(text.slice(start, pos))
      }
      if (cells[cells.length - 1].length > 131072) throw new Error('Field too long in record ' + record + '.')
      if (text[pos] !== delimiter) break
      pos++
    }
    if (!headers.length) {
      headers = cells
      if (headers.length < 3) throw new Error('Include separate columns for SKU, location and quantity.')
      if (headers.some(h => !visible(h,128))) throw new Error('Use visible headers up to 128 characters with no surrounding spaces.')
      if (new Set(headers.map(h => fold(h.normalize('NFKC')).trim())).size !== headers.length) {
        throw new Error('Duplicate column names. Give every column a distinct header.')
      }
    } else {
      if (cells.length !== headers.length) throw new Error('Record ' + record + ' has ' + cells.length + ' fields. Expected ' + headers.length + '. Check blank rows and quoting.')
      if (++rows > 50000) throw new Error('Use up to 50,000 data records per file.')
      row?.(cells, record)
    }
    if (text[pos] === '\r') pos++
    if (text[pos] === '\n') pos++
  }
  if (!rows) throw new Error('This file has headers only. Include at least one data record.')
  return { headers, rows }
}

function nameKey(header: string) {
  return header.normalize('NFKC').toLowerCase().replace(/[\s._()/\-]+/g, '')
}

const stockColumns = {
  sku: ['货号', '商品编码', '商品货号', '产品编码', '物料编码', '存货编码', '商品编号', 'sku编码', '商品sku',
    'sku', 'variantsku', 'itemsku', 'productsku', 'itemcode', 'stockkeepingunit'],
  location: ['仓库', '仓库名称', '仓库编码', '仓库编号', '门店', '门店名称', '门店编码', '库房', '地点', '库位',
    'location', 'locationname', 'warehouse', 'warehousename', 'warehousecode'],
  expected: ['账面库存', '账面数量', '账面库存数量', '系统库存', '系统数量', '在库数量', '在手库存', '当前在手库存', '库存现有量', '现有库存', '结存数量', '帐面库存', '现货当前', '现有量当前', '在手库存当前', '当前现货',
    'expected', 'expectedqty', 'expectedquantity', 'onhandcurrent','currentonhand', 'onhand', 'qtyonhand', 'quantityonhand', 'onhandquantity'],
  counted: ['实盘数量', '实盘数', '实际数量', '实盘库存数量', '盘点数量', '盘点数', '实盘库存', '盘点库存', '实点数量', '实际盘点数量',
    'counted', 'countedqty', 'countedquantity', 'physicalcount', 'count', 'qtycounted', 'quantitycounted'],
}
// Proposed, sellable and committed quantities must never hide a count difference.
// Keep unknown, genuinely custom headings open for explicit manual mapping.
export function forbiddenQuantity(header: string, side: Side) {
  const name = nameKey(header)
  return name.includes('available') || /^(incoming|committed|reserved|onhandnew|newonhand|allocated|salable|sellable)/.test(name) ||
    /可用|可售|预留|占用|锁定|在途|待入库|冻结|已分配|已承诺|传入库存|入库中|(?:现货|现有量|在手库存)新|新(?:现货|现有量|在手库存)/.test(name) ||
    (side === 'expected' ? /实盘|盘点|实点/.test(name) || stockColumns.counted.includes(name)
      : /[账帐]面|系统库存|结存/.test(name) || stockColumns.expected.includes(name))
}

export function inspectFile(text: string, side: Side, name: string): Sheet {
  const {headers, rows} = parse(text)
  function match(names: string[]) {
    const candidates = headers.filter(h => names.includes(nameKey(h)))
    return candidates.length === 1 ? candidates[0] : ''
  }
  return { name, text, rows, headers, mapping: {
    sku: match(stockColumns.sku), location: match(stockColumns.location), qty: match(stockColumns[side])
  } }
}

export function readSheet(bytes: ArrayBuffer, side: Side, name: string) {
  if (bytes.byteLength > maxBytes) throw new Error('Choose a file up to 5 MiB.')
  let text: string
  try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) }
  catch { throw new Error('Export as a UTF-8 CSV or TSV and try again.') }
  return inspectFile(text,side,name)
}

export function mappingError(mapping: Mapping, headers: string[], side: Side) {
  if (fields.some(field => !headers.includes(mapping[field]))) return 'Choose the SKU, location and quantity columns.'
  if (new Set(fields.map(field => mapping[field])).size !== 3) return 'Choose three different columns.'
  if (forbiddenQuantity(mapping.qty,side)) return side === 'expected' ? 'Use current on-hand stock as the reference.' : 'Use a quantity from the physical count.'
  return ''
}

type Line = { record: number, qty: bigint | null }
type Entry = { sku: string, location: string, expected?: Line, counted?: Line }
const action = 'Correct the source and rerun both files.'
const pairKey = (sku: string, location: string) => JSON.stringify([sku,location])
const alias = (id: string) => fold(id).replace(/[0-9]+/g, digits => digits.replace(/^0+/, '') || '0')
const byText = (a: string,b: string) => a < b ? -1 : a > b ? 1 : 0

export function reconcile(expected: Sheet, counted: Sheet): Report {
  if (expected === counted || (expected.name === counted.name && expected.text === counted.text)) {
    throw new Error('Choose separate files for expected stock and the physical count.')
  }
  const entries = new Map<string,Entry>()
  const exceptions: Flag[] = []
  const totals: Record<Bucket, number> = {short:0, over:0, uncounted:0, unknown:0, identifier:0, duplicate:0, invalid:0}
  let zeros = 0, hints = 0, equal = 0
  const sites = new Map<string,Location>()
  function finish(compared: boolean): Report {
    for (const item of exceptions) totals[item.bucket]++
    exceptions.sort((a,b) => buckets.indexOf(a.bucket) - buckets.indexOf(b.bucket) || byText(a.location,b.location) || byText(a.sku,b.sku))
    return { compared, exceptions, totals, zeros, hints, equal, locations: Array.from(sites.values()).sort((a,b) => byText(a.location,b.location)) }
  }
  for (const side of sides) {
    const {mapping, headers, text} = side === 'expected' ? expected : counted
    const label = side === 'expected' ? 'Expected file. ' : 'Counted file. '
    const problem = mappingError(mapping,headers,side)
    if (problem) throw new Error(label + problem)
    const [skuIndex, locationIndex, qtyIndex] = fields.map(field => headers.indexOf(mapping[field]))
    parse(text, (cells, record) => {
      const sku = cells[skuIndex], location = cells[locationIndex], qty = cells[qtyIndex]
      function reject(finding: string, message: string, hide = false) {
        exceptions.push({
          bucket: finding === 'duplicate_pair' ? 'duplicate' : 'invalid', finding, next:action, hint:'',
          sku: hide ? '' : sku, location: hide ? '' : location, evidence: label + message, expected:'', counted:'',
          expectedRecord: side === 'expected' ? record : null, countRecord: side === 'counted' ? record : null
        })
      }
      if (!visible(sku,256) || !visible(location,256)) {
        return reject('identifier','Blank, padded, oversized or hidden SKU or location.',true)
      }
      const key = pairKey(sku,location)
      const entry: Entry = entries.get(key) ?? { sku, location }
      if (entry[side]) return reject('duplicate_pair','Same SKU and location first seen at record ' + entry[side].record + '.')
      const valid = /^[0-9]{1,18}$/.test(qty)
      entry[side] = { record, qty: valid ? BigInt(qty) : null }
      entries.set(key,entry)
      if (!valid && !(side === 'counted' && qty === '')) reject('quantity','Expected a whole, non-negative quantity with no spaces.')
    })
  }
  if (exceptions.length) return finish(false)

  // Multiple identifiers can share a hint. Never use these aliases to join data.
  const seen = new Map<string,Entry>()
  const similar = new Map<Entry,Entry>()
  for (const entry of entries.values()) {
    const key = pairKey(alias(entry.sku),alias(entry.location))
    const first = seen.get(key)
    if (!first) seen.set(key,entry)
    else {
      similar.set(entry,first)
      if (!similar.has(first)) similar.set(first,entry)
    }
  }
  for (const entry of entries.values()) {
    const {sku,location} = entry
    const left = entry.expected?.qty, right = entry.counted?.qty
    const site = sites.get(location) ?? {location,short:BigInt(0),over:BigInt(0),uncounted:0,unknown:0,zeros:0}
    sites.set(location,site)
    if (right === BigInt(0)) { zeros++; site.zeros++ }
    const other = similar.get(entry)
    const hint = other ? 'Check case or zero padding against ' + other.sku + ' at ' + other.location + '. Keys kept separate.' : ''
    if (hint) hints++
    function flag(bucket: Bucket, finding: string, evidence: string, next: string) {
      exceptions.push({
        bucket,finding,sku,location,evidence,next,hint,
        expectedRecord:entry.expected?.record ?? null, countRecord:entry.counted?.record ?? null,
        expected:left?.toString() ?? '', counted:right?.toString() ?? ''
      })
    }
    if (left == null) {
      site.unknown++
      flag('unknown','no_expected_row',(right == null ? 'Blank count' : 'Counted ' + right) + '. No reference row.','Verify the location and item master.')
    } else if (right === undefined) {
      site.uncounted++
      flag('uncounted','missing_count_row','Expected ' + left + '. Count row absent.','Confirm the count covered this location and SKU.')
    } else if (right === null) {
      site.uncounted++
      flag('uncounted','blank_count','Expected ' + left + '. Quantity left blank.','Ask the counter to enter an explicit count.')
    } else if (left !== right) {
      const bucket = left > right ? 'short' : 'over'
      const difference = left > right ? left - right : right - left
      site[bucket] += difference
      flag(bucket, right === BigInt(0) ? 'explicit_zero' : 'quantity_difference',
        'Expected ' + left + '. Counted ' + right + '. ' + difference + ' ' + bucket + '.',
        'Recount this pair and check movement cutoffs.')
    } else {
      equal++
      if (hint) flag('identifier','possible_collision','Exact count agrees. A similar key also exists.','Confirm the identifiers represent separate stock.')
    }
  }
  return finish(true)
}

function cell(value: string | number | null, identifier = false) {
  const raw = String(value ?? '')
  // Keep IDs as spreadsheet text even if they look like dates or formulas.
  const prefix = raw && (identifier || /^[\s\p{Cf}]*[=+@\-＝＋＠－]/u.test(raw)) ? "'" : ''
  return '"' + prefix + raw.replaceAll('"','""') + '"'
}

const columns = ['review_bucket','finding','warehouse_label','item_reference','expected_record','count_record','evidence','follow_up','identifier_hint']
export function reviewCSV(report: Report) {
  const lines = [columns.map(v=>cell(v)).join(',')]
  for (const row of report.exceptions) {
    lines.push([cell(row.bucket),cell(row.finding),cell(row.location,true),cell(row.sku,true),
      cell(row.expectedRecord),cell(row.countRecord),cell(row.evidence),cell(row.next),cell(row.hint)].join(','))
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}
