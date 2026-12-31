import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse, reconcile} from '../../skills/reconcile-stocktake/scripts/reconcile.mjs'

// These are fixed synthetic controls, not an importer for arbitrary POS output.
const fields = {sku:'Barcode',location:'Stock Location',qty:'Quantity'}
const floorFields = {sku:'SKU',location:'Location',qty:'Counted'}
function fixture(name, mapping=fields) {
  const text=readFileSync(new URL(name,import.meta.url),'utf8')
  const rows=[]
  const sheet=parse(text,(cells,n)=>rows.push({cells,n}))
  return {text,name,...sheet,mapping,records:rows.map(({n,cells})=>({n,row:Object.fromEntries(sheet.headers.map((h,i)=>[h,cells[i]]))}))}
}
const books=fixture('books.csv')
const floor=fixture('floor.csv',floorFields)

test('three rows per page still produced seven rows in the baseline CSV',()=>{
  assert.equal(books.rows,7)
  assert.equal(books.text.charCodeAt(0),0xfeff)
  assert.deepEqual(books.headers,['Item Name','Barcode','Category','Quantity','Low Sell Qty','Reorder Level','Stock Location','Wholesale Price','Retail Price','Subtotal'])
  assert.deepEqual(books.records.slice(0,2).map(({row})=>[row.Barcode,row['Stock Location'],row.Quantity,row['Low Sell Qty']]),[['000874','East','2','24'],['000874','West','1','12']])
})
test('hiding the location removed a key without removing any rows',()=>{
  const hidden=fixture('hidden.csv')
  assert.equal(hidden.rows,7)
  assert.equal(hidden.headers.includes('Stock Location'),false)
  assert.throws(()=>reconcile(hidden,floor),/Choose the SKU, location and quantity/)
})
test('a search narrowed the all-pages export to two lamps',()=>{
  const search=fixture('search.csv')
  assert.equal(search.rows,2)
  assert.deepEqual(search.headers,books.headers)
  assert.deepEqual(search.records.map(({row})=>[row.Barcode,row['Stock Location']]),[['LAMP-204','East'],['LAMP-204','West']])
})
test('a placeholder, a signed string, a decimal and a long identifier need different checks',()=>{
  const {records:r}=fixture('edge.csv')
  assert.equal(r[0].row.Barcode,"'-")
  assert.equal(r[1].row.Quantity,"'-2")
  assert.equal(r[2].row.Quantity,'2.50')
  assert.equal(r[3].row.Barcode,'12345678901234567890')
})
test('three shortages and an overage, plus a blank and an absent record',()=>{
  const r=reconcile(books,floor)
  assert.equal(r.compared,true)
  assert.equal(r.equal,1)
  assert.deepEqual(r.totals,{short:3,over:1,uncounted:2,unknown:0,identifier:0,duplicate:0,invalid:0})
  assert.deepEqual(r.exceptions.map(e=>[e.sku,e.location,e.expectedRecord,e.countRecord,e.finding]),[
    ['LAMP-204','East',4,4,'quantity_difference'],['000874','West',3,3,'explicit_zero'],
    ['BOWL-026','West',8,7,'quantity_difference'],['LAMP-204','West',5,5,'quantity_difference'],
    ['HOOK-007','East',7,null,'missing_count_row'],['TRAY-040','West',6,6,'blank_count']
  ])
})
test('comparing cases with loose units creates a false shortage of 22 in East',()=>{
  const mixed=reconcile({...books,mapping:{...fields,qty:'Low Sell Qty'}},floor)
  const row=mixed.exceptions.find(e=>e.sku==='000874' && e.location==='East')
  assert.deepEqual([row.expected,row.counted],['24','2'])
  assert.equal(BigInt(row.expected)-BigInt(row.counted),22n)
  assert.ok(!reconcile(books,floor).exceptions.some(e=>e.sku==='000874' && e.location==='East'))
})
test('check both sides at fictional confirmed unit costs, never fill a missing price or count with zero',()=>{
  // Values are independent test assumptions, in cents per confirmed unit.
  const costs=new Map([['000874',3600n],['LAMP-204',1850n],['HOOK-007',125n],['TRAY-040',800n]])
  const totals={short:0n,over:0n,unpriced:0,uncounted:0}
  const report=reconcile(books,floor)
  for(const item of report.exceptions){
    if(item.bucket==='uncounted'){totals.uncounted++;continue}
    assert.ok(['short','over'].includes(item.bucket))
    const price=costs.get(item.sku)
    if(price===undefined){totals.unpriced++;continue}
    assert.equal(floor.records[item.countRecord-2].row.Unit,item.sku==='000874'?'Case of 12':'Each')
    const qty=BigInt(item.counted)-BigInt(item.expected)
    totals[item.bucket]+=(qty<0n?-qty:qty)*price
  }
  assert.deepEqual(totals,{short:7300n,over:3700n,unpriced:1,uncounted:2})
})
