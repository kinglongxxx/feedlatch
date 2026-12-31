import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtempSync, writeFileSync, readFileSync, rmSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const run = (...args) => spawnSync(process.execPath,[fileURLToPath(new URL('./run.mjs',import.meta.url)),...args])
test('standalone example has a review exit and matches the worksheet',()=>{
 const r=run()
 assert.equal(r.status,2)
 assert.deepEqual(r.stdout,readFileSync(new URL('./fixtures/review.csv',import.meta.url)))
})
test('real files, reordering and whitespace failures',()=>{
 const dir = mkdtempSync(join(tmpdir(),'stocktake-test-'))
 try{
  const a=join(dir,'a.csv'),b=join(dir,'b.csv')
  writeFileSync(a,'SKU,Location,Expected\n008,West,2\n008,East,0\n')
  writeFileSync(b,'SKU,Location,Counted\n008,East,0\n008,West,2\n')
  assert.equal(run(a,b).status,0)
  writeFileSync(b,'SKU,Location,Counted\n008,East,0\n008,West, 2\n')
  assert.equal(run(a,b).status,2)
  writeFileSync(b,'SKU,Location,Counted\n008,East\n')
  assert.equal(run(a,b).status,3)
  writeFileSync(a,'SKU,Location,Expected,Counted\n008,West,2,2\n')
  assert.equal(run(a,a).status,3)
  assert.match(run(a,a).stderr.toString(),/separate files/)
  assert.equal(run(a).status,3)
  assert.equal(run(a,dir).status,3)
 }finally{rmSync(dir,{recursive:true,force:true})}
})
