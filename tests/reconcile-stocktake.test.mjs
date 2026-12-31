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
