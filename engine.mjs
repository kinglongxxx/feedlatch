// FeedLatch browser engine | SPDX-License-Identifier: MIT
// Input is decoded UTF-8. No DOM, network, filesystem or storage access.
const MAX_BYTES = 5 * 1024 * 1024
const MAX_ROWS = 50000
const MAX_COLUMNS = 512
const MAX_ISSUES = 5000
const aliases = {
  sku: ['sku', 'variantsku', 'productsku', 'itemsku', 'suppliersku', 'stockkeepingunit',
    'itemnumber', 'itemno', 'itemcode', 'partnumber', 'productcode', '货号', '商品编码'],
  qty: ['qty', 'quantity', 'stock', 'stockqty', 'stockquantity', 'inventory',
    'inventoryqty', 'inventoryquantity', 'variantinventoryqty', 'variantinventoryquantity',
    'instockqty', 'stocklevel', 'available', 'availableqty', 'availablequantity', 'quantityavailable',
    'qtyavailable', 'quantityonhand', 'onhand', 'onhandqty', 'qtyonhand', '库存', '数量', '库存数量'],
  price: ['price', 'priceusd', 'unitprice', 'unitpriceusd', 'variantprice', 'retailprice',
    'sellingprice', 'saleprice', 'listprice', 'cost', 'unitcost', '价格', '单价']
}

function fail(message) { throw new Error(message) }
function headerKey(name) { return name.normalize('NFKC').toLowerCase().trim() }
function aliasKey(name) { return headerKey(name).replace(/[\s._()/\-]+/g, '') }

function delimiterFor(text) {
  let quoted = false
  const separators = new Set()
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"') quoted = !quoted
    else if (!quoted) {
      if (ch === '\n' || ch === '\r') break
      if (ch === '\t' || ch === ',' || ch === ';') separators.add(ch)
    }
  }
  if (quoted) fail('Unclosed quote in the header row.')
  if (separators.size > 1) fail('Mixed delimiters in header. Quote any commas, tabs or semicolons inside names.')
  if (!separators.size) fail('Expected a header with at least two columns separated by commas, tabs or semicolons.')
  return [...separators][0]
}

// Bound transient memory when an entire file consists of escaped quotes.
function unescapeQuotes(value) {
  if (value.length < 16384) return value.replace(/""/g, '"')
  const parts = []
  const buffer = new Uint16Array(8192)
  let length = 0
  for (let i = 0; i < value.length; i++) {
    buffer[length++] = value.charCodeAt(i)
    if (value[i] === '"') i++
    if (length === buffer.length) {
      parts.push(String.fromCharCode(...buffer))
      length = 0
    }
  }
  parts.push(String.fromCharCode(...buffer.subarray(0, length)))
  return parts.join('')
}

// Stream records into the consumer. Only one unprojected record is kept in memory.
function parse(text, onHeader, onRow) {
  if (typeof text !== 'string') fail('Expected a UTF-8 text string.')
  if (text.length > MAX_BYTES || new TextEncoder().encode(text).length > MAX_BYTES) fail('Each file must be 5 MiB or smaller.')
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffd\ud800-\udfff]/u.test(text)) {
    fail('Invalid text or encoding. Export a UTF-8 CSV or TSV and try again.')
  }
  text = text.replace(/^\uFEFF/, '').replace(/^[\r\n]+/, '')
  if (!text.trim()) fail('Empty file. Include a header row and data.')
  const delimiter = delimiterFor(text)
  let headers, mapping, rows = 0, pos = 0
  while (pos < text.length) {
    if (text[pos] === '\r' || text[pos] === '\n') { pos++; continue }
    const cells = []
    const record = rows + (headers ? 2 : 1)
    while (true) {
      if (cells.length >= MAX_COLUMNS) fail('The limit is 512 columns per file.')
      if (text[pos] === '"') {
        const start = ++pos
        let escaped = false
        while (true) {
          const quote = text.indexOf('"', pos)
          if (quote < 0) fail('Unclosed quote in record ' + record + '.')
          pos = quote + 1
          if (text[pos] !== '"') break
          escaped = true
          pos++
        }
        if (pos < text.length && ![delimiter, '\r', '\n'].includes(text[pos])) fail('Unexpected text after a quote in record ' + record + '.')
        const raw = text.slice(start, pos - 1)
        cells.push(escaped ? unescapeQuotes(raw) : raw)
      } else {
        const start = pos
        while (pos < text.length && text[pos] !== delimiter && text[pos] !== '\r' && text[pos] !== '\n') {
          if (text[pos] === '"') fail('Unexpected quote in record ' + record + '.')
          pos++
        }
        cells.push(text.slice(start, pos))
      }
      if (text[pos] !== delimiter) break
      pos++
    }
    if (!headers) {
      headers = cells.map(h => h.trim())
      if (headers.some(h => !h)) fail('Header names cannot be blank.')
      if (headers.some(h => h.length > 256 || /[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/.test(h))) {
        fail('Use header names of up to 256 characters without hidden formatting marks.')
      }
      if (new Set(headers.map(headerKey)).size !== headers.length) fail('Duplicate column names. Give each column a unique name.')
      mapping = {}
      const ambiguous = new Set()
      for (const [field, names] of Object.entries(aliases)) {
        const candidates = headers.filter(h => names.includes(aliasKey(h)))
        if (candidates.length > 1) ambiguous.add(field)
        mapping[field] = candidates.length === 1 ? candidates[0] : ''
      }
      onHeader?.(headers, mapping, ambiguous)
    } else {
      if (cells.length !== headers.length) fail('Record ' + record + ' has ' + cells.length + ' fields. Expected ' + headers.length + '.')
      if (++rows > MAX_ROWS) fail('Each file may have up to 50,000 data rows.')
      onRow?.(cells, record)
    }
  }
  return { headers, rows, delimiter, mapping }
}

export function inspect(text) { return parse(text) }

function threshold(value, name, maximum) {
  if (!['string', 'number'].includes(typeof value) || !/^\d{1,6}(?:\.\d{1,4})?$/.test(String(value)) || Number(value) > maximum) {
    fail(name + ' must be a percentage from 0 to ' + maximum + ' with up to four decimal places.')
  }
  return BigInt(Math.round(Number(value) * 10000))
}

function readFeed(text, side, selection, report) {
  const values = new Map()
  let columns, invalid = 0
  const source = side === 'previous' ? 'Previous' : 'Incoming'
  if (selection !== undefined && (!selection || typeof selection !== 'object' || Array.isArray(selection))) {
    fail(source + ' column mapping must be an object.')
  }
  const { rows } = parse(text, (headers, auto, ambiguous) => {
    columns = {}
    for (const field of ['sku', 'qty', 'price']) {
      const explicit = Object.prototype.hasOwnProperty.call(selection ?? {}, field)
      if (!explicit && ambiguous.has(field)) fail(source + ' file has several possible ' + field + ' columns. Choose one explicitly.')
      const name = explicit ? selection[field] : auto[field]
      if (field === 'price' && name === '') { columns.price = -1; continue }
      const index = headers.indexOf(name)
      if (index < 0) fail(source + ' file needs a valid ' + field + ' column. Check the mapping.')
      if (Object.values(columns).includes(index)) fail(source + ' file needs distinct columns for SKU, quantity and price.')
      columns[field] = index
    }
  }, (cells, record) => {
    const sku = cells[columns.sku]
    const qty = cells[columns.qty]
    const price = columns.price < 0 ? null : cells[columns.price]
    let bad = false
    function reject(code, field, value, reason) {
      bad = true
      report('hold', code, sku, field, side === 'previous' ? value : '', side === 'incoming' ? value : '',
        source + ' record ' + record + '. ' + reason)
    }
    if (!sku.trim()) reject('blank_sku', 'sku', sku, 'SKU is blank.')
    else if (sku.length > 256 || sku !== sku.trim() || /[\t\r\n\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/.test(sku)) {
      reject('invalid_sku', 'sku', sku, 'Use a SKU of up to 256 characters without surrounding whitespace or hidden formatting.')
    }
    if (!/^\d{1,18}$/.test(qty)) reject('invalid_qty', 'qty', qty, 'Use a non-negative whole number of up to 18 digits.')
    if (price !== null && (!/^\d{1,18}(?:\.\d{1,8})?$/.test(price) || /^0+(?:\.0+)?$/.test(price))) {
      reject('invalid_price', 'price', price, 'Use a positive decimal price without currency signs or group separators.')
    }
    if (sku.trim()) {
      if (values.has(sku)) {
        const first = values.get(sku)
        if (!first.bad) invalid++
        first.bad = true
        reject('duplicate_sku', 'sku', sku, 'Duplicate SKU, first seen in record ' + first.record + '.')
      } else {
        values.set(sku, { qty, price, bad, record })
      }
    }
    if (bad) invalid++
  })
  return { values, rows, invalid, prices: columns.price >= 0 }
}

function fixedPrice(text) {
  const [whole, fraction = ''] = text.split('.')
  return BigInt(whole + fraction.padEnd(8, '0'))
}

export function compare(previousText, incomingText, options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) fail('Options must be an object.')
  const priceLimit = threshold(options.pricePct === undefined ? 25 : options.pricePct, 'pricePct', 999999)
  const dropLimit = threshold(options.dropPct === undefined ? 20 : options.dropPct, 'dropPct', 100)
  let matched = 0, missing = 0, added = 0, zeroed = 0, priceFlags = 0, totalIssues = 0
  const holds = [], reviews = []
  function report(severity, code, sku, field, before, after, detail) {
    totalIssues++
    const list = severity === 'hold' ? holds : reviews
    if (list.length < MAX_ISSUES) {
      // Bound the size of malformed values shown in previews and downloads.
      const display = text => text.length > 256 ? text.slice(0, 256).replace(/[\ud800-\udbff]$/, '') + '…' : text
      list.push({ severity, code, sku: display(sku), field, before: display(before), after: display(after), detail })
    }
  }
  const previous = readFeed(previousText, 'previous', options.previous, report)
  const incoming = readFeed(incomingText, 'incoming', options.incoming, report)
  if (previous.prices !== incoming.prices) fail('Map a price column in both files or skip price in both.')
  const previousCount = previous.rows
  const incomingCount = incoming.rows
  const invalid = previous.invalid + incoming.invalid
  let unchanged = previousCount > 0 && previousCount === incomingCount && !invalid
  if (!previousCount || !incomingCount) {
    report('hold', 'empty_feed', '', 'rows', String(previousCount), String(incomingCount), 'One or both files contain headers with no data rows.')
  } else if (previousCount > incomingCount && BigInt(previousCount - incomingCount) * 1000000n >= BigInt(previousCount) * dropLimit) {
    report('hold', 'row_drop', '', 'rows', String(previousCount), String(incomingCount), 'The row count fell by at least the configured threshold.')
  }
  for (const [sku, before] of previous.values) {
    const after = incoming.values.get(sku)
    if (!after) {
      missing++
      unchanged = false
      report('hold', 'missing_sku', sku, 'sku', 'Present', 'Missing', 'This SKU is missing from the incoming file.')
      continue
    }
    matched++
    if (before.bad || after.bad) continue
    const oldQty = BigInt(before.qty), newQty = BigInt(after.qty)
    if (oldQty !== newQty) unchanged = false
    if (oldQty > 0n && newQty === 0n) {
      zeroed++
      report('hold', 'zero_stock', sku, 'qty', before.qty, after.qty, 'Available stock would fall to zero.')
    }
    if (previous.prices) {
      const oldPrice = fixedPrice(before.price), newPrice = fixedPrice(after.price)
      const delta = oldPrice > newPrice ? oldPrice - newPrice : newPrice - oldPrice
      if (delta) unchanged = false
      if (delta && delta * 1000000n >= oldPrice * priceLimit) {
        priceFlags++
        report('hold', 'price_change', sku, 'price', before.price, after.price,
          (newPrice > oldPrice ? 'Price increase' : 'Price decrease') + ' meets or exceeds the configured threshold.')
      }
    }
  }
  for (const sku of incoming.values.keys()) {
    if (previous.values.has(sku)) continue
    added++
    unchanged = false
    report('review', 'new_sku', sku, 'sku', 'Absent', 'Added', 'New SKU. Confirm the item belongs in this update.')
  }
  if (unchanged) report('hold', 'unchanged', '', 'feed', 'Previous', 'Same', 'All mapped values match. Check that the supplier sent a fresh export.')
  const status = holds.length ? 'hold' : reviews.length ? 'review' : 'clear'
  const issues = holds.concat(reviews).slice(0, MAX_ISSUES)
  return { status, previousCount, incomingCount, matched, missing, added, zeroed, priceFlags, invalid, unchanged, issues, totalIssues }
}

function csvCell(value) {
  let text = String(value ?? '')
  if (/^[\s\p{Cf}]*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(text)) text = "'" + text
  return '"' + text.replaceAll('"', '""') + '"'
}

export function issuesCSV(result) {
  const keys = ['severity', 'code', 'sku', 'field', 'before', 'after', 'detail']
  const rows = [keys, ...result.issues.map(issue => keys.map(k => issue[k]))]
  if (result.totalIssues > result.issues.length) rows.push([result.status === 'review' ? 'review' : 'hold', 'truncated', '', '', '', '',
    String(result.totalIssues - result.issues.length) + ' more issues omitted. Split the input into smaller matched batches for the full list.'])
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
