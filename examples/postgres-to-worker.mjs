// Reproduce with Node 24+ in an empty directory containing this file.
// npm install --ignore-scripts --no-save @electric-sql/pglite@0.6.3 miniflare@4.20260515.0
// node postgres-to-worker.mjs
// Keep the generated JSON as text until it reaches the local Worker.
// Converting an ID back to a string after parsing is too late.
// The units total is a control. It does not check identity or deduplicate retries.
// A duplicate row is a separate policy question, even with text IDs.
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { Miniflare } from 'miniflare'

const engine = new PGlite()
const mf = new Miniflare({
  modules: true, compatibilityDate: '2026-03-01',
  script: `export default {async fetch(request){
    const rows = await request.json()
    const ids = rows.map(r => r.record_id)
    return Response.json({
      ids: ids.map(String),
      distinct: new Set(ids).size,
      total: rows.reduce((a,b) => a+b.units,0),
      allTextIds: ids.every(k=>typeof k==='string' && k.length>0)
    })
  }}`,
})
const expected = ['9007199254740992','9007199254740993']
try {
  const {rows:[out]} = await engine.query(`
    with entries(record_id,units) as (values
        (9007199254740992::bigint, 40), (9007199254740993::bigint, 25))
    select count(distinct record_id)::int as distinct_ids,
      json_agg(json_build_object('record_id',record_id,'units',units) order by record_id)::text as numeric_wire,
      json_agg(json_build_object('record_id',record_id::text,'units',units) order by record_id)::text as textual_wire
    from entries`)
  assert.equal(out.distinct_ids, 2)
  assert.ok(expected.every(id => out.numeric_wire.includes(id) && out.textual_wire.includes(id)))
  const read = async body => (await mf.dispatchFetch('http://example.test/fixture', {
    method:'POST', headers:{'content-type':'application/json'}, body
  })).json()
  const numeric = await read(out.numeric_wire)
  const textual = await read(out.textual_wire)
  assert.deepEqual(numeric,{ids:[expected[0],expected[0]],distinct:1,total:65,allTextIds:false})
  assert.deepEqual(textual,{ids:expected,distinct:2,total:65,allTextIds:true})
  const retry=await read(JSON.stringify([...JSON.parse(out.textual_wire),JSON.parse(out.textual_wire)[0]]))
  assert.equal(retry.distinct,2)
  assert.equal(retry.ids.length,3)
  assert.equal(retry.ids[2],retry.ids[0])
  console.log(JSON.stringify({databaseCount:out.distinct_ids,numeric,textual,retry,
    caveat:'Synthetic IDs and units only. Runs against local PGlite and Miniflare. No remote database, money or real client endpoint.'},null,2))
} finally {
  await mf.dispose()
  await engine.close()
}
