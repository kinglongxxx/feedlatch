import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
const home=fileURLToPath(new URL('../skills/reconcile-stocktake/',import.meta.url))
const exe=join(home,'scripts/run.mjs')
function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'stocktake sample '))
 t.after(()=>rmSync(dir,{force:true,recursive:true}))
 const f=name=>join(dir,name)
 const run=(...args)=>spawnSync(process.execPath,[exe,...args],{cwd:dir,timeout:5000,encoding:'utf8'})
 const results=()=>({summary:JSON.parse(readFileSync(f('out/summary.json'),'utf8')),sheet:readFileSync(f('out/recount.csv'),'utf8')})
 const expect=(a,b,...extra)=>{
  writeFileSync(f('books.csv'),a);writeFileSync(f('physical count.csv'),b)
  const r=run('--expected','books.csv','--counted','physical count.csv','--out','out',...extra)
  assert.deepEqual(readFileSync(f('books.csv')),Buffer.from(a));assert.deepEqual(readFileSync(f('physical count.csv')),Buffer.from(b))
  return r
 }
 return {run,f,results,expect}
}
const books='SKU,Location,Expected\n001,Front,2\n002,Front,0\n'
const actual='SKU,Location,Counted\n001,Front,2\n002,Front,0\n'
test('demo matches the published recount sheet and gives separate site totals',t=>{
 const {run,results}=setup(t)
 const r=run('--demo','--out','out')
 assert.equal(r.status,2,r.stderr)
 const {summary:s,sheet}=results()
 assert.equal(s.example,true);assert.equal(s.reviewRows,10)
 assert.deepEqual([s.counts.absentCountRows,s.counts.blankCountsWithExpectedRow,s.counts.explicitZeros],[3,1,2])
 assert.deepEqual(s.locations.map(a=>[a.shortUnits,a.overUnits]),[['5','0'],['0','2']])
 assert.equal(sheet,readFileSync(new URL('../stocktake-flow/fixtures/review.csv',import.meta.url),'utf8'))
})
test('agrees is separate from coverage, explicit zeros are counted',t=>{
 const {expect,results}=setup(t);assert.equal(expect(books,actual).status,0)
 const {summary:s,sheet}=results()
 assert.equal(s.status,'agrees');assert.equal(s.reviewRows,0);assert.equal(s.counts.explicitZeros,1)
 assert.equal(sheet.trim().split('\n').length,1)
})
test('mixed delimiters, ambiguous keys, text and high-precision units remain intact',t=>{
 const {expect,results}=setup(t)
 const r=expect('SKU;Depot;On hand (current);Memo\n001;W;999999999999999999;PRIVATE\n=1+1;W;2;private','SKU\tLocation\tCounted\n001\tW\t1\n=1+1\tW\t3\n1\tW\t2\n','--expected-location','Depot','--expected-qty','On hand (current)')
 assert.equal(r.status,2,r.stderr);const {summary:s,sheet}=results()
 assert.equal(s.counts.identifierHints,2);assert.equal(s.counts.unknownPairs,1)
 assert.equal(s.locations[0].shortUnits,'999999999999999998')
 assert.ok(sheet.includes("'=1+1"));assert.doesNotMatch(JSON.stringify(s)+sheet+r.stdout+r.stderr,/private/i)
})
test('duplicate pair stops the whole comparison, leaves only diagnostics',t=>{
 const {expect,results}=setup(t);assert.equal(expect(books,actual+'001,Front,4\n').status,3)
 const {summary:s}=results();assert.equal(s.compared,false);assert.equal(s.counts,null);assert.equal(s.locations,null);assert.equal(s.duplicateRows,1)
})
test('safeguards do not replace an existing review directory',t=>{
 const {expect,f}=setup(t);mkdirSync(f('out'));writeFileSync(f('out/summary.json'),'existing')
 assert.equal(expect(books,actual).status,3);assert.equal(readFileSync(f('out/summary.json'),'utf8'),'existing');assert.equal(existsSync(f('out/recount.csv')),false)
})
test('unreadable CSV, excessive size, invalid flags and inappropriate quantity never produce findings',t=>{
 const {expect,run,f}=setup(t)
 assert.equal(expect(books,Buffer.from([255,254,0])).status,3)
 assert.equal(expect(books,Buffer.alloc(1024*1024+1)).status,3)
 assert.equal(expect(books.replace('Expected','Available'),actual,'--expected-qty','Available').status,3)
 assert.equal(run('--demo','--out','out','--out','other').status,3)
 assert.equal(run('--demo','--out','out','--counted','PRIVATE.csv').status,3)
 assert.equal(run('--expected','books.csv','--counted','books.csv','--out','out','--expected-qty','Available','--counted-qty','Available').status,3)
 assert.equal(existsSync(f('out')),false)
})
test('inputs from the same ledger and mapping are rejected',t=>{
 const {expect,f}=setup(t);const v=books.replace('Expected','Qty')
 const r=expect(v,v,'--expected-qty','Qty','--counted-qty','Qty')
 assert.equal(r.status,3);assert.match(r.stderr,/separate/);assert.equal(existsSync(f('out')),false)
})
test('only plain input and output names in the working folder are accepted',t=>{
 const {run,f}=setup(t)
 writeFileSync(f('books.csv'),books);writeFileSync(f('floor.tsv'),actual)
 mkdirSync(f('nested'));writeFileSync(f('nested/other.csv'),books)
 const attempt=(a,b,out)=>run('--expected',a,'--counted',b,'--out',out)
 for(const bad of ['nested/other.csv',f('books.csv'),'../books.csv','C:\\work\\books.csv','books.csv:other.csv','AUX.csv','.hidden.csv','books.txt']){
  const r=attempt(bad,'floor.tsv','out')
  assert.equal(r.status,3);assert.match(r.stderr,/plain CSV/);assert.equal(existsSync(f('out')),false)
 }
 for(const out of [f('out'),'nested/test','../out','CON','out.']){
  const r=attempt('books.csv','floor.tsv',out)
  assert.equal(r.status,3);assert.match(r.stderr,/plain CSV/)
 }
 assert.equal(existsSync(f('nested/test')),false)
 assert.equal(attempt('books.csv','floor.tsv','out').status,0)
})
test('input links are refused before creating a report',async t=>{
 const {symlinkSync,linkSync}=await import('node:fs')
 const {run,f}=setup(t)
 writeFileSync(f('books.csv'),books);writeFileSync(f('floor.csv'),actual)
 const attempt=(a,b)=>run('--expected',a,'--counted',b,'--out','out')
 linkSync(f('books.csv'),f('copy.csv'))
 for(const filename of ['copy.csv','books.csv']){
  const r=attempt(filename,'floor.csv');assert.equal(r.status,3);assert.match(r.stderr,/unlinked/);assert.equal(existsSync(f('out')),false)
 }
 rmSync(f('copy.csv'))
 try{symlinkSync('floor.csv',f('same.csv'))}catch(e){if(e.code==='EPERM'&&process.platform==='win32'){t.diagnostic('Windows user cannot create test symlinks');return}throw e}
 const r=attempt('books.csv','same.csv')
 assert.equal(r.status,3);assert.match(r.stderr,/unlinked/);assert.equal(existsSync(f('out')),false)
 assert.equal(readFileSync(f('floor.csv'),'utf8'),actual)
})

test('selecting different columns in one physical file never establishes an independent count',t=>{
 const {run,f}=setup(t)
 writeFileSync(f('joint.csv'),'SKU,Location,Expected,Counted\n001,Front,2,2\n')
 const r=run('--expected','joint.csv','--counted','joint.csv','--out','out')
 assert.equal(r.status,3);assert.match(r.stderr,/separate files/)
 assert.equal(existsSync(f('out')),false)
})

test('proposed and current quantities cannot mask a shortage in a Chinese export',t=>{
 const {expect,results,f}=setup(t)
 const books='货号,地点,现货（当前）,现货（新值）\n001,东仓,12,10'
 const floor='货号,地点,实盘数量,现货（当前）\n001,东仓,10,12'
 const compare=(a,b)=>expect(books,floor,'--expected-sku','货号','--expected-location','地点','--expected-qty',a,
  '--counted-sku','货号','--counted-location','地点','--counted-qty',b)
 const proposed=compare('现货（新值）','实盘数量')
 assert.equal(proposed.status,3);assert.match(proposed.stderr,/expected input.*current on-hand/)
 assert.equal(existsSync(f('out')),false)
 const wrongCount=compare('现货（当前）','现货（当前）')
 assert.equal(wrongCount.status,3);assert.match(wrongCount.stderr,/counted input.*physical count/)
 assert.equal(existsSync(f('out')),false)
 const proper=compare('现货（当前）','实盘数量')
 assert.equal(proper.status,2,proper.stderr)
 const {summary,sheet}=results()
 assert.equal(summary.status,'review');assert.equal(summary.reviewRows,1)
 assert.equal(summary.counts.equalPairs,0);assert.equal(summary.locations[0].shortUnits,'2')
 assert.match(sheet,/"short","quantity_difference"/)
})

test('the skill and workflow use the same local engine and preserve manual quantity mappings',async()=>{
 const file=join(home,'scripts/reconcile.mjs')
 const workflow=new URL('../stocktake-flow/reconcile.mjs',import.meta.url)
 assert.equal(readFileSync(file,'utf8').replace(/\r\n/g,'\n'),readFileSync(workflow,'utf8').replace(/\r\n/g,'\n'))
 const {forbiddenQuantity}=await import('../skills/reconcile-stocktake/scripts/reconcile.mjs')
 for(const side of ['expected','counted']){
  for(const name of ['New on-hand','On hand (new)','现货（新值）','新现有量','已承诺库存','在途','可售库存']){
   assert.equal(forbiddenQuantity(name,side),true,name)
  }
  assert.equal(forbiddenQuantity('My units',side),false)
 }
 for(const name of ['库存现有量','当前现货','On hand (current)','Expected quantity']){
  assert.equal(forbiddenQuantity(name,'expected'),false,name)
  assert.equal(forbiddenQuantity(name,'counted'),true,name)
 }
 for(const name of ['盘点数量','实盘数量','Counted quantity','Qty counted']){
  assert.equal(forbiddenQuantity(name,'expected'),true,name)
  assert.equal(forbiddenQuantity(name,'counted'),false,name)
 }
})
