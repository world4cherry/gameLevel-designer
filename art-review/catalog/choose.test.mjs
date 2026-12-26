import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {choose} from './choose.mjs'
const {assets}=JSON.parse(readFileSync('assets.json')),plan=JSON.parse(readFileSync('plan.json'))
test('the checked-in selection exactly matches the deterministic catalogue build',()=>{
 const expected=JSON.stringify(choose(plan,assets),null,2)+'\n'
 assert.equal(readFileSync('selected.json','utf8'),expected)
})
test('Chinese taxonomy and style',()=>{const r=choose(plan,assets);assert.equal(r.items.length,4);assert(r.bytes<=plan.maxBytes);assert.equal(r.placements[1].asset,'cozy-home/apple@1');assert(r.items.every(x=>x.id.startsWith('cozy-')))})
test('deduplicate bytes',()=>{const slot=plan.slots[2],r=choose({...plan,slots:[slot,slot]},assets);assert.equal(r.items.length,1);assert.equal(r.placements.length,2);assert.equal(r.bytes,r.items[0].bytes)})
test('fail closed for insufficient budget',()=>assert.throws(()=>choose({...plan,maxBytes:1},assets),/E_BUDGET/))
test('never fall back to unaudited sources',()=>assert.throws(()=>choose(plan,assets.map(r=>({...r,license:'unknown'}))),/E_NO_MATCH/))
test('no implicit pack substitution',()=>assert.throws(()=>choose({...plan,pack:'cozy-animals'},assets),/E_NO_MATCH/))
test('case and surrounding whitespace do not change the preferred exact match',()=>{
 const slot={...plan.slots[0],keywords:[' APPLE ']}
 assert.equal(choose({...plan,slots:[slot]},assets).placements[0].asset,'cozy-home/apple@1')
})
test('reject placements that cannot be used by the layout contract',()=>{
 for(const bad of [{position:[31,0,0]},{extent:'1'},{extent:.001},{stretch:[1,1,0]},{bind:'bad id'},{pivot:'bad'},{yaw:361}]){
  assert.throws(()=>choose({...plan,slots:[{...plan.slots[0],...bad}]},assets),/E_POSITION/)
 }
})
test('a tight budget must not silently substitute a substring for an exact tag',()=>{
 const slot={...plan.slots[0],keywords:[' CUP ']}
 const kitchen={...plan,pack:'cozy-kitchen-food',slots:[slot]}
 const run=(exact,maxBytes)=>choose({...kitchen,slots:[{...slot,exact}],maxBytes},assets)
 const cake=assets.find(a=>a.id==='cozy-kitchen-food/cupcake@1')
 assert.equal(run(true,plan.maxBytes).placements[0].asset,'cozy-kitchen-food/tea-cup@1')
 assert.throws(()=>run(true,cake.bytes),/E_BUDGET/)
 assert.throws(()=>run('true',cake.bytes),/E_QUERY/)
 const loose=run(false,cake.bytes)
 assert.equal(loose.matches[0].asset,cake.id)
 assert.deepEqual(loose.matches[0].partial,['cup'])
 assert.equal('exact' in loose.placements[0],false)
})
