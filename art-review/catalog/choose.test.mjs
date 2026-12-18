import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {choose} from './choose.mjs'
const {assets}=JSON.parse(readFileSync('assets.json')),plan=JSON.parse(readFileSync('plan.json'))
test('Chinese taxonomy and style',()=>{const r=choose(plan,assets);assert.equal(r.items.length,4);assert(r.bytes<=plan.maxBytes);assert.equal(r.placements[1].asset,'polyhaven/food-apple-01@1');assert(r.items.every(x=>x.id.startsWith('polyhaven/')))})
test('deduplicate bytes',()=>{const slot=plan.slots[2],r=choose({...plan,slots:[slot,slot]},assets);assert.equal(r.items.length,1);assert.equal(r.placements.length,2);assert.equal(r.bytes,r.items[0].bytes)})
test('fail closed for insufficient budget',()=>assert.throws(()=>choose({...plan,maxBytes:1},assets),/E_BUDGET/))
test('never fall back to unaudited sources',()=>assert.throws(()=>choose(plan,assets.map(r=>({...r,license:'unknown'}))),/E_NO_MATCH/))
test('no implicit pack substitution',()=>assert.throws(()=>choose({...plan,pack:'kenney-food'},assets),/E_NO_MATCH/))
