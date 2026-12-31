// Synthetic snapshots for a single store, currency and variant namespace.
import { compare } from '../engine.mjs'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const a='12345678901234567890', b='12345678901234567891'
assert.notEqual(a,b)
assert.equal(Number(a),Number(b)) // Numeric identifiers silently collide.
const read = side => readFile(new URL('../fixtures/long-ids-'+side+'.csv',import.meta.url),'utf8')
const prior=await read('before'), next=await read('after')
const report=compare(prior,next)
const changes=report.issues.map(({sku,code,before,after})=>[sku,code,before,after])
assert.deepEqual(changes, [[a,'price_change','19.90','1.99'],[b,'zero_stock','3','0']])
assert.equal(report.totalIssues,2)
assert.equal(report.status,'hold')
console.table(changes)
