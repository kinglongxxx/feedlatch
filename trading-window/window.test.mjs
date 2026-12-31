// SPDX-License-Identifier: MIT
// Copyright (c) 2026 FeedLatch contributors
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeTime, reconcileWindow } from './window.mjs'

const stamp = hhmm => '2026-12-31T' + hhmm
const move = (id, hhmm, delta) => ({ id, at: stamp(hhmm), delta })
const example = {
  opening: 12, counted: 11, closing: 9,
  start: stamp('09:00'), countAt: stamp('12:00'), end: stamp('17:00'),
  moves: [move('A', '10:00', '-1'), move('B', '13:00', -2)],
}
const run = overrides => reconcileWindow({ ...example, ...overrides })
function rejected(overrides, field, code) {
  const result = run(overrides)
  assert.deepEqual(Object.keys(result), ['ok', 'errors'])
  assert.equal(result.ok, false)
  assert.ok(result.errors.some(row => row.field === field && row.code === code), JSON.stringify(result))
  assert.ok(result.errors.every(row => typeof row.message === 'string' && row.message.length))
}

test('the 12 → 11 → 9 example reconciles both snapshots without a discrepancy', () => {
  assert.deepEqual(run({}), {
    ok: true, before: -1, after: -2, expectedAtCount: 11, countVariance: 0,
    projectedClosing: 9, expectedClosing: 9, bookVariance: 0, closingDifference: 0, flags: [],
  })
})

test('all three differences use separate baselines and signed arithmetic', () => {
  assert.deepEqual(run({
    opening: '00012', counted: 13, closing: '007',
    moves: [move('B','13:25','-6'), move('A','11:30','+2'), move('C','16:01',1)],
  }), {
    ok: true, before: 2, after: -5, expectedAtCount: 14, countVariance: -1,
    projectedClosing: 8, expectedClosing: 9, bookVariance: -2, closingDifference: 1, flags: [],
  })
  const offsetting = run({ counted: 10, closing: 8 })
  assert.equal(offsetting.closingDifference, 0)
  assert.equal(offsetting.countVariance, -1)
  assert.equal(offsetting.bookVariance, -1)
})

test('no moves is valid, including the earliest possible time and zero stock', () => {
  const result = run({
    opening: 0, counted: '0', closing: 0, moves: [],
    start: '0001-01-01T00:00', countAt: '0001-01-01T00:01', end: '0001-01-01T00:02',
  })
  assert.deepEqual(result, { ok:true, before:0, after:0, expectedAtCount:0, countVariance:0,
    projectedClosing:0, expectedClosing:0, bookVariance:0, closingDifference:0, flags:[] })
})

test('strict proleptic Gregorian parsing rejects normalized dates, offsets and subminutes', () => {
  for (const text of ['0001-01-01T00:00','0096-02-29T04:05','2000-02-29T23:59',
    '2024-02-29T12:15','2400-02-29T23:59','9999-12-31T23:59']) assert.equal(normalizeTime(text), text)
  for (const raw of [null, [], {}, 0, true, '', '2024-2-29T12:15','0000-01-01T00:00',
    '1900-02-29T01:00','2100-02-29T01:00','2025-02-29T01:00','2024-02-30T15:00',
    '2024-04-31T23:59','2024-02-00T00:30','2024-13-01T00:00','2024-00-01T00:00',
    '2024-02-29T24:00','2024-02-29T00:60','2024-02-29t00:00','2024-02-29 00:00',
    '2024-02-29T00:00Z','2024-02-29T00:00+08:00','2024-02-29T00:00:00',
    '2024-02-29T00:00\n',' 2024-02-29T00:00','２０２４-02-29T00:00']) {
    assert.equal(normalizeTime(raw), null)
  }
  for (const field of ['start','countAt','end']) rejected({ [field]: '2025-02-29T00:00' }, field, 'invalid_time')
  rejected({moves:[move('A','12:00:01',1)]}, 'moves[0].at', 'invalid_time')
})

test('seven local days inclusive across leap day, century and year boundaries', () => {
  for (const [start, countAt, day] of [
    ['0099-12-28T13:00','0100-01-01T00:01','0100-01-04'],
    ['2000-02-25T13:00','2000-02-29T00:01','2000-03-03'],
    ['2100-02-25T13:00','2100-02-28T00:01','2100-03-04'],
    ['2026-03-04T13:00','2026-03-08T02:05','2026-03-11'],
    ['9999-12-24T13:00','9999-12-28T00:01','9999-12-31'],
  ]) {
    const input = { start, countAt, moves: [] }
    assert.equal(run({...input, end: day+'T13:00'}).ok, true)
    rejected({...input, end: day+'T13:01'}, 'end', 'window_too_long')
  }
})

test('snapshot order is strict and all boundary or outside moves are rejected', () => {
  for (const countAt of [example.start, stamp('08:59')]) rejected({countAt},'countAt','count_order')
  for (const end of [example.countAt, stamp('11:59')]) rejected({end},'end','end_order')
  for (const time of ['09:00','12:00','17:00']) rejected({moves:[move('A',time,1)]},'moves[0].at','boundary_minute')
  for (const time of ['08:59','17:01']) rejected({moves:[move('A',time,-1)]},'moves[0].at','outside_window')
  const result = run({ moves: [move('A','09:01',1),move('B','11:59',2),move('C','12:01',3),move('D','16:59',4)] })
  assert.equal(result.before,3)
  assert.equal(result.after,7)
})

test('stocks accept unsigned digits and numbers within bounds only', () => {
  for (const field of ['opening','counted','closing']) {
    for (const value of ['0', '000000001', '999999999', 0, 999999999]) assert.equal(run({ [field]: value }).ok,true)
    for (const value of [false, true, null, undefined, [], {}, 1n, Infinity, NaN, -1, 0.1, 1000000000,
      '', '-0', '+1', '-1','1e2', '1.0','1,000','0000000001','0000000000','１２','1\n',' 2','2 ','1000000000','0x10']) {
      rejected({[field]:value},field,'invalid_stock')
    }
  }
})

test('moves require nonzero integer quantities with an optional sign on text', () => {
  for (const delta of [1,-1,999999999,-999999999,'1','+1','-1','+00002','-099999999']) {
    assert.equal(run({moves:[move('X','10:00',delta)]}).before, Number(delta))
  }
  for (const delta of [0,-0,'0','-0','+0','+000','+0000000001','-0000000001','0000000001','1.0','1e2','--1','‒1',' +1','1\n','',false,[],{},null,Infinity,NaN,1n,0.2,1e9,-1e9,'-1000000000']) {
    rejected({moves:[move('X','10:00',delta)]},'moves[0].delta','invalid_delta')
  }
})

test('ID checks are exact, never echo input and catch duplicate or invisible keys', () => {
  const secret = 'private-example'
  const errors = run({moves:[move(secret,'09:45',1),move(secret,'10:00',-1)]}).errors
  assert.equal(errors[0].field,'moves[1].id')
  assert.equal(errors[0].code,'duplicate_id')
  assert.ok(!JSON.stringify(errors).includes(secret))
  for (const id of ['', 0, null, true, {}, ' A', 'A ', '\uFEFF', 'A\u200bB', 'A\tB', 'A\u2028B', 'A\uFFFDB', 'x'.repeat(65)]) {
    rejected({moves:[move(id,'10:10',1)]},'moves[0].id','invalid_id')
  }
  const ids = ['A','a','01','1','__proto__','constructor','入库-01','仓'.repeat(64)]
  assert.equal(run({moves:ids.map(id=>move(id,'09:01',1))}).before,ids.length)
})

test('invalid inputs never return partial arithmetic and report multiple independent problems', () => {
  for (const bad of [false,[],null,undefined,'bad']) assert.equal(reconcileWindow(bad).errors[0].code,'invalid_input')
  for (const moves of [null, undefined, {}, true]) rejected({moves},'moves','invalid_moves')
  for (const moves of [[null],[[]],new Array(1)]) rejected({moves},'moves[0]','invalid_move')
  const problems = run({opening:-1,closing:2.5,moves:[move('', '12:00', 0),move('A','08:57',1)]})
  assert.equal(problems.ok,false)
  assert.equal(problems.errors.length,6)
  assert.ok(!('expectedClosing' in problems))
})

test('up to 40 moves and arithmetic beyond 32-bit integers remain exact', () => {
  const moves = Array.from({length:40},(_,i)=>move(String(i),i<20?'09:30':'12:30',999999999))
  const result = run({opening:999999999,counted:999999999,closing:0,moves})
  assert.equal(result.before,19999999980)
  assert.equal(result.after,19999999980)
  assert.equal(result.expectedClosing,40999999959)
  assert.equal(result.bookVariance,-40999999959)
  assert.equal(result.projectedClosing,20999999979)
  rejected({moves:[...moves,move('41','14:00',-1)]},'moves','too_many_moves')
})

test('negative book and projected paths are independent even if later stock recovers', () => {
  const early = [move('out','09:11',-13),move('in','09:12',13)]
  const late = [move('out2','12:11',-5),move('in2','12:12',5)]
  assert.deepEqual(run({moves:early}).flags,['negative_book'])
  assert.deepEqual(run({counted:3,moves:late}).flags,['negative_projected'])
  assert.deepEqual(run({counted:3,moves:[...early,...late]}).flags,['negative_book','negative_projected'])
  assert.deepEqual(run({opening:1,counted:2,moves:late}).flags,['negative_book','negative_projected'])
})

test('same-minute values are netted without guessing their order or mutating input', () => {
  const moves = [move('late','13:45',2),move('minus','10:01',-13),move('plus','10:01',14)]
  const frozen = Object.freeze(moves.map(row=>Object.freeze(row)))
  const report = reconcileWindow(Object.freeze({...example,moves:frozen}))
  assert.equal(report.before,1)
  assert.equal(report.after,2)
  assert.deepEqual(report.flags,['uncertain_minute_order'])
  assert.deepEqual(report,run({moves:[...moves].reverse()}))
  assert.deepEqual(run({moves:[move('A','10:01',-12),move('B','10:01',14)]}).flags,[])
})

test('the reconciliation identity holds for 500 reproducible mixed-sign windows', () => {
  let state = 1935
  const next = n => { state = (state * 48271) % 2147483647; return state % n }
  for (let i=0;i<500;i++) {
    const opening = next(1000), counted = next(1000), closing = next(1000)
    const moves = Array.from({length:next(41)},(_,j)=>move('M'+j,next(2)?'11:30':'15:30',next(101)-50||1))
    const result = run({opening,counted,closing,moves})
    assert.equal(result.ok,true)
    assert.equal(result.closingDifference, result.countVariance-result.bookVariance)
    assert.equal(result.expectedClosing, opening+moves.reduce((sum,row)=>sum+row.delta,0))
    assert.deepEqual(result,run({opening,counted,closing,moves:moves.reverse()}))
  }
})
