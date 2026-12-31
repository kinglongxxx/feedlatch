import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspect, compare, issuesCSV } from './engine.mjs'

const table = (...rows) => ['SKU,Qty,Price', ...rows].join('\r\n')
const codes = report => report.issues.map(i => i.code)
const before = table('001,5,20', '002,2,50')
const decimal = (original, candidate, options) => compare(table('x,2,' + original), table('x,1,' + candidate), options)

test('browser API detects BOM, delimiters, quoted commas, escaped quotes and embedded lines', () => {
  for (const delimiter of [',', ';', '\t']) {
    const record = (...values) => values.join(delimiter)
    const input = '\ufeff' + [
      record('Variant SKU', 'Variant Inventory Qty', 'Variant Price', '"a,b;c\td"'),
      record('"001"', '3', '2.50', '"Big ""red""\r\nspoon"'),
      record('002', '6', '"4.50"', '"\tfork"')
    ].join('\r\n') + '\r\n'
    assert.deepEqual(inspect(input), {
      headers: ['Variant SKU', 'Variant Inventory Qty', 'Variant Price', 'a,b;c\td'],
      rows: 2, delimiter,
      mapping: { sku: 'Variant SKU', qty: 'Variant Inventory Qty', price: 'Variant Price' }
    })
    assert.deepEqual(codes(compare(input, table('001,2,2.50', '002,5,4.50'))), [])
  }
})

test('custom mapping is per-file and leading zeroes, case and prototype-like names survive', () => {
  const prior = 'Code;Count;Unit\r001;5;1.45\r1;7;9\rA;8;5\ra;9;6\r__proto__;2;7'
  const newer = 'Item\tLeft\tAmount\n001\t0\t1.45\n1\t1\t9\nA\t8\t5\na\t9\t6\n__proto__\t1\t7'
  const result = compare(prior, newer, {
    previous: { sku: 'Code', qty: 'Count', price: 'Unit' },
    incoming: { sku: 'Item', qty: 'Left', price: 'Amount' }
  })
  assert.equal(result.matched, 5)
  assert.equal(result.issues[0].sku, '001')
  assert.equal(result.status, 'hold')
  assert.deepEqual(codes(result), ['zero_stock'])
})

test('demo identifies missing items, a zero, two price moves and the row threshold', () => {
  const old = table('LAMP-204,38,49.00','DESK-110,12,249.00','TRAY-040,64,32.00','HOOK-007,128,6.50','BOWL-026,30,18.00',
    'VASE-102,23,39.00','RUG-308,8,129.00','00124,72,8.00','CHAIR-510,15,149.00','SHELF-611,22,89.00')
  const fresh = table('LAMP-204,36,4.90','DESK-110,0,249.00','TRAY-040,62,40.00','HOOK-007,122,6.50','BOWL-026,30,18.00',
    'VASE-102,25,39.00','RUG-308,7,129.00','00124,64,8.00')
  const { issues, ...summary } = compare(old, fresh)
  assert.deepEqual(summary, { status: 'hold', previousCount: 10, incomingCount: 8, matched: 8, missing: 2,
    added: 0, zeroed: 1, priceFlags: 2, invalid: 0, unchanged: false, totalIssues: 6 })
  assert.deepEqual(issues.map(i => i.code), ['row_drop','price_change','zero_stock','price_change','missing_sku','missing_sku'])
  assert.deepEqual(codes(compare(old, fresh, { pricePct: 25.0001, dropPct: 20.0001 })),
    ['price_change','zero_stock','missing_sku','missing_sku'])
})

test('unchanged mapped values ignore regenerated timestamps, order and numeric padding', () => {
  const newer = 'SKU,Qty,Price,generated_at\n002,02,50.00,2027-01-01\n001,05,020.000,2027-01-01'
  const result = compare(before, newer)
  assert.equal(result.unchanged, true)
  assert.equal(result.status, 'hold')
  assert.deepEqual(codes(result), ['unchanged'])
})

test('new SKU requires review, matched changes below threshold can be clear', () => {
  const added = compare(before, before + '\n003,0,10')
  assert.equal(added.status, 'review')
  assert.equal(added.added, 1)
  assert.deepEqual(codes(added), ['new_sku'])
  const clean = compare(before, table('001,6,24.99', '002,9,38.50'))
  assert.equal(clean.status, 'clear')
  assert.equal(clean.totalIssues, 0)
})

test('header-only files hold including empty baseline or both empty', () => {
  assert.equal(inspect(table()).rows, 0)
  for (const pair of [[before,table()], [table(),before], [table(),table()]]) {
    const result = compare(...pair)
    assert.equal(result.status, 'hold')
    assert.ok(codes(result).includes('empty_feed'))
    assert.equal(result.unchanged, false)
  }
  assert.equal(compare(before, table()).missing, 2)
})

test('percentages are inclusive, decimal and exact past JavaScript number precision', () => {
  assert.equal(decimal('0.04', '0.03').priceFlags, 1)
  assert.equal(decimal('0.04', '0.05').priceFlags, 1)
  assert.equal(decimal('0.04', '0.03000001').priceFlags, 0)
  assert.equal(decimal('800000000000000000', '600000000000000000.00000001').priceFlags, 0)
  assert.equal(decimal('800000000000000000', '600000000000000000').priceFlags, 1)
  assert.equal(decimal('10', '10.00001', { pricePct: 0 }).priceFlags, 1)
  assert.equal(decimal('10', '10', { pricePct: 0, dropPct: 0 }).status, 'clear')
  assert.equal(decimal('10', '10.5', { pricePct: '5.0000' }).priceFlags, 1)
})

test('price is optional only when both sides agree', () => {
  const noPrice = 'SKU,Qty\n001,6\n002,2'
  assert.equal(compare(noPrice, 'SKU,Qty\n001,0\n002,2').zeroed, 1)
  assert.throws(() => compare(before, noPrice), /price column in both/i)
  assert.equal(compare(before, noPrice, { previous: { price: '' }, incoming: { price: '' } }).status, 'clear')
})

test('rejects malformed or ambiguous structure and unsafe mappings', () => {
  for (const text of ['', '\ufeff', '  ', 'a', 'SKU;qty,price', 'a,', 'SKU,,qty', 'SKU, sku ,Qty',
    'x,y\n1,2,', 'x,y\n1','"SKU,Qty', 'x,y\n"1" ,2', 'x,y\n1,"2', 'x,y\n1,"2"foo',
    'x,y\n1,a"b', 'SKU,Qty\n\x00,1', 'sku,qty\n\ufffd,2', 'sku,qty\n\ud800,2']) {
    assert.throws(() => inspect(text), Error, JSON.stringify(text))
  }
  const both = 'SKU,Quantity,Available,Price,Cost\n001,5,0,20,19'
  assert.deepEqual(inspect(both).mapping, { sku: 'SKU', qty: '', price: '' })
  assert.throws(() => compare(before, both), /several possible/)
  assert.throws(() => compare(before, 'Name,Qty\nA,2'), /sku column/)
  assert.throws(() => compare(before, 'SKU,Price\n001,2'), /qty column/)
  assert.throws(() => compare(before, before, { previous: { qty: 'SKU' } }), /distinct/)
  assert.throws(() => compare(before, before, { previous: { sku: 'Wrong' } }), /sku column/)
  assert.throws(() => compare(before, before, { incoming: null }), /mapping/)
  assert.throws(() => compare(before, before, null), /Options/)
})

test('invalid thresholds never yield an accidental clear', () => {
  for (const n of [NaN, -1, Infinity, '0.00001', null, [], {}, '', true, '20%', '0x10', '10e2']) {
    assert.throws(() => compare(before,before,{ pricePct: n }), /pricePct/)
    assert.throws(() => compare(before,before,{ dropPct: n }), /dropPct/)
  }
  assert.throws(() => compare(before,before,{ dropPct: 101 }), /dropPct/)
})

test('duplicate rows on either side hold, preserve first record and are counted once per bad row', () => {
  const bad = table('001,5,20','001,4,22','002,2,50','001,3,21')
  for (const pair of [[before,bad],[bad,before]]) {
    const result = compare(...pair)
    assert.equal(result.invalid, 3)
    assert.equal(result.status,'hold')
    assert.ok(result.issues.some(i => i.code === 'duplicate_sku' && i.detail.includes('record 2')))
    assert.equal(result.unchanged,false)
  }
  assert.equal(compare(before, table('001,,20','001,5,20','002,2,50')).invalid,2)
})

test('missing SKU, invisible characters, invalid quantities and invalid prices all block', () => {
  const incoming = table(',5,20', ' 002,1,50', '1\u200b,1,2', '003,,', '004,-1,0', '005,3.0,1e2', '006,1e3,"1,000"', '007,+1,$5')
  const result = compare(before, incoming)
  assert.equal(result.status,'hold')
  assert.equal(result.invalid,8)
  for (const code of ['blank_sku','invalid_sku','invalid_qty','invalid_price']) assert.ok(codes(result).includes(code))
  assert.equal(result.issues.filter(i => i.code === 'invalid_qty').length, 5)
  assert.equal(result.issues.filter(i => i.code === 'invalid_price').length, 5)
})

test('export quotes cells, doubles quotes and neutralizes dangerous prefixes in every field', () => {
  const dangerous = ['=1+1','+1','-7','@A','\t5','\nX','\rX',' \u200b=FORMULA','＋１','＝x','＠A','－x']
  for (const value of dangerous) {
    const csv = issuesCSV({ issues: [{sku:value,before:value,after:value,detail:value}], totalIssues:1 })
    assert.equal(csv.split('"\'' + value + '"').length,5)
  }
  const csv = issuesCSV(compare(table('"a""b,c",3,7'),table('"a""b,c",0,7')))
  assert.ok(csv.startsWith('\ufeff"severity"'))
  assert.ok(csv.includes('"a""b,c"'))
  assert.ok(csv.endsWith('\r\n'))
})

test('caps issue list with accurate aggregate counts and explicit export notice', () => {
  const rows = Array.from({length: 50001}, (_, i) => i + ',2,3')
  assert.throws(() => inspect(table(...rows)), /50,000/)
  const full = table(...rows.slice(0,50000))
  assert.equal(inspect(full).rows,50000)
  const result = compare(full,table())
  assert.equal(result.missing,50000)
  assert.equal(result.totalIssues,50001)
  assert.equal(result.issues.length,5000)
  assert.match(issuesCSV(result), /45001 more issues omitted/)
})

test('UTF-8 byte limit and column limit are checked before processing large inputs', () => {
  const full = 'sku,qty\nx,'
  assert.equal(inspect(full + 'a'.repeat(5*1024*1024 - full.length)).rows, 1)
  assert.throws(() => inspect(full + 'a'.repeat(5*1024*1024)), /5 MiB/)
  assert.throws(() => inspect(full + '键'.repeat(1800000)), /5 MiB/)
  assert.throws(() => inspect(Array.from({length:513}, (_,i)=>String(i)).join(',')), /512 columns/)
})

test('padded numeric fields, oversized identifiers and hidden formatting do not pass', () => {
  const long = 'a'.repeat(257)
  const report = compare(before, table('001,5 ,20','002,2, 50',long + ',4,4','\u2060item,4,4'))
  assert.equal(report.invalid,4)
  assert.ok(codes(report).includes('invalid_qty'))
  assert.ok(codes(report).includes('invalid_price'))
  assert.equal(report.issues.filter(i => i.code === 'invalid_sku').length,2)
  assert.ok(report.issues.some(i => i.sku.endsWith('…')))
  assert.throws(() => inspect(long + ',price'), /256/)
  assert.throws(() => inspect('sku,qty\u200b'), /hidden/)
})

test('paths through escaped quotes remain correct across chunk boundaries', () => {
  const quotes = '""'.repeat(24000)
  const data = 'SKU,Qty,Price,Note\n"abc""def",10,1.30,"' + quotes + 'end"'
  const updated = data.replace(',10,', ',0,')
  const result = compare(data, updated)
  assert.equal(result.issues[0].sku, 'abc"def')
  assert.equal(result.zeroed, 1)
})

test('deterministic mixed-delimiter records retain quoted data across round trips', () => {
  let state = 0x7f39af05
  function random(max) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state % max
  }
  const choose = list => list[random(list.length)]
  const note = () => Array.from({ length: random(100) }, () =>
    choose([';', '💡', '卷', '"', '"', '\t', ',', '\n', '\r', '/', '@', '\r\n', ' ', '1', 'x', ''])).join('')
  const cell = value => '"' + String(value).replaceAll('"', '""') + '"'
  for (let round = 0; round < 1000; round++) {
    const rows = 1 + random(25)
    function csv(qty) {
      const delimiter = choose([';', ',', '\t'])
      const newline = choose(['\r', '\n', '\r\n'])
      return [['SKU', 'Qty', 'Price', 'Description'], ...Array.from({ length: rows }, (_, i) =>
        ['00' + i, qty, '5.17', note()])].map(r => r.map(cell).join(delimiter)).join(newline)
    }
    const result = compare(csv(7), csv(0))
    assert.equal(result.zeroed, rows)
    assert.equal(result.matched, rows)
    assert.equal(inspect(issuesCSV(result)).rows, rows)
  }
})
