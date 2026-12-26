import {expect,it} from 'vitest'
import {mkdirSync,mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {authorDiagnosis} from './author-diagnosis'
import {BoxGeometry,Group,Matrix4,Mesh,MeshStandardMaterial,Scene,Vector3} from 'three'
import type {Level} from '../engine/types'
import {createCamera} from '../player/camera-projection'
import {bindView,disposeTrees,type PickEvidence} from '../player/stage'
import {diagnoseInput,inputPreflight,readIntents,type Intent} from './input-diagnosis'
import {project} from './input-proof'
import {referenceLens} from './framing-audit'
import type {Step} from './replay-core'

const viewport={width:390,height:844}
const level:Level={id:'fixture',schemaVersion:1,revision:1,seed:17,
  scene:{template:'studio@1',gravity:[0,-9.81,0]},
  objects:[{id:'item',prefab:'box@1',position:[0,.6,0],physics:{type:'kinematic'}}],
  zones:[],winCondition:{type:'still',tag:'sample'},onWin:[]}
const duration={durationMs:0,timeoutMs:1000}
const steps:Step[]=[{type:'click',x:100,y:200,...duration}]
const test={kind:'author',id:'sample',steps,observeMs:100}
const solution={steps:[{type:'click',target:'item',...duration}] as Step[]}
const intent:Intent={kind:'author',caseId:test.id,step:0,object:'item'}
const doc={schemaVersion:1,levelId:level.id,revision:1,seed:17,intents:[intent]}

it('binds optional expectations to the project, case, press and subject without overriding target',()=>{
  const tests=[test,{...solution,id:'solve',kind:'solution',observeMs:0}]
  expect(readIntents(level,tests)).toEqual([])
  expect(readIntents(level,tests,doc)).toEqual([intent])
  for(const row of [null,{...doc,seed:0},{...doc,revision:2},{...doc,levelId:'absent'},
    {...doc,schemaVersion:2},{...doc,pass:true},{...doc,intents:[intent,intent]},
    ...[{caseId:'unknown'},{step:1},{object:'absent'},{gesture:'wrong'},{tolerance:1},
      {result:'stationary',tolerance:-1},{result:'moved',object:undefined},{pass:true},
      {caseId:'solve',kind:'solution',result:'blocked'}].map(p=>({...doc,intents:[{...intent,...p}]}))])
    expect(()=>readIntents(level,tests,row)).toThrow('E_INTENT')
  expect(()=>readIntents(level,[{...test,steps:[{type:'wait',...duration}]}],doc)).toThrow('expected down')
})

it('checks starts, all interior samples, endpoints and float rounding per device',()=>{
  const path:Step[]=[{type:'down',x:100,y:10,...duration},{type:'move',x:700,y:10,...duration},
    {type:'up',x:390-1e-8,y:10,...duration},{type:'click',repeat:true,...duration}]
  const {checks,issues,pending}=inputPreflight(level,solution,{cases:[{...test,steps:path}]})
  expect(checks.filter((c:any)=>c.intermediate===9)).toHaveLength(2)
  expect(issues.every((i:any)=>i.mode==='touch')).toBe(true)
  expect(issues).toContainEqual(expect.objectContaining({step:1,sample:5,x:400,reason:'path-outside-viewport'}))
  expect(issues).toContainEqual(expect.objectContaining({step:2,reason:'outside-viewport'}))
  expect(pending).toHaveLength(2)
})

it.each(['orthographic','perspective'] as const)('reprojects %s world, zoom, turn, reset and clipped depth',camera=>{
  const setup={...level,scene:{...level.scene,camera,orbit:{}}}
  function initial(){
    const {camera,fit,orbit}=createCamera(setup)
    fit(viewport.width,viewport.height,false)
    const current=()=>({...viewport,matrix:new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray()})
    return {current,orbit}
  }
  const {current,orbit}=initial()
  const start=current(),p=[1,0,1]
  orbit!.rotate(90,45)
  expect(project(p,current())).not.toEqual(project(p,start))
  const turned=current()
  orbit!.scale(1.4)
  expect(project(p,current())).not.toEqual(project(p,turned))
  expect(initial().current()).toEqual(start)
  const result=inputPreflight(setup,{steps:[{type:'click',world:[0,0,0],...duration},
    {type:'click',world:[0,30,30],...duration}]},{cases:[]})
  expect(result.issues).toContainEqual(expect.objectContaining({mode:'touch',reason:'projection-depth'}))
  expect(result.checks).toContainEqual(expect.objectContaining({step:0,mode:'touch',point:project([0,0,0],start)}))
})

it.each(['parallel@1','mild@1','natural@1'] as const)(
  'identifies %s preflight geometry and leaves unknown layout or changed orbit for a live sample',profile=>{
    const framed:Level={...level,scene:{...level.scene,art:'art@1',orbit:{minPitch:31,maxPitch:80},
      camera:profile==='parallel@1'?'orthographic':'perspective',framing:{profile,min:[-4,-.5,-3.5],max:[4,3.5,3.5]}}}
    const path:Step[]=[{type:'down',world:[1,0,2],...duration},{type:'move',world:[1,0,-2],...duration},
      {type:'up',world:[1,.1,0],...duration}]
    for(const collection of [false,true]){
      const report=inputPreflight(framed,{steps:path},{cases:[]},undefined,collection)
      expect(report.issues).toEqual([])
      expect(report.pending).toHaveLength(2)
      expect(report).toMatchObject({framing:{collection,profile,initial:[{mode:'mouse'},{mode:'touch'}]}})
      for(const c of report.checks as any[]){
        const lens=referenceLens(framed.scene,c.viewport,collection)
        const point=project(path[c.step].world!,{...c.viewport,matrix:lens.matrix})
        expect(c.point[0]).toBeCloseTo(point[0],5)
        expect(c.point[1]).toBeCloseTo(point[1],5)
        expect(c.live).toBe(c.step===2)
      }
    }
    const unknown=inputPreflight(framed,{steps:path},{cases:[]})
    expect(unknown.checks.every((c:any)=>c.live&&c.point===null)).toBe(true)
    expect(unknown.pending).toContainEqual(expect.objectContaining({reason:'unknown-layout'}))
  })

it.runIf(import.meta.env.MODE==='observe')('observes the same first hit and hidden decoration without a second ray',()=>{
  const {camera,fit}=createCamera(level)
  fit(viewport.width,viewport.height,false)
  camera.updateMatrixWorld()
  const scene=new Scene(),mesh=new Mesh(new BoxGeometry(),new MeshStandardMaterial())
  mesh.position.set(0,.6,0)
  const prop=new Group().add(mesh.clone())
  prop.position.copy(camera.position).sub(mesh.position).normalize().multiplyScalar(3)
  scene.add(mesh,prop)
  scene.updateMatrixWorld(true)
  const stage={camera,scene,gl:{domElement:{getBoundingClientRect:()=>({...viewport,left:0,top:0})}}} as unknown as Parameters<typeof bindView>[0]
  const sim={items:[{s:{id:'item'}}]} as Parameters<typeof bindView>[1]
  const ui=bindView(stage,sim,[mesh],[mesh,prop])
  const evidence:PickEvidence[]=[]
  const pick=()=>ui.pick({clientX:195,clientY:422},new Vector3(),e=>evidence.push(e))
  expect(pick()).toBeUndefined()
  expect(evidence[0].hits.map(h=>h.id)).toEqual([null,'item'])
  prop.visible=false
  expect(pick()).toBe(sim.items[0])
  expect(evidence[1].hits.map(h=>h.id)).toEqual(['item'])
  expect(evidence[1].projection).toMatchObject(viewport)
  disposeTrees([scene])
})

function raw():any{
  const dispatch=['down','up'].map((type,i)=>({step:0,x:100,y:200,type,ms:i,ackMs:i+2}))
  const projection={...viewport,matrix:new Matrix4().toArray(),left:0,top:0}
  const input=dispatch.map((d,i)=>({...d,type:'pointer'+d.type,seq:i+1,time:i+1,receivedAt:i+2,
    hitId:'cover',gesture:'none',tick:0,ray:{projection,hits:[{id:'cover',distance:1},{id:'item',distance:2}]}}))
  const frames=[0,1,2].map(tick=>({tick,events:0,inputs:[],objects:[{id:'item',position:[0,0,0]}],time:tick*50}))
  const draws=frames.map(({time,tick})=>({seq:tick+1,tick,time,received:tick>0?2:0,projection}))
  return {input,frames,draws,dispatch,timeline:[{start:0,end:5},{start:5,end:105,tick:0}]}
}
const diagnose=(trace:any,patch?:Partial<Intent>,failure?:string)=>
  diagnoseInput(trace,test,viewport,failure,patch?[{...intent,...patch}]:[])

it('separates an undeclared risk from a wrong grab, a proven cover and an empty ray',()=>{
  const trace=raw()
  const result=diagnose(trace)
  expect(result.firstError).toBeNull()
  expect(result.risks.map(r=>r.reason)).toContain('multiple-surfaces')
  expect(diagnose(trace,{}).firstError?.reason).toBe('occluded')
  expect(diagnose(trace,{result:'blocked'}).issues).toEqual([])
  trace.input[0].ray.hits.pop()
  expect(diagnose(trace,{result:'blocked'}).firstError?.reason).toBe('occlusion-unproven')
  expect(diagnose(trace,{}).firstError?.reason).toBe('wrong-object')
  trace.input[0].hitId=null
  expect(diagnose(trace,{}).firstError?.reason).toBe('inconsistent-ray')
  delete trace.input[0].ray
  expect(diagnose(trace,{}).firstError?.reason).toBe('no-hit')
})

it('requires motion across all sampled frames, actual accepted actions and the observation window',()=>{
  const trace=raw()
  trace.frames[1].objects[0].position[0]=.02
  expect(diagnose(trace,{result:'blocked'}).firstError?.reason).toBe('unexpected-movement')
  expect(diagnose(trace,{result:'blocked',tolerance:.03}).firstError).toBeNull()
  for(const e of trace.input){e.hitId='item';e.gesture='drag';e.ray.hits.shift()}
  expect(diagnose(trace,{result:'moved'}).firstError?.reason).toBe('no-action')
  trace.frames[1].inputs.push({id:'item',type:'grab'})
  expect(diagnose(trace,{gesture:'drag',result:'moved'}).firstError).toBeNull()
  expect(diagnose(trace,{result:'stationary'}).firstError?.reason).toBe('unexpected-movement')
  trace.frames[1].objects[0].position[0]=0
  expect(diagnose(trace,{result:'stationary'}).firstError).toBeNull()
  expect(diagnose(trace,{result:'moved'}).firstError?.reason).toBe('no-movement')
  trace.frames[1].events=1
  expect(diagnose(trace,{result:'unsettled'}).firstError?.reason).toBe('settlement')
})

it('records changed orbit, ownership, dispatch lag and low frame rate separately',()=>{
  const trace=raw()
  trace.dispatchClock={bounds:{low:0,high:1}}
  for(const e of trace.input){e.hitId=null;e.ray.hits=[];e.gesture='camera';e.orbit={yaw:0,pitch:60,zoom:1};e.receivedAt+=30}
  const camera={object:undefined,result:'cameraChanged'} as const
  expect(diagnose(trace,camera).firstError?.reason).toBe('camera-unchanged')
  trace.input[1].orbit.zoom=1.1
  trace.draws[1].time=98
  expect(diagnose(trace,{}).firstError?.reason).toBe('camera-owned')
  const report=diagnose(trace,camera)
  expect(report.firstError).toBeNull()
  expect(report.risks.map(r=>r.reason)).toEqual(expect.arrayContaining(['dispatch-delay','draw-delay']))
  expect(report.events[0]).toMatchObject({physicsTick:1,receipt:1,drawSeq:2,deliveryMs:[31,32]})
})

it('rejects lost input, touch cancellation, out of bounds, viewport changes and premature observation',()=>{
  for(const [why,change] of [
    ['receipt-missing',(t:any)=>t.input.pop()],['cancelled',(t:any)=>t.input[1].type='pointercancel'],
    ['dispatch-missing',(t:any)=>{t.input=[];t.dispatch=[]}],
    ['outside-viewport',(t:any)=>t.dispatch[0].x=390],
    ['viewport-changed',(t:any)=>t.input[1].ray.projection.width=360],
    ['incomplete-window',(t:any)=>t.timeline[1].end--],['incomplete-window',(t:any)=>t.timeline[1].tick=2]
  ] as const){
    const trace=raw()
    change(trace)
    expect(diagnose(trace,{result:'blocked'}).firstError?.reason).toBe(why)
  }
  expect(diagnose(raw(),{result:'blocked'},'E_TIMEOUT /observeMs').firstError?.reason).toBe('timeout')
})

it('locates the first old world rejection by its sampling draw without guessing the intended object',()=>{
  const trace=raw()
  trace.timeline[1]={start:5,draw:2}
  const report=diagnoseInput(trace,{...test,steps:[...steps,{type:'click',world:[2,0,0],...duration}]},
    viewport,'E_INPUT /world invalid projection or outside viewport')
  expect(report.firstError).toMatchObject({step:1,reason:'outside-viewport',tick:1,detail:{attempted:{x:585,y:422}}})
  expect(report.firstError?.context?.frames.map(f=>f.tick)).toEqual([0,1,2])
})

it('recognizes an unreleased timer-driven carry and refuses a stale pending expectation',()=>{
  const trace=raw()
  trace.input.pop()
  trace.dispatch.pop()
  const down=trace.input[0]
  down.ray.hits.shift()
  Object.assign(down,{hitId:'item',gesture:'pending',actionIndex:0})
  const hold={...test,steps:[{...steps[0],type:'down',durationMs:600}] as Step[]}
  const check=(gesture:Intent['gesture'])=>diagnoseInput(trace,hold,viewport,undefined,[{...intent,gesture}])
  trace.gesture='pending'
  expect(check('pending').issues).toEqual([])
  trace.gesture='carry'
  expect(check('carry').firstError?.reason).toBe('no-action')
  trace.frames[1].inputs.push({id:'item',type:'grab'})
  expect(check('pending').firstError?.reason).toBe('gesture-mismatch')
  expect(check('carry').issues).toEqual([])
  expect(check('carry').gestures[0].owners).toEqual(['pending','carry'])
  delete trace.gesture
  expect(check('carry').issues).toEqual([])
})

it.each([true,false])('attributes two clicks on one tick once per press, with indices=%s',indexed=>{
  const trace=raw()
  for(const e of trace.input){
    e.gesture='click'
    e.ray.hits.shift()
    e.hitId='item'
  }
  trace.input.push(...trace.input.map((e:any)=>({...e,seq:e.seq+2})))
  trace.dispatch.push(...trace.dispatch.map((d:any)=>({...d,step:1})))
  trace.timeline.splice(1,0,{start:2,end:3})
  const actions=trace.frames[1].inputs
  actions.push({id:'item',type:'toggle'},{id:'item',type:'toggle'})
  if(indexed){trace.input[0].actionIndex=0;trace.input[2].actionIndex=1}
  const run=()=>diagnoseInput(trace,{...test,steps:[...steps,...steps]},viewport,undefined,
    [0,1].map(step=>({...intent,step,gesture:'click'})))
  expect(run().issues).toEqual([])
  expect(run().gestures.map(g=>g.actions.length)).toEqual([1,1])
  actions.pop()
  expect(run().firstError).toMatchObject({reason:'no-action',step:1})
  trace.input[1].hitId=null
  trace.input[1].capturedId='item'
  trace.input[1].ray.hits=[]
  if(indexed)trace.input[2].actionIndex=0
  expect(run().firstError).toMatchObject({reason:'no-action',step:0})
  expect(run().gestures.map(g=>g.actions.length)).toEqual([0,1])
})

it('keeps page and driver clocks distinct and rejects a late receipt even if the driver waited',()=>{
  const trace=raw()
  const tail=trace.timeline.at(-1)
  Object.assign(tail,{pageStart:4001,pageEnd:4101})
  trace.input[1].receivedAt=4001
  expect(diagnose(trace).window).toMatchObject({durationMs:100,receiptMs:100,complete:true})
  trace.input[1].receivedAt=4002
  expect(diagnose(trace).window).toMatchObject({durationMs:100,receiptMs:99,complete:false})
  expect(diagnose(trace).firstError?.reason).toBe('incomplete-window')
  delete tail.pageEnd
  expect(diagnose(trace).firstError?.reason).toBe('incomplete-window')
  delete tail.pageStart
  expect(diagnose(trace).window).toMatchObject({receiptMs:null,complete:true})
})

it.each([
  ['E_INPUT /steps/1 outside viewport','outside-viewport'],
  ['E_TIMEOUT /steps/1','timeout'],['E_TRACE /steps/1/receipt','receipt-missing']
])('does not attribute an interrupted drag to absent motion before %s', (failure,reason)=>{
  const trace=raw()
  trace.dispatch.pop()
  trace.input.pop()
  trace.timeline[1]={start:6}
  trace.frames[1].inputs.push({type:'grab',id:'item'})
  const down=trace.input[0]
  down.ray.hits.shift()
  Object.assign(down,{hitId:'item',gesture:'drag'})
  const trial={...test,steps:[{type:'down',target:'item',...duration},
    {type:'move',x:400,y:200,...duration},{type:'up',x:400,y:200,...duration}] as Step[]}
  const check=(result:Intent['result'])=>diagnoseInput(trace,trial,viewport,failure,[{...intent,result}])
  const report=check('moved')
  expect(report.firstError).toMatchObject({step:1,reason})
  expect(report.pending.map(p=>p.reason)).toContain('no-movement')
  expect(check('cameraChanged').pending.map(p=>p.reason)).toContain('camera-unchanged')
  trace.frames[1].inputs=[]
  expect(check('moved').pending.map(p=>p.reason)).toContain('no-action')
  down.ray.hits=[{id:'cover',distance:1}]
  down.hitId='cover'
  expect(check('moved').firstError).toMatchObject({step:0,reason:'wrong-object'})
})

it('reconstructs a historical diagnosis only from the archived case data',()=>{
  mkdirSync('.cache',{recursive:true})
  const tmp=mkdtempDisposableSync(resolve('.cache','input-check-'))
  try{
    const run='evidence/replay-fixture',attempt='selfcheck/1234567890123-abc123'
    const write=(file:string,value:unknown)=>writeFileSync(resolve(tmp.path,file),JSON.stringify(value))
    mkdirSync(resolve(tmp.path,attempt),{recursive:true})
    mkdirSync(resolve(tmp.path,run,'levels/fixture/1'),{recursive:true})
    write(attempt+'/command.json',{op:'check',args:['fixture@1']})
    write(attempt+'/replay.json',{stdout:run+'\n'})
    write(run+'/summary.json',{cases:[{mode:'touch',id:level.id,revision:1,seed:17,kind:test.kind,caseId:test.id,
      result:'失败',code:'E_HIT',firstFailure:'E_HIT /steps/0'}]})
    write(run+'/case-1.json',{device:'Chromium 390x844 touch'})
    write(run+'/case-1.frames.json',raw())
    const read=()=>(authorDiagnosis('fixture@1',tmp.path,'').failures[0] as any).cases[0].inputDiagnosis
    expect(read()).toBeNull()
    write(run+'/levels/fixture/1/acceptance.json',{levelId:level.id,revision:1,seed:17,cases:[{...test,steps:solution.steps}]})
    expect(read().firstError.reason).toBe('occluded')
  }finally{tmp.remove()}
})
