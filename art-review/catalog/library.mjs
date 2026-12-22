// Run from workshop with node --import tsx ../art-review/catalog/library.mjs build <working directory>
import fs from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {auditCatalog,checkGlb,digest} from '../../workshop/tools/intake-assets.ts'
import {glbBounds} from '../../workshop/tools/layout-geometry.ts'
import {choose} from './choose.mjs'
const root=fileURLToPath(new URL('.',import.meta.url)),read=name=>JSON.parse(fs.readFileSync(resolve(root,name)))
const record=data=>JSON.stringify(data,null,2)+'\n'
const pins=read('../../workshop/tools/intake-pins.json')
const proof='grab3d.json'
const evidence=fs.readFileSync(join(root,proof))
assert.equal(digest(evidence),pins[proof],'E_PROOF '+proof)
const {records,license}=JSON.parse(evidence),tags=read('tags.json')
const origins=new Map()
for(const row of records){
 if(origins.has(row.slug))assert.equal(origins.get(row.slug).page,row.page)
 else origins.set(row.slug,row)
}
assert.equal(origins.size,480)
if(process.argv[2]==='check'){
 console.log(auditCatalog(root))
}else{
 assert.equal(process.argv[2],'build')
 const dir=resolve(process.argv[3]),recipes=read(join(dir,'parts','parts.json'))
 const assets=[],approved=[],models=new Map()
 const labels=Object.fromEntries([...new Set(records.map(r=>r.pack))].map((p,i)=>[p,
  '家居 儿童房玩具 卫浴 厨房食品 咖啡烘焙 独立作品 汽车 车辆 复古汽车 城市街区 机械零件 工厂自动化 魔法炼金 动物 童话村庄 日式庭院'.split(' ')[i]]))
 labels['cozy-parts']='拆分部件'
 for(const slug of [...origins.keys(),...Object.keys(recipes)]){
  const part=recipes[slug],base=part?.source??slug,row=origins.get(base)
  assert(/^[a-z0-9-]+$/.test(slug)&&row&&(!part||!origins.has(slug)),'E_PROOF '+slug)
  const pack=part?'cozy-parts':row.pack,id=pack+'/'+slug+'@1'
  const raw=fs.readFileSync(join(dir,'raw',base+'.glb')),inputHash=digest(raw)
  const src=join(dir,part?'parts':'compact',slug+'.glb')
  const glb=fs.readFileSync(src)
  const sha256=digest(glb),bytes=glb.length
  checkGlb(raw,base);checkGlb(glb,id)
  const doc=b=>JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)))
  assert(doc(raw).nodes.some(n=>n.extras?.license===license&&n.extras.source==='grab3d.com'))
  const g=doc(glb),box=glbBounds(glb,sha256)
  const triangles=g.nodes.reduce((sum,n)=>sum+(g.meshes[n.mesh]?.primitives??[]).reduce((s,p)=>s+g.accessors[p.indices??p.attributes.POSITION].count/3,0),0)
  const vec=v=>v.toArray().map(x=>+x.toFixed(7))
  const size=vec(box.getSize(box.min.clone())),center=vec(box.getCenter(box.min.clone()))
  assert(size.every(x=>x>0)&&Number.isInteger(triangles)&&triangles>0)
  const original='https://grab3d.com/dl/'+base+'/'+base+'.glb'
  const words=[slug,...slug.split('-')]
  const roles=['prop','decoration']
  if(/tabletop|floor|mat$/.test(slug))roles.push('surface')
  const conversion=part?'texture-resize + mesh extraction':'texture-resize'
  assets.push({id,pack,version:1,style:'cozy',author:'Grab3D',license,source:row.page,proof,original,inputHash,sha256,bytes,triangles,size,center,
   units:'gltf metres; verify physical scale',tags:[...new Set([labels[pack],...words,...words.flatMap(k=>tags[k]??[])])],
   roles,suggestedCollider:slug==='marble'?'ball':'box',conversion})
  approved.push({id,original,inputHash,sha256,conversion,part})
  models.set(sha256,src)
 }
 // Reproduce an approved release, never mint new pins from local inputs.
 // Both documents must match in memory before restoring any missing files.
 const files={'assets.json':record({schemaVersion:1,assets}),'approved.json':record({license,labels,approved})}
 assert.equal(models.size,assets.length)
 for(const [name,data] of Object.entries(files))assert.equal(digest(data),pins[name],'E_PROOF rebuilt '+name)
 files['selected.json']=record(choose(read('plan.json'),assets))
 function restore(name,hash,source){
  const file=resolve(root,name)
  if(fs.existsSync(file))assert.equal(digest(fs.readFileSync(file)),hash,'E_HASH '+name)
  else{
   const data=source()
   assert.equal(digest(data),hash,'E_HASH '+name)
   fs.writeFileSync(file,data,{flag:'wx'})
  }
 }
 fs.mkdirSync(join(root,'objects'),{recursive:true})
 for(const [sha,src] of models)restore('objects/'+sha+'.glb',sha,()=>fs.readFileSync(src))
 for(const [name,data] of Object.entries(files))restore(name,digest(data),()=>data)
 console.log(auditCatalog(root))
}
