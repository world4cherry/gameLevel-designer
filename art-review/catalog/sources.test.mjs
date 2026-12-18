import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {searchSources, validateSources} from './sources.mjs'
import {choose} from './choose.mjs'

const read = name => JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'))
test('audit reveals three exclusions; normal queries cannot return them', () => {
  const data = searchSources()
  assert.equal(data.usage, 'research-only')
  assert.equal(data.count,13)
  assert.equal(searchSources({audit:true}).count,16)
  assert.equal(searchSources({query:'ShareTextures'}).count,0)
  assert.throws(()=>searchSources({tier:'excluded'}),/E_TIER/)
  assert.deepEqual(searchSources({tier:'excluded',audit:true}).results.map(r=>r.id),['sharetextures','fab-standard','sketchfab-spiral-machine'])
})
test('match Chinese terms and scope samples to the requested art trial', () => {
  const data=searchSources({query:'弹珠 玩具',gallery:4,tier:'priority'})
  assert.deepEqual(data.results.map(r=>r.id),['grab3d'])
  assert.deepEqual(data.results[0].samples.map(m=>m.name),['marble-run','kids-desk-and-chair'])
  assert(searchSources({query:'植物',gallery:5}).results.some(r=>r.id==='polyhaven'))
  assert.equal(searchSources({query:'not-a-real-source'}).count,0)
  assert.throws(()=>searchSources({gallery:7}),/E_GALLERY/)
})
test('unreviewed references never act as approved model records', () => {
  const candidates=searchSources({audit:true}).results
  const samples=candidates.flatMap(c=>c.samples)
  assert.equal(samples.length,8)
  assert.throws(()=>choose({maxBytes:5000000,slots:[{keywords:['小熊'],position:[0,0,0],extent:1}]},[...candidates,...samples]),/E_NO_MATCH/)
  const assets=read('assets.json').assets
  assert(samples.every(m=>!assets.some(a=>a.sha256===m.sha256)))
})
test('reject unknown policies, duplicate IDs, invalid evidence and dangling samples', () => {
  for(const fn of [s=>s.usage='approved',s=>s.sources[0].license='CC0-1.0',s=>s.samples[0].download='https://example.org',s=>s.sources.push(s.sources[0]),s=>s.sources[0].tier='trusted',s=>s.sources[0].homepage='file:///secret',s=>s.samples[0].sourceId='absent',s=>s.samples[0].sourceId='fab-standard',s=>s.samples[0].sha256='bad']){
    const d=read('sources.json');fn(d);assert.throws(()=>validateSources(d))
  }
})
