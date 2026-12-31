import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, mkdtempSync, writeFileSync, rmSync, symlinkSync, linkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
const argv = fileURLToPath(new URL('../examples/offers/check.mjs',import.meta.url))
const heading = 'sku\tasin\tprice\tquantity\tBusiness Price\n'
const row = '000124\tDEMO000001\t20.00\t4\t10.00\n'
const base = heading+row
const setup = t => {
  const cwd = mkdtempSync(join(tmpdir(),'two reports '))
  t.after(()=>rmSync(cwd,{force:true,recursive:true}))
  const local = n=>join(cwd,n)
  const run = (...args) => {
    const res = spawnSync(process.execPath,[argv,...args],{cwd,encoding:'utf8',timeout:15000,maxBuffer:5000000})
    assert.ifError(res.error)
    return { exit:res.status,...JSON.parse(res.status===3?res.stderr:res.stdout) }
  }
  const check = (a,b) => {
    writeFileSync(local('early.txt'),a)
    writeFileSync(local('late.tsv'),b)
    const result = run('--same-store-fbm','early.txt','late.tsv')
    assert.deepEqual(readFileSync(local('early.txt')),Buffer.from(a))
    assert.deepEqual(readFileSync(local('late.tsv')),Buffer.from(b))
    return result
  }
  return {run, check, local}
}
test('five findings from equal-length exports, with source records and a separate return above zero', t=>{
  const {run} = setup(t)
  const r = run('--demo')
  assert.deepEqual([r.exit,r.demo,r.total,r.omitted,r.earlierRows,r.laterRows],[2,true,5,0,5,5])
  assert.deepEqual(r.findings.map(v=>[v.code,v.sku,v.earlierRecord,v.laterRecord]),[
    ['price_change','000124',2,2],['zero_stock','CLAY-02',3,3],['missing_sku','CAP-5',6,null],
    ['new_sku','PIN-6',null,6],['positive_after_zero','STAND-9',4,4]])
  assert.equal(r.findings[4].after,'7')
})
test('unusual column order is fine, an extra business price is ignored',t=>{
  const {check}=setup(t)
  const r=check(base,'\ufeffquantity\tBusiness Price\tprice\tasin\tsku\r\n3\t99.00\t20.00\tDEMO000001\t000124\r\n')
  assert.deepEqual([r.exit,r.status,r.total],[0,'no_selected_flags',0])
  assert.equal(check(base,base.replace('10.00','18.00')).findings[0].code,'unchanged')
})
test('exactly 25 percent and 18-digit quantities',t=>{
  const {check}=setup(t)
  assert.equal(check(base,base.replace('20.00','15.00')).findings[0].code,'price_change')
  assert.equal(check(base,base.replace('20.00','15.01')).total,0)
  const r=check(base.replace('\t4\t','\t00\t'),base.replace('\t4\t','\t999999999999999999\t'))
  assert.equal(r.findings[0].after,'999999999999999999')
})
test('fail closed on changed ASIN, blank quantities, duplicate seller SKU and bad price',t=>{
  const {check}=setup(t)
  for(const b of [base.replace('DEMO000001','DEMO000002'),base.replace('\t4\t','\t\t'),base+row,base.replace('20.00','20,00'),base.replace('DEMO000001','X')]) {
    const r=check(base,b)
    assert.equal(r.exit,3)
    assert.equal(r.findings,undefined)
  }
})
test('reject other formats and invalid encodings',t=>{
  const {check}=setup(t)
  for(const b of [base.replace('sku','seller-sku'),base.replace('Business Price','fulfillment-channel'),base.replace('sku','商品编码'),base.replaceAll('\t',','),heading,base.replace('sku',' sku'),base.replace('000124','"000124"'),'\n'+base,Buffer.from([255,254,0,0])]) {
    assert.equal(check(base,b).exit,3)
  }
})
test('plain regular files, different snapshots and explicit scope are required',t=>{
  const {run,check,local}=setup(t)
  check(base,base)
  assert.equal(run('early.txt','late.tsv').exit,3)
  symlinkSync(local('early.txt'),local('link.tsv'))
  for (const b of ['early.txt','link.tsv','../early.txt','./late.tsv','other.tsv']) assert.equal(run('--same-store-fbm','early.txt',b).exit,3)
  linkSync(local('early.txt'),local('hard.tsv'))
  assert.equal(run('--same-store-fbm','early.txt','late.tsv').exit,3)
})
test('large omitted findings are always explicit',t=>{
  const {check}=setup(t)
  const files=(n)=>heading+Array.from({length:5001},(_,i)=>'A'+i+'\tDEMO000007\t30.00\t'+n+'\t12\n').join('')
  for(const [a,b] of [[0,2],[9,0]]){
    const r=check(files(a),files(b))
    assert.deepEqual([r.exit,r.total,r.findings.length,r.omitted],[2,5001,5000,1])
  }
})
