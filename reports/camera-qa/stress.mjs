// Independent, headless geometry challenges. Run this separately from check.mjs.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {dirname,resolve,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {gzipSync} from 'node:zlib'
import {sha,registration,plan,initial,lens,cameraSpec} from './geometry.mjs'
import {measure,review} from './inspect.mjs'
import {motionCases} from './train.mjs'

const qa=dirname(fileURLToPath(import.meta.url)),root=resolve(qa,'../..')
const [tag,trialRoot]=process.argv.slice(2)
assert(tag&&/^[\w-]+$/.test(tag),'usage: TAG [CANDIDATE_ROOT]')
const candidate=resolve(trialRoot??root),workshop=join(candidate,'workshop')
const cfg=readFileSync(join(qa,'stress-plan.json')),stress=JSON.parse(cfg)
assert.equal(sha(cfg),'c756600f4b18b7790e4c7e446dc0d2f702d2df6fcb1f463b8de8c8626de3abc0')
assert.equal(stress.parent,registration)
const out=join(qa,'.cache',tag)
mkdirSync(join(qa,'.cache'),{recursive:true})
mkdirSync(out)
const store=(name,data)=>writeFileSync(join(out,name),data,{flag:'wx'})
const hashes=(dir,paths)=>Object.fromEntries(paths.map(f=>[f,sha(readFileSync(join(dir,f)))]))
const manifest=()=>hashes(workshop,['player/camera-projection.ts','player/camera-framing.ts',
  'player/camera-presentation.ts','player/orbit.ts','player/clip.ts','player/camera-frame.ts','package-lock.json'])
const started={registration,stress:sha(cfg),candidate:manifest(),started:new Date().toISOString(),
  qa:hashes(qa,['geometry.mjs','inspect.mjs','stress.mjs','train.mjs']),
  fixtures:hashes(join(candidate,'production/levels'),['L01/6/level.json','L02/6/level.json','L03/6/level.json','L02/6/art.json'])}
store('start.json',JSON.stringify(started,null,2)+'\n')
const load=path=>import(pathToFileURL(join(workshop,path)).href)
const {createCamera,viewCamera}=await load('player/camera-projection.ts')
const {presentationLens}=await load('player/camera-presentation.ts')
const {paintedCamera}=await load('player/camera-frame.ts')
const {clipProjector}=await load('player/clip.ts')
const T=await load('node_modules/three/build/three.module.js')
const rows=[],failures=[]
function trial(id,execute) {
  const record={id}
  try {
    execute(record)
    record.pass=true
  } catch(error) {
    record.pass=false
    record.failure=error.stack.split('\n').slice(0,3).map(s=>s.split('    at')[0]).filter(Boolean)
    failures.push({id,reason:error.message})
  }
  rows.push(record)
}
function level(profile,sceneIndex=0) {
  const {id,revision,min,max}=plan.levels[sceneIndex]
  const path=join(candidate,'production/levels',id,String(revision),'level.json')
  const l=JSON.parse(readFileSync(path))
  l.scene.camera=profile.type
  l.scene.framing={profile:profile.profile,min:min.slice(),max:max.slice()}
  return l
}
const [A,B,C]=plan.profiles
const {layout,offsetCenter,limitedYaw,poses}=stress.extra
const compare=(v,l,pose,options={})=>{
  const benchmark=lens(l,layout,true,options)
  const spec=cameraSpec(benchmark,pose,layout)
  const row=measure(v,v.scale()/v.camera.zoom,spec,l.scene.framing)
  return review(row,spec,l.scene.framing,!!l.scene.orbit,benchmark)
}
const clamp=(x,min,max)=>Math.min(Math.max(x,min),max)
for(const [limit,label] of [[180,'continuous'],[limitedYaw,'limited']]) {
  for(const p of plan.profiles){
    const l=level(p)
    Object.assign(l.scene.orbit,{center:offsetCenter,yawLimit:limit})
    const v=viewCamera(l)
    v.fit(...layout,true)
    for(const [yaw,pitch,zoom] of poses)trial(['orbit',label,p.key,yaw,pitch,zoom].join('/'),record=>{
      v.orbit.pose({yaw,pitch,zoom})
      const pose={yaw:limit<180?clamp(yaw,-limit,limit):((yaw+180)%360+360)%360-180,
        pitch:clamp(pitch,28,85),zoom:clamp(zoom,.75,1.8)}
      record.metrics=compare(v,l,pose)
      const before=v.camera.projectionMatrix.toArray()
      v.orbit.pose({yaw:0,pitch:40,zoom:1})
      const {yawGain,pitchGain}=plan.projection
      v.orbit.rotate(yaw/yawGain,(pitch-40)/pitchGain)
      v.orbit.scale(zoom)
      record.gesture=compare(v,l,pose)
      assert.deepEqual(before,v.camera.projectionMatrix.toArray())
    })
  }
}

for(let i=0;i<3;i++)for(const uniform of [false,true])trial('switch/'+i+'/'+uniform,record=>{
  const l=level(A,i),unchanged=JSON.stringify(l)
  const v=viewCamera(l),ref=v.orbit
  v.fit(...layout,true)
  const pose=v.orbit?{yaw:45,pitch:74,zoom:1.25}:initial(l.scene)
  v.orbit?.pose(pose)
  const options={uniform,insets:plan.extra.insets}
  record.changes=[]
  for(const p of [A,B,C,A,C,B,A]) {
    const previous=v.framing.read().revision
    v.framing.select(p.profile,options)
    const live=v.framing.read()
    assert.equal(live.revision,previous+1)
    assert.equal(live.profile,p.profile)
    assert.equal(ref,v.orbit,'stale orbit reference')
    const metrics=compare(v,level(p,i),pose,options)
    record.changes.push({profile:p.key,scale:live.scale,metrics})
  }
  assert.equal(JSON.stringify(l),unchanged)
  if(uniform) {
    const values=record.changes.map(item=>item.scale)
    assert(Math.max(...values)-Math.min(...values)<1e-7)
  }
  const before=v.framing.read(),camera=v.camera
  assert.throws(()=>v.framing.select(C.profile,{insets:{...options.insets,bottom:1000}}),/E_FRAMING/)
  assert.deepEqual(v.framing.read(),before)
  assert.equal(v.camera,camera)
})

for(const name of stress.extra.invalid)trial('reject/'+name,record=>{
  function check(){
    const l=level(C)
    const options={}
    if(name==='zero-safe-area')options.insets={...plan.extra.insets,left:layout[0]/2-8}
    if(name==='negative-inset')options.insets={...plan.extra.insets,right:-1}
    if(name==='no-depth')l.scene.framing.max[1]=15
    if(name==='far-clip')l.scene.framing.min[1]=-100
    if(name==='unknown-profile')l.scene.framing.profile='unregistered@1'
    const d=createCamera(l)
    d.fit(...layout,true,options)
    if(name==='nan-pose')d.orbit.pose({yaw:0,pitch:NaN,zoom:1})
  }
  assert.throws(check,error=>{
    record.reason=error.message
    return /E_FRAMING/.test(record.reason)
  })
})

// Direct view-generation and clipping checks at nonzero viewport offsets.
// Changes in a returned observation must not change later observations.
for(let i=0;i<3;i++)for(const p of plan.profiles)trial('frame/'+i+'/'+p.key,record=>{
  const l=level(p,i)
  const v=viewCamera(l),frame=paintedCamera()
  const [w,h]=layout,[left,top]=plan.extra.offset,rect={left,top,width:w,height:h}
  v.fit(w,h,true)
  const pose=v.orbit?{yaw:-45,pitch:72,zoom:1.8}:initial(l.scene)
  v.orbit?.pose(pose)
  const spec=cameraSpec(lens(l,layout,true),pose,layout,plan.extra.offset)
  const camera=v.camera
  assert.equal(frame.sample(),null)
  assert.equal(frame.ready(camera,rect),false)
  frame.record(camera,rect,123,v.framing.read(),1)
  assert(frame.ready(camera,rect))
  assert.equal(frame.sample().tick,123)
  assert.equal(frame.ready(camera,{...rect,left:left+.5}),false)
  assert.equal(frame.ready(camera,rect),false,'restoration without repaint')
  frame.record(camera,rect,123,v.framing.read(),1)
  assert(frame.ready(camera,rect))
  v.fit(w-20,h,true)
  v.fit(w,h,true)
  assert.equal(frame.ready(camera,rect,v.framing.revision),false,'layout changed while paused')
  frame.record(camera,rect,123,v.framing.read(),1)
  assert(frame.ready(camera,rect,v.framing.revision))
  const before=frame.sample()
  const other=frame.sample()
  other.safe.halfHeight=other.insets.top=other.viewport.left=0
  assert.deepEqual(frame.sample(),before,'view snapshot alias')
  const matrix=new T.Matrix4().fromArray(before.matrix)
  const clip=clipProjector(matrix,rect)
  const sample=measure(v,v.scale()/pose.zoom,spec,l.scene.framing)
  record.visible=0
  for(const q of sample.points){
    const expected=spec.project(q.world)
    const xy=clip.point(new T.Vector3(...q.world))
    if(expected.inside){
      assert(xy&&Math.hypot(xy[0]-expected.screen[0],xy[1]-expected.screen[1])<=plan.thresholds.endpointPx)
      record.visible++
    }else assert.equal(xy,null,'offscreen or occluded by clipping plane')
  }
  // Require a line crossing the eye plane to retain its visible portion.
  const a=new T.Vector3(...spec.center)
  const b=new T.Vector3(...spec.eye).add(new T.Vector3(...spec.back)).addScaledVector(new T.Vector3(...spec.up),.01)
  const c=a.clone().add(new T.Vector3(...spec.right))
  assert.equal(clip.point(b),null)
  assert(clip.line(a,b))
  assert(clip.polygon([a,b,c]).length>=3)
  for(const key of ['projectionMatrixInverse','matrixWorld']){
    const original=camera[key].clone()
    camera[key].elements[0]+=.05
    assert.equal(frame.ready(camera,rect),false,'stale '+key)
    camera[key].copy(original)
    assert(frame.ready(camera,rect))
  }
  v.framing.select(p.key==='A'?B.profile:A.profile)
  assert.equal(frame.ready(v.camera,rect),false)
  frame.record(v.camera,rect,124,v.framing.read(),1)
  assert(frame.ready(v.camera,rect))
  assert.equal(frame.sample().generation,before.generation)
  assert.equal(frame.sample().draw,before.draw+1)
  record.restored=frame.sample().tick===124
  assert(record.restored)
})

// Alter measurements, not package files. A physics test, an image inspection
// and workbench approval still have their own separate acceptance criteria.
const controls={yaw:-45,pitch:50,zoom:1.5}
function collect(profile=C,pose=controls) {
  const l=level(profile)
  const optics=lens(l,layout,true)
  const spec=cameraSpec(optics,pose,layout,plan.extra.offset)
  const d=createCamera(l),scale=d.fit(...layout,true)
  d.orbit.pose(pose)
  const row=measure(d,scale,spec,l.scene.framing)
  const audit=observation=>review(observation,spec,l.scene.framing,true,optics)
  return {row,audit,spec}
}
const {row:control,audit,spec}=collect()
const damage={
  'lens-type':r=>{r.type='orthographic'},
  'compensated-distance':r=>{
    // Obtain another actual camera at the same centre-plane scale.
    const other=level(B),d=createCamera(other)
    d.fit(...layout,true)
    d.orbit.pose(controls)
    const R=d.lens.radius
    d.camera.fov=2*Math.atan(layout[1]/(2*control.scale*R))*180/Math.PI
    d.camera.updateProjectionMatrix()
    return measure(d,control.scale,spec,other.scene.framing)
  },
  'all-fov':r=>{
    r.scale*=.94
    for(let i=0;i<16;i++)if(i%4<2)r.matrix[i]*=.94
  },
  'wrong-aspect':r=>{for(let i=0;i<16;i+=4)r.matrix[i]*=1.1},
  'mirrored-yaw':()=>collect(C,{...controls,yaw:45}).row,
  'wrong-principal':r=>{r.matrix[13]+=.25},
  'double-zoom':r=>{r.zoom**=2},
  'non-rigid-corner':r=>{r.points[1].world[1]+=.45},
  'stale-viewport':r=>{for(const p of r.points)p.screen[0]-=plan.extra.offset[0]},
  'stale-inverse':r=>{r.inverse=collect(B).row.inverse},
  'behind-camera':r=>{r.points[24].z=0},
  'stale-sample':r=>{r.points=collect(C,{...controls,yaw:-54}).row.points},
  'reset-on-victory':()=>collect(C,initial(level(C).scene)).row,
  'old-cover-view':()=>collect(B).row
}
const reasons=['lens type','camera eye','absolute fit','matrix row 0','camera eye','matrix row 1','zoom',
  'rigid landmark','endpoint pixels','inverse ray','clipping','endpoint pixels','camera eye','camera eye']
for(const [i,fault] of plan.faults.entries())trial('fault/'+fault,record=>{
  audit(control)
  const changed=structuredClone(control)
  const broken=damage[fault](changed)??changed
  record.control=sha(JSON.stringify(control))
  record.changed=sha(JSON.stringify(broken))
  assert.notEqual(record.changed,record.control)
  assert.throws(()=>audit(broken),error=>{
    record.rejectedBy=error.message.split('\n')[0]
    return record.rejectedBy.startsWith(reasons[i])
  })
  record.restored=audit(control)
  if(fault==='all-fov'){
    record.group=[]
    for(const p of plan.profiles)for(const yaw of plan.yaw){
      const ref=collect(p,{...controls,yaw})
      const item=structuredClone(ref.row)
      damage[fault](item)
      assert.throws(()=>ref.audit(item),/absolute fit/)
      ref.audit(ref.row)
      record.group.push({profile:p.key,yaw})
    }
  }
})
motionCases({trial,level,stress,candidate,T,viewCamera,presentationLens})
const data=gzipSync(rows.map(row=>JSON.stringify(row)).join('\n')+'\n')
store('checks.jsonl.gz',data)
const counts={}
for(const r of rows) {
  const k=r.id.split('/')[0]
  counts[k]??={executed:0,passed:0}
  counts[k].executed++
  counts[k].passed+=Number(r.pass)
}
assert.equal(new Set(rows.map(r=>r.id)).size,rows.length)
assert.equal(counts.motion.executed,stress.trial.cases)
assert.equal(counts.fault.executed,plan.faults.length)
const result={...started,finished:new Date().toISOString(),counts,failed:failures.length,
  raw:sha(data),sourceStable:JSON.stringify(manifest())===JSON.stringify(started.candidate)}
store('result.json',JSON.stringify(result,null,2)+'\n')
store('failures.json',JSON.stringify(failures,null,2)+'\n')
console.log(JSON.stringify({counts,failed:failures.length,sourceStable:result.sourceStable,first:failures.slice(0,4)}))
if(failures.length||!result.sourceStable)process.exitCode=1
