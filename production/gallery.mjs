// The authored layout is the recipe. Do not substitute models by fuzzy names.
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const home=fileURLToPath(new URL('.',import.meta.url))
const read=p=>readFileSync(resolve(home,p))
const json=p=>JSON.parse(read(p))
const digest=b=>createHash('sha256').update(b).digest('hex')
const catalog='../art-review/catalog/'
for(const [k,sha] of Object.entries(json('../workshop/tools/intake-pins.json')))
 assert.equal(digest(read(catalog+k)),sha,k)
const byID=new Map(json(catalog+'assets.json').assets.map(r=>[r.id,r]))
const used=new Set()
const out=process.argv[2]
if(out){
 assert(!existsSync(out),'use a new output directory')
 mkdirSync(resolve(out,'models'),{recursive:true})
}
let count=0
for(const id of readdirSync(resolve(home,'levels'))){
 for(const rev of readdirSync(resolve(home,'levels',id))){
  if(!/^\d+$/.test(rev))continue
  const dir='levels/'+id+'/'+rev+'/'
  if(!json(dir+'level.json').scene.art)continue
  const layout=json(dir+'layout.json')
  const assets=[...new Set(layout.placements.map(p=>p.asset))].map(key=>{
   assert(byID.has(key),'Unapproved model '+key)
   const {id,sha256,bytes,license}=byID.get(key)
   const path='models/'+sha256+'.glb'
   const b=read(catalog+'objects/'+sha256+'.glb')
   assert.equal(digest(b),sha256);assert.equal(b.length,bytes)
   if(out&&!used.has(path))writeFileSync(resolve(out,path),b,{flag:'wx'})
   if(!out)assert.equal(digest(read(path)),sha256,path)
   used.add(path)
   return {id,sha256,bytes,license}
  })
  const art={...layout,assets}
  if(out){
   mkdirSync(resolve(out,dir),{recursive:true})
   writeFileSync(resolve(out,dir,'art.json'),JSON.stringify(art,null,2)+'\n',{flag:'wx'})
  }else assert.deepEqual(art,json(dir+'art.json'),dir)
  count++
 }
}
if(!out)assert.deepEqual(new Set(readdirSync(resolve(home,'models')).map(n=>'models/'+n)),used)
console.log(count,'layouts,',used.size,'deployed models')
