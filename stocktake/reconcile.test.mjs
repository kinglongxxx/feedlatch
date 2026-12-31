// Run with Node 22.18+ from the project root.
// node --test stocktake/reconcile.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { sample } from './example.ts'
import {
  inspectFile, forbiddenQuantity, mappingError, readSheet, reconcile, reviewCSV, maxBytes
} from './reconcile.ts'

const E = 'SKU,Location,Expected\n'
const C = 'SKU,Location,Counted\n'
const base = text => inspectFile(text,'expected','book.csv')
const floor = text => inspectFile(text,'counted','physical.csv')
const run = (a,b) => reconcile(base(E+a),floor(C+b))
const headers = ['review_bucket','finding','warehouse_label','item_reference','expected_record','count_record','evidence','follow_up','identifier_hint']

test('the browser demonstration has the exact pair counts and units as the release fixtures',()=>{
  for (const side of ['expected','counted']) {
    const path = new URL('./fixtures/stocktake-'+side+'.csv',import.meta.url)
    assert.equal(sample[side],readFileSync(path,'utf8'))
  }
  const a = base(sample.expected), b = floor(sample.counted)
  assert.equal(a.rows,9)
  assert.equal(b.rows,9)
  const r = reconcile(a,b)
  assert.equal(r.compared,true)
  assert.equal(r.equal,2)
  assert.deepEqual(r.totals,{short:2, over:1, uncounted:4, unknown:3, identifier:0, duplicate:0, invalid:0})
  assert.deepEqual(r.locations,[
    {location:'East',short:5n,over:0n,uncounted:2,unknown:2,zeros:1},
    {location:'West',short:0n,over:2n,uncounted:2,unknown:1,zeros:1},
  ])
  assert.equal(r.hints,4)
  assert.equal(r.zeros,2)
  assert.equal(r.exceptions.length,10)
  const csv = reviewCSV(r)
  const reviewExample = new URL('./fixtures/review.csv',import.meta.url)
  assert.deepEqual(Buffer.from(csv),readFileSync(reviewExample))
  assert.ok(csv.startsWith('\uFEFF"'+headers.join('","')+'"\r\n'))
  assert.ok(csv.includes('"\u002700124"'))
  assert.equal(csv.split('\r\n').length,12)
  assert.equal(a.text,sample.expected)
  assert.equal(b.text,sample.counted)
})

test('inventory remains separate by SKU and site, even when differences cancel',()=>{
  const r = run('A,E,8\nA,W,8\nB,W,10','A,W,11\nA,E,5\nB,E,10')
  assert.deepEqual(r.locations.map(x=>[x.short,x.over]),[[3n,0n],[0n,3n]])
  assert.equal(r.totals.unknown,1)
  assert.equal(r.totals.uncounted,1)
  assert.equal(r.totals.short,1)
  assert.equal(r.totals.over,1)
})

test('zero, empty, absent and unrecognized records remain distinct',()=>{
  const r = run('A,E,4\nB,E,4\nC,E,3\nD,E,0','B,E,\nC,E,0\nD,E,0\nX,E,\nY,E,0\nZ,E,10')
  assert.equal(r.totals.unknown,3)
  assert.equal(r.totals.uncounted,2)
  assert.equal(r.zeros,3)
  assert.equal(r.locations[0].short,3n)
  assert.equal(r.locations[0].over,0n)
  assert.equal(r.equal,1)
  assert.deepEqual(r.exceptions.map(row=>row.finding),['explicit_zero','missing_count_row','blank_count','no_expected_row','no_expected_row','no_expected_row'])
  assert.deepEqual(r.exceptions.map(row=>row.countRecord),[3,null,2,5,6,7])
  assert.match(r.exceptions[3].evidence,/Blank/)
  assert.match(r.exceptions[4].evidence,/Counted 0/)
})

test('same key can pass with zero or overage, numeric strings retain precision',()=>{
  const pass = run('a,X,5\nb,X,0','b,X,00\na,X,005')
  assert.deepEqual(pass.exceptions,[])
  assert.equal(pass.equal,2)
  assert.equal(pass.zeros,1)
  const r = run('a,X,0\nb,X,999999999999999999\nc,X,999999999999999999','a,X,6\nb,X,1\nc,X,0')
  assert.equal(r.locations[0].short,1999999999999999997n)
  assert.equal(r.locations[0].over,6n)
})

test('similar IDs produce hints only, including digit runs, Unicode and repeated aliases',()=>{
  for (const [a,b] of [['000,E','0,E'],['A002B,X','a2b,X'],['00124,West','124,west'],['A,WH001','A,WH1'],['Straße,DE','STRASSE,DE'],['ΑΒΣ,GR','αβς,GR']]) {
    const r = run(a+',3',b+',3')
    assert.equal(r.hints,2)
    assert.equal(r.totals.unknown,1)
    assert.equal(r.totals.uncounted,1)
    assert.equal(r.equal,0)
    assert.ok(r.exceptions.every(item=>item.hint))
  }
  const pairs = 'W-01,A,1\nw-1,A,4\nw-001,A,4'
  const r = run(pairs,pairs)
  assert.equal(r.totals.identifier,3)
  assert.equal(r.equal,3)
  assert.equal(r.hints,3)
  assert.equal(run('ı,X,2','I,X,2').hints,0)
})

test('tuple keys cannot collide through a separator or a JavaScript object property',()=>{
  const xs = '"A|B",C,5\nA,"B|C",4\n__proto__,constructor,8'
  assert.equal(run(xs,xs).equal,3)
})

test('duplicate SKU and location in either source blocks all variances',()=>{
  for (const [a,b] of [['A,E,1\nA,E,2\nX,W,9','A,E,3\nX,W,0'],['A,E,1\nX,W,9','A,E,1\nA,E,1\nX,W,0']]) {
    const r = run(a,b)
    assert.equal(r.compared,false)
    assert.equal(r.totals.duplicate,1)
    assert.match(r.exceptions[0].evidence,/record 2/)
    assert.equal(r.totals.short,0)
    assert.equal(r.zeros,0)
    assert.deepEqual(r.locations,[])
  }
})

test('ambiguous and malformed quantities block comparisons',()=>{
  for (const value of ['-2','3.5','2e5','2 ',' 2',' ','+3','$1','１２','1'.repeat(19),'Not stocked']) {
    const r = run('A,E,4','A,E,'+value)
    assert.equal(r.compared,false)
    assert.equal(r.exceptions[0].finding,'quantity')
  }
  assert.equal(run('A,E,','A,E,2').compared,false)
})

test('blank, hidden and oversized identifiers are rejected',()=>{
  for (const value of ['A\u200b','A\u00ad',' A','A ','','A'.repeat(257),'🤝'.repeat(257),'"A\nB"']) {
    assert.equal(run('SKU,E,2','SKU,'+value+',2').compared,false)
    assert.equal(run(value+',E,2','SKU,E,2').compared,false)
  }
  assert.equal(run('🤝'.repeat(256)+',E,2','🤝'.repeat(256)+',E,2').equal,1)
})

test('rejects short records, blank lines, encoding errors, unclosed quotes and header problems',()=>{
  for (const bad of ['',C,'SKU,Location,Counted,ＣＯＵＮＴＥＤ\nA,E,2,0','SKU,Location,Counted \nA,E,3',
    C+'A,E',C+'A,E,1,2',C+'"A,B,E,2',C+'A,E,1\n\n',C+'A,E,1\n\nX,D,2',C+'a"b,X,1',
    C+'"A"xx,D,4',C+'A,\u0000,2',C+'A,\uFFFD,2','SKU;Location,Counted\nA;B,0',
    '\n'+C+'A,E,2','SKU,Location,Counted,\u200egroup\nA,E,4,N']) {
    assert.throws(()=>floor(bad))
  }
  assert.throws(()=>readSheet(Uint8Array.from([0xC0,0xF5]).buffer,'expected','bad.csv'),/UTF-8/)
})

test('strict quantity mapping, ambiguous header choices and Shopify All states',()=>{
  const expected = base('SKU,Location,Available (not editable),On hand (current),On hand (new)\nA,M,1,7,9')
  assert.equal(expected.mapping.qty,'On hand (current)')
  assert.equal(reconcile(expected,floor(C+'A,M,7')).exceptions.length,0)
  for (const name of ['Available','available_qty','Available (not editable)','On hand (new)','Committed (not editable)','Incoming (not editable)']) {
    assert.equal(forbiddenQuantity(name,'expected'),true)
    const source = base('SKU,Location,'+name+'\nX,L,8')
    assert.equal(source.mapping.qty,'')
    source.mapping.qty = name
    assert.throws(()=>reconcile(source,floor(C+'X,L,8')),/on-hand/)
  }
  assert.equal(base('SKU,Location,Expected,On hand (current)\nA,A,5,6').mapping.qty,'')
  assert.ok(mappingError({...expected.mapping,qty:'SKU'},expected.headers,'expected'))
  assert.throws(()=>reconcile(expected,expected),/separate files/)
})

test('BOM, embedded newlines in unused fields, escaped quotes, mixed input types and manual mapping',()=>{
  const a = base('\uFEFF"Code";"Warehouse";"On hand";Note\r\n"Blue;bell";"Area ""A""";7;"one\ntwo"\r\n')
  const b = floor('Region|Product|Physical\n"Area ""A"""|"Blue;bell"|7')
  a.mapping.sku='Code'
  b.mapping={sku:'Product',location:'Region',qty:'Physical'}
  assert.equal(reconcile(a,b).equal,1)
  const tsv = floor('SKU\tLocation\tCounted\nA\tStock\t2')
  assert.equal(reconcile(base(E+'A,Stock,2'),tsv).equal,1)
})

test('spreadsheet protection and review-only schema',()=>{
  const csv = reviewCSV(run('=SUM(),+X,3\n"@A,""safe""",－HQ,4','"@A,""safe""",－HQ,1\n=SUM(),+X,1'))
  assert.ok(csv.includes('"\u0027=SUM()"'))
  assert.ok(csv.includes('"\u0027+X"'))
  assert.ok(csv.includes('"\u0027@A,""safe"""'))
  assert.ok(csv.includes('"\u0027－HQ"'))
  assert.doesNotMatch(csv.split('\n')[0],/"(?:sku|location|qty|expected|counted|adjustment|delta)"/i)
})

test('5 MiB, 256 columns and 50,000 records are enforced, all 50,000 exceptions are downloadable',()=>{
  assert.throws(()=>readSheet(new ArrayBuffer(maxBytes+1),'counted','too-large.csv'),/5 MiB/)
  assert.throws(()=>floor(C+'A,E,'+'é'.repeat(maxBytes/2)),/5 MiB/)
  assert.throws(()=>floor(Array.from({length:257},(_,i)=>'n'+i).join(',')+'\n'),/256 columns/)
  const a = Array.from({length:50000},(_,i)=>'SKU'+i+',L,1').join('\n')
  const b = a.replaceAll(',1',',0')
  assert.throws(()=>floor(C+b+'\nNEXT,L,2'),/50,000/)
  const r = run(a,b)
  assert.equal(r.exceptions.length,50000)
  assert.equal(r.locations[0].short,50000n)
  const csv = reviewCSV(r)
  assert.equal(csv.split('\r\n').length,50002)
  assert.ok(csv.includes('SKU49999'))
})

test('a single sheet with both quantity columns is not an independent stocktake',()=>{
  const text='SKU,Location,Expected,Counted\nA,North,2,2'
  const a=inspectFile(text,'expected','same.csv')
  const b=inspectFile(text,'counted','same.csv')
  assert.notEqual(a.mapping.qty,b.mapping.qty)
  assert.throws(()=>reconcile(a,b),/separate files/)
  const c=inspectFile(text.replace('2,2','2,1'),'counted','same.csv')
  assert.equal(reconcile(a,c).totals.short,1)
})

test('never count a proposed or sellable quantity as the reference or physical observation',()=>{
  const header='现货（当前）'
  const book=base('货号,地点,传入库存量（不可编辑）,不可售（不可编辑）,已承诺（不可编辑）,可售（不可编辑）,'+header+',现货（新值）\n001,东仓,1,0,2,10,12,10')
  const count=floor('货号,地点,实盘数量\n001,东仓,10')
  assert.deepEqual(book.mapping,{sku:'货号',location:'地点',qty:header})
  assert.deepEqual(count.mapping,{sku:'货号',location:'地点',qty:'实盘数量'})
  assert.equal(reconcile(book,count).locations[0].short,2n)
  for(const qty of book.headers.slice(2).filter(n=>n!==header)){
    for(const side of ['expected','counted']) assert.equal(forbiddenQuantity(qty,side),true,qty)
    assert.throws(()=>reconcile({...book,mapping:{...book.mapping,qty}},count),/on-hand/)
  }
  for(const qty of ['On hand (current)','qty_on_hand','On hand','Current-On-Hand','账面库存',header,'Expected Quantity']) {
    assert.equal(forbiddenQuantity(qty,'counted'),true,qty)
    assert.equal(forbiddenQuantity(qty,'expected'),false,qty)
  }
  for(const qty of ['Counted Quantity','Quantity Counted','Qty_Counted','盘点数量','实盘数量','Physical Count']) {
    assert.equal(forbiddenQuantity(qty,'expected'),true,qty)
    assert.equal(forbiddenQuantity(qty,'counted'),false,qty)
  }
  assert.equal(base('SKU,Location,现货（当前）,On hand (current)\nA,M,12,10').mapping.qty,'')
  assert.equal(base('SKU,Location,现货（新值）\nA,M,10').mapping.qty,'')
  assert.equal(floor('SKU,Location,现货（当前）\nA,M,10').mapping.qty,'')
  for(const qty of ['Qty','Observed']) for(const side of ['expected','counted']) assert.equal(forbiddenQuantity(qty,side),false)
})

test('both one-row examples show the same short quantity and preserve the SKU',()=>{
  for(const suffix of ['', '-zh']){
    const get=stem=>readFileSync(new URL('./current/'+stem+suffix+'.csv',import.meta.url),'utf8')
    const result=reconcile(base(get('levels')),floor(get('count')))
    assert.equal(result.exceptions.length,1)
    assert.equal(result.exceptions[0].sku,'00124')
    assert.equal(result.exceptions[0].location,suffix?'东仓':'East')
    assert.equal(result.locations[0].short,2n)
    assert.equal(result.exceptions[0].expectedRecord,2)
    assert.equal(result.exceptions[0].countRecord,2)
  }
})
