// Run from workshop with node --import tsx ../reports/camera-qa/check.mjs TAG BASE_ROOT.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join,resolve,dirname} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {registration,plan,sha,lens,initial,cameraSpec} from './geometry.mjs'
import {measure,review} from './inspect.mjs'

const qa=dirname(fileURLToPath(import.meta.url)),root=resolve(qa,'../..')
const [tag,basePath,candidatePath]=process.argv.slice(2)
assert(tag&&/^[\w-]+$/.test(tag)&&basePath,'usage: TAG BASE_ROOT [CANDIDATE_ROOT]')
const base=resolve(basePath),candidate=resolve(candidatePath??root)
assert.notEqual(base,candidate)
const out=join(qa,'.cache',tag)
mkdirSync(join(qa,'.cache'),{recursive:true})
mkdirSync(out)
const save=(name,data)=>writeFileSync(join(out,name),data,{flag:'wx'})
const saveJSON=(name,data)=>save(name,JSON.stringify(data,null,2)+'\n')
const identity=dir=>name=>[name,sha(readFileSync(join(dir,name)))]
const candidateFiles=['package-lock.json','player/camera-projection.ts','player/camera-framing.ts','player/orbit.ts']
const manifest=()=>Object.fromEntries(candidateFiles.map(identity(join(candidate,'workshop'))))
const git=(...args)=>execFileSync('git',args,{cwd:base,encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'),plan.base)
assert.equal(git('rev-parse','HEAD:production/levels'),plan.levelTree)
for(const [key,name] of [['oldFactoryBlob','player/camera-projection.ts'],['oldOrbitBlob','player/orbit.ts'],['oldStageBlob','player/stage.ts'],['lockBlob','package-lock.json']]) {
  assert.equal(git('hash-object','workshop/'+name),plan[key])
}
const oldFiles=git('ls-tree','-r','--name-only','HEAD','production/levels').split(/\r?\n/)
const pinned=oldFiles.filter(name=>name.endsWith('/level.json'))
assert.equal(pinned.length,plan.legacy.revisions)
assert.equal(git('status','--porcelain','--','production/levels'),'')
const hashes=Object.fromEntries(oldFiles.map(identity(base)))
assert.deepEqual(Object.fromEntries(oldFiles.map(identity(candidate))),hashes)
const levels=pinned.map(name=>JSON.parse(readFileSync(join(base,name))))
const frozen={
  registration,base:plan.base,node:process.version,
  levelTree:plan.levelTree,levels:oldFiles.length,manifestHash:sha(JSON.stringify(hashes)),
  qa:Object.fromEntries(['check.mjs','geometry.mjs','inspect.mjs','plan.json'].map(identity(qa))),
  candidate:manifest(),started:new Date().toISOString()
}
saveJSON('start.json',frozen)
const load=dir=>import(pathToFileURL(join(dir,'workshop/player/camera-projection.ts')).href)
const {createCamera}=await load(candidate)
const {createCamera:oldCamera}=await load(base)
assert.notEqual(createCamera,oldCamera)
const keys=new Set(),records=[],failures=[],counts={},maxErrors={}
let alternatePlanes=0
function run(group,key,fn){
  const id=group+'/'+key
  assert(!keys.has(id),'duplicate case '+id)
  keys.add(id)
  counts[group]??={executed:0,passed:0}
  counts[group].executed++
  const record={id}
  try{
    fn(record)
    counts[group].passed++
  }catch(error){
    record.failure=error.message
    failures.push({id,reason:error.message})
  }
  records.push(JSON.stringify(record))
}
const oldFrames=plan.legacy.oldPerspective.map(id=>{
  const l=structuredClone(levels.find(v=>v.id===id&&v.revision===6))
  l.scene.camera='perspective'
  return l
})
const level6=id=>structuredClone(levels.find(l=>l.id===id&&l.revision===6))
const update=(row,spec,frame,hasOrbit,envelope)=>{
  const metrics=review(row,spec,frame,hasOrbit,envelope)
  alternatePlanes+=metrics.alternatePlanes
  for(const [k,v] of Object.entries(metrics))if(k!=='alternatePlanes')maxErrors[k]=Math.max(maxErrors[k]??0,v)
  return metrics
}
for(const l of [...levels,...oldFrames]) {
  const legacyView=l.scene.camera==='perspective'?'legacy-perspective':'legacy'
  const frame={min:[-4,-.5,-3.5],max:[4,2,3.5]}
  for(const size of plan.viewports)for(const collection of plan.legacy.layouts){
    run(legacyView,[l.id,l.revision,collection,size].join('/'),record=>{
      const expected=lens(l,size,collection)
      const poses=[initial(l.scene)]
      if(l.scene.orbit)poses.push({yaw:-32,pitch:l.scene.orbit.maxPitch??85,zoom:1.25})
      const camera=createCamera(structuredClone(l)),previous=oldCamera(structuredClone(l))
      const fresh=camera.fit(...size,collection),original=previous.fit(...size,collection)
      record.pairs=[]
      for(const [index,pose] of poses.entries()){
        if(index)for(const d of [camera,previous]){d.orbit.rotate(100,500);d.orbit.scale(1.25)}
        const spec=cameraSpec(expected,pose,size)
        const row=measure(camera,fresh,spec,frame),old=measure(previous,original,spec,frame)
        record.pairs.push({pose,row,old})
        for(const actual of [old,row])update(actual,spec,frame,!!l.scene.orbit,null)
        for(let i=0;i<old.points.length;i++) {
          const d=old.points[i].screen.map((x,j)=>x-row.points[i].screen[j])
          assert(Math.hypot(...d)<=plan.thresholds.endpointPx,'legacy pixels')
        }
      }
    })
  }
}

function preset(level,profile,adjust) {
  const l=level6(level.id)
  l.scene.camera=profile.type
  l.scene.framing={min:level.min.slice(),max:level.max.slice(),profile:profile.profile}
  adjust?.(l)
  return l
}
function verify(record,l,size,collection,options,pose,offset=[0,0]){
  const optics=lens(l,size,collection,options)
  const spec=cameraSpec(optics,pose,size,offset)
  record.expected={pose,viewport:size,collection,options,offset,optics}
  const original=JSON.stringify(l)
  const d=createCamera(l)
  const scale=d.fit(...size,collection,options)
  if(l.scene.orbit)d.orbit.pose(pose)
  else assert.equal(d.orbit,undefined)
  record.observed=measure(d,scale,spec,l.scene.framing)
  record.metrics=update(record.observed,spec,l.scene.framing,!!l.scene.orbit,optics)
  assert.equal(JSON.stringify(l),original,'modified level')
}
for(const level of plan.levels)for(const profile of plan.profiles){
  const l=preset(level,profile)
  const start=initial(l.scene)
  for(const uniform of plan.primary.uniform)for(const size of plan.viewports){
    const group=level.id+(uniform?'-uniform':'-best')
    const angles=level.fixed?[0]:plan.yaw
    for(const yaw of angles)for(const p of level.pitch??['initial'])for(const zoom of level.zoom??[1]){
      const pitch=p==='initial'?start.pitch:p
      run(group,[profile.key,size,yaw,pitch,zoom].join('/'),record=>
        verify(record,structuredClone(l),size,plan.primary.collection,{uniform},{yaw,pitch,zoom}))
    }
  }
  for(const collection of plan.extra.layouts)for(const size of plan.extra.viewports)for(const uniform of plan.primary.uniform){
    for(const insets of [undefined,plan.extra.insets]){
      run('extra',[level.id,profile.key,size,collection,uniform,!!insets].join('/'),record=>
        verify(record,structuredClone(l),size,collection,{uniform,insets},start,plan.extra.offset))
    }
  }
}
const primary=plan.levels.reduce((sum,l)=>{
  const n=counts[l.id+'-best'].executed
  assert.equal(n,l.countPerMode)
  assert.equal(counts[l.id+'-uniform'].executed,n)
  return sum+n*2
},0)
assert.equal(primary,plan.primary.cases)
assert.equal(counts.legacy.executed,208)
assert.equal(counts['legacy-perspective'].executed,16)
assert.equal(counts.extra.executed,504)
const data=gzipSync(records.join('\n')+'\n')
save('records.jsonl.gz',data)
const result={...frozen,finished:new Date().toISOString(),primary,counts,total:keys.size,failed:failures.length,
  maxErrors,alternatePlanes,records:sha(data),sourceStable:JSON.stringify(manifest())===JSON.stringify(frozen.candidate)}
saveJSON('failures.json',failures)
saveJSON('result.json',result)
console.log(JSON.stringify({primary,counts,total:keys.size,maxErrors,alternatePlanes,failed:failures.length,sourceStable:result.sourceStable,first:failures.slice(0,3)}))
if(failures.length||!result.sourceStable)process.exitCode=1
