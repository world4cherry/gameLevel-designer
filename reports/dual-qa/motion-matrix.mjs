// AT06 offline motion fixtures. Run with node motion-matrix.mjs WORKSHOP NEW.json.
// Real Rapier, Three mesh intersections, camera and player input. No GPU, browser,
// user input or author-level files. Does not certify RT, native touch or frame rate.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {compileFunction} from 'node:vm'
import {createHash} from 'node:crypto'

assert.equal(process.argv.length,4,'Usage: node motion-matrix.mjs WORKSHOP NEW.json')
const workshop=resolve(process.argv[2]),output=resolve(process.argv[3])
const require=createRequire(resolve(workshop,'package.json'))
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const eq=assert.deepStrictEqual

// Compile the selected candidate in memory. CSS layout and GPU rasterization
// are outside this fixture. The production ray selection and controls run unmodified.
const bundle=require('esbuild').buildSync({
  absWorkingDir:workshop,platform:'node',format:'cjs',bundle:true,write:false,
  metafile:true,loader:{'.css':'empty'},
  define:{'import.meta.env.MODE':'"observe"','import.meta.env.CT_INTERNAL':'true'},
  stdin:{resolveDir:workshop,sourcefile:'motion-entry.js',contents:`
    export * as T from 'three'
    export {default as R} from '@dimforge/rapier3d-compat'
    export {simulate,dt} from './engine/world'
    export {createCamera} from './player/camera-projection'
    export {bindView,disposeTrees} from './player/stage'
    export {controls} from './player/input'
    export {PlayClock} from './player/clock'
    export {ControlledTime,controlledSession} from './player/controlled'
  `}
})
const code=bundle.outputFiles[0].text
const entry={exports:{}}
compileFunction(code,['module','exports','require'],{filename:'motion-entry.cjs'})(entry,entry.exports,require)
const {R,T,simulate,dt,createCamera,bindView,disposeTrees,controls,PlayClock,ControlledTime,controlledSession}=entry.exports
await R.init()

const source=Object.keys(bundle.metafile.inputs).filter(p=>p!=='motion-entry.js').sort()
const identity={
  node:process.version,workshop,script:sha(readFileSync(new URL(import.meta.url))),
  bundle:sha(code),lock:sha(readFileSync(resolve(workshop,'package-lock.json'))),
  modules:Object.fromEntries(source.map(p=>[p,sha(readFileSync(resolve(workshop,p)))]))
}

// Positions in metres. The wall case supplies only initial velocity and wall
// geometry. All later positions in that case are solved by Rapier.
const ramp=t=>Math.min(5,Math.max(0,t))
const profiles={
  stationary:t=>[-.9,1,.4],
  constant:t=>[-1.6+.075*t,1,-.4],
  reversal:t=>[-.85+.08*Math.abs(t%8-4),1,.1],
  turns:t=>[-.6+.09*(ramp(t%20)-ramp(t%20-10)),
    1,.09*(ramp(t%20-5)-ramp(t%20-15))],
  acceleration:t=>[-1+(t<=15?t**2:450-(30-t)**2)/225,1,.4],
  curve:t=>[.9*Math.cos(t/10),1,.9*Math.sin(t/10)],
  collision:()=>[-1.1,1,0],
  movingCamera:t=>[.25+.045*t,1,.9]
}
const screens={
  mouse:{width:1280,height:720,offset:0},
  touch:{width:390,height:844,offset:4}
}
const plan=Object.keys(profiles).flatMap(profile=>Object.keys(screens).flatMap(mode=>
  [false,true].map(occluded=>({profile,mode,occluded,at:30,...screens[mode]}))))
eq(plan.length,32)
function project([x,y,z],{matrix:m,width,height,left,top}){
  const row=i=>m[i]*x+m[i+1]*y+m[i+2]*z+m[i+3]
  const w=row(12)
  assert(w>0&&Math.abs(row(8))<=w)
  return [left+width*(1+row(0)/w)/2,top+height*(1-row(4)/w)/2]
}
const gap=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
function checkMotion(profile,frames){
  const p=frames.map(f=>f.position)
  const speed=p.slice(1).map((x,i)=>gap(x,p[i])/dt)
  const delta=(i,k)=>p[i][k]-p[i-1][k]
  if(profile==='stationary')assert(speed.every(v=>v===0))
  if(profile==='constant')assert(speed.every(v=>Math.abs(v-4.5)<1e-4))
  if(profile==='reversal')for(const t of [4,8,12,16,20,24,28])assert(delta(t,0)*delta(t+1,0)<0)
  if(profile==='turns')for(const t of [5,10,15,20,25]){
    assert(speed[t]>0&&speed[t-1]>0)
    assert(delta(t,0)*delta(t+1,0)+delta(t,2)*delta(t+1,2)===0)
  }
  if(profile==='acceleration'){
    for(let i=1;i<15;i++)assert(speed[i]>speed[i-1]&&speed[i+15]<speed[i+14])
  }
  if(profile==='curve')for(const [x,,z] of p)assert(Math.abs(Math.hypot(x,z)-.9)<1e-6)
  if(profile==='collision'){
    const contact=frames.find(f=>f.contacts.length)
    assert(contact&&contact.tick>0&&contact.tick<30,'missing Rapier contact')
    assert(frames[1].velocity[0]>4&&frames.at(-1).velocity[0]<-3,'no restitution')
  }
  if(profile==='movingCamera')assert(speed.every(v=>v>2.6))
  return speed
}

function run(job,trace){
  const {mode,width,height,offset,profile,occluded,at}=job
  const collision=profile==='collision',path=profiles[profile]
  const target={id:'target',position:path(0),prefab:'box@1',size:[.8,.8,.8],
    physics:{type:collision?'dynamic':'kinematic',friction:0,restitution:.95,damping:0,lockRotation:true},
    behaviors:[{type:'click',action:'toggle',initial:false}]}
  const wall={id:'wall',position:[.6,1,0],size:[.2,1.2,1.2],prefab:'box@1',
    physics:{type:'fixed',friction:0,restitution:.95}}
  const fixture={schemaVersion:1,id:'motion-fixture',revision:1,seed:42,
    scene:{gravity:[0,0,0],template:'studio@1',camera:profile==='movingCamera'?'perspective':'orthographic',orbit:{}},
    objects:collision?[target,wall]:[target],zones:[],
    winCondition:{type:'compare',target:'target',property:'on',op:'==',value:true},
    onWin:[{type:'showSuccess'}]}
  const sim=simulate(fixture),controller=new AbortController()
  const scene=new T.Scene(),{camera,orbit,fit}=createCamera(fixture)
  const time=new ControlledTime(),clock=new PlayClock(0,dt,.35)
  const captured=new Set()
  Object.assign(globalThis,{innerWidth:width,innerHeight:height,window:Object.assign(new EventTarget(),{performance})})
  const canvas=Object.assign(new EventTarget(),{
    getBoundingClientRect:()=>({left:0,top:0,width,height}),
    setPointerCapture:id=>captured.add(id),releasePointerCapture:id=>captured.delete(id),
    hasPointerCapture:id=>captured.has(id)
  })
  const mesh=size=>new T.Mesh(new T.BoxGeometry(...size),new T.MeshStandardMaterial())
  const bodies=sim.items.map(o=>mesh(o.size))
  const cover=mesh([1.1,1.1,.18])
  cover.visible=occluded
  scene.add(...bodies,cover)
  const scale=fit(width,height,false)
  const gl={info:{memory:{}},domElement:canvas,render(){
    camera.updateMatrixWorld()
    scene.updateMatrixWorld()
  }}
  const ui=bindView({scene,camera,orbit,gl,scale:()=>scale},sim,bodies,[...bodies,cover])
  const input=controls(canvas,controller.signal,sim,ui,{play(){},burst(){}},()=>clock.paused||!!sim.hold.events,time)
  const body=sim.items[0].body
  let draw=0
  function paint(){
    // An opaque foreground plane in the same raycast list, deliberately
    // without an interactive owner. Both controls use identical world poses.
    const position=new T.Vector3().copy(body.translation())
    const front=camera.isPerspectiveCamera?camera.position.clone().sub(position).normalize():
      camera.getWorldDirection(new T.Vector3()).negate()
    cover.position.copy(position).addScaledVector(front,1.5)
    cover.quaternion.copy(camera.quaternion)
    ui.render()
    draw++
  }
  const {api,close}=controlledSession(time,{
    clock,paint,read:()=>({tick:sim.tick,draw,received:input.received}),cancel:input.cancel,
    simulate(){
      if(!collision){
        const [x,y,z]=path(Math.min(at,sim.tick+1))
        body.setNextKinematicTranslation({x,y,z})
      }
      sim.step()
      input.sync()
      return !!sim.hold.events
    }
  })
  const epoch=api.state().epoch
  const send=(op,units=time.units)=>{
    const s=api.state()
    const result=api.send({epoch,seq:s.seq+1,op,units,tick:sim.tick,received:input.received})
    trace.commands.push({op,...result})
  }
  function sample(){
    const {screen,visible,projection,orbit}=ui.observe()
    // Convert Three's column-major storage to rows for the independent dot products.
    const matrix=projection.matrix.map((_,i,a)=>a[(i%4)*4+Math.floor(i/4)])
    const world=new T.Vector3().copy(body.translation()).toArray()
    const center=project(world,{...projection,matrix})
    assert(gap(center,screen.target)<1e-8)
    return {epoch,tick:sim.tick,draw,projection,orbit,world,center,visible:visible.target,
      point:[Math.fround(center[0]+offset),Math.fround(center[1])]}
  }
  function pointer(type,[clientX,clientY]){
    const n=input.received
    canvas.dispatchEvent(Object.assign(new Event(type),{
      clientX,clientY,pointerId:1,pointerType:mode,isPrimary:true,button:0
    }))
    eq(input.received,n+1)
    send('barrier')
  }
  function dispatch(s){
    const live=sample()
    if(s.epoch!==epoch||s.tick!==sim.tick||JSON.stringify(s.projection)!==JSON.stringify(live.projection)||
       s.draw!==draw)throw Error('STALE_VIEW')
    pointer('pointerdown',s.point)
    pointer('pointerup',s.point)
  }
  try{
    if(collision){
      trace.launch={x:4.8,y:0,z:0}
      body.setLinvel(trace.launch,true)
    }
    paint()
    if(profile==='movingCamera'){
      send('advance',18*50)
      const stale=sample()
      pointer('pointerdown',[15,190])
      pointer('pointermove',[165,245])
      pointer('pointerup',[165,245])
      const fresh=sample(),before=api.state()
      eq(stale.tick,fresh.tick)
      assert.notDeepEqual(stale.projection,fresh.projection)
      assert(gap(stale.point,fresh.point)>10)
      assert.throws(()=>dispatch(stale),/STALE_VIEW/)
      eq(api.state(),before)
      trace.stale={stale,fresh,rejected:true}
    }
    send('advance',at*50)
    trace.frames=sim.frames.map(f=>{
      const {position,velocity}=f.objects[0]
      return {tick:f.tick,position,velocity,contacts:f.contacts}
    })
    eq(trace.frames.length,at+1)
    trace.speed=checkMotion(profile,trace.frames)
    const s=trace.sample=sample()
    eq(s.tick,at)
    eq(s.visible,!occluded)
    const [x,y]=s.point
    assert(x>0&&x<width&&y>0&&y<height)
    trace.foreground={visible:cover.visible,position:cover.position.toArray(),rotation:cover.quaternion.toArray()}
    dispatch(s)
    const [down,up]=input.samples.slice(-2)
    for(const event of [down,up]){
      eq([event.tick,event.units,event.pointerType,event.x,event.y],[at,at*50,mode,x,y])
      eq(event.ray.projection,s.projection)
      eq(event.hitId,occluded?null:'target')
      const hits=event.ray.hits
      if(occluded){
        eq(hits.slice(0,2).map(h=>h.id),[null,'target'])
        assert(hits[0].distance<hits[1].distance)
      }else{
        eq(hits[0].id,'target')
        eq(event.visible,true)
        eq(s.point,[Math.fround(event.center[0]+offset),Math.fround(event.center[1])])
      }
    }
    eq(captured.size,0)
    eq(sim.hold.events,0)
    send('advance',(at+6)*50)
    trace.end={...api.state(),on:sim.items[0].on,events:sim.hold.events}
    eq([trace.end.on,trace.end.events,trace.end.tick],occluded?[false,0,36]:[true,1,31])
  }finally{
    trace.input=input.samples
    close()
    controller.abort()
    disposeTrees([scene])
    try{sim.dispose()}catch(error){trace.cleanupError=error.stack}
  }
}

const results=[]
for(const job of plan){
  const trace={job,commands:[],pass:false}
  try{
    run(job,trace)
    assert(!trace.cleanupError,trace.cleanupError)
    if(job.occluded){
      const clear=results.at(-1)
      assert(clear.pass)
      eq(trace.sample.point,clear.sample.point)
      eq(trace.sample.projection,clear.sample.projection)
      eq(trace.frames,clear.frames)
    }
    trace.pass=true
  }catch(e){
    trace.error=e.stack
    console.error(job.profile,job.mode,job.occluded,e.message.slice(0,150))
  }
  results.push(trace)
}
const summary={expected:plan.length,passed:results.filter(t=>t.pass).length,
  staleRejected:results.filter(t=>t.stale?.rejected).length}
const report={schema:'offline-motion/1',scope:'synthetic pointers and CPU raycasts only',identity,summary,plan,results}
writeFileSync(output,JSON.stringify(report)+'\n',{flag:'wx'})
console.log(output,summary,sha(readFileSync(output)))
eq(summary,{expected:32,passed:32,staleRejected:4})
