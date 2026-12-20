import {expect,it} from 'vitest'
import type {Level} from '../engine/types'
import type {Trial} from './replay-core'
import {checkObservation} from './trace-audit'

// One stationary body and a pure-wait negative exercise the full evidence
// reader without a browser, an authored answer or any private expectations.
function fixture(){
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC','base64')
  const id='item',revision=1,seed=42,prefab='box@1',tags:string[]=[]
  const level={id:'fixture',revision,seed,objects:[{id,prefab,tags,physics:{type:'fixed'}}],zones:[]} as unknown as Level
  const position=[0,0,0],orientation=[0,0,0,1],size=[1,1,1]
  const projection={width:1,height:1,left:0,top:0,matrix:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}
  const objects=[{id,position,orientation,size,worldCom:position,velocity:position,angularVelocity:position,
    rotation:position,on:false,mass:1,dragging:false,alive:true,locked:false,sleeping:false,resetting:false,
    enabled:true,present:true,escapePosition:null,zones:[],zoneParts:[],colliders:[{index:0,shape:'box',
      present:true,enabled:true,sensor:false,position,orientation,size,offset:position,localOrientation:orientation}]}]
  const frames=[0,1].map(tick=>({tick,events:0,objects,sensors:[],contacts:[],contactCount:0,
    inputs:[],actionCount:0,time:tick*20}))
  const draws=frames.map(({tick,time})=>({seq:tick+1,tick,time,projection,received:0,screen:{item:[.5,.5]},
    scales:{item:size},visible:{item:true}}))
  const timeline=[{start:0,end:20,tick:0}]
  const trace={frames,draws,tick:1,rendered:2,seed,dt:1/60,errors:[],input:[],dispatch:[],timing:[],
    timeline,projection,ready:true,paused:false,pauses:[],
    raw:{schemaVersion:1,id:level.id,revision,subjects:[{id,prefab,tags}],received:0}}
  const trial:Trial={kind:'author',id:'idle',steps:[],timeoutMs:1020,observeMs:20,
    expected:{settlements:0,tolerance:0,raw:{'objects/item/on':false}}}
  const report={levelId:level.id,revision,seed,caseId:'idle',device:'Edge 1x1 touch',result:'通过',errorCode:null,
    input:[],failures:[],elapsedMs:40,expected:{...trial.expected,timeoutMs:1020,observeMs:20},
    actual:{kind:'author',observedSeed:seed,samples:[],actionMs:20,tick:1,
      raw:{'objects/item/on':false},settlements:0,firstSettlementTick:null}}
  const seen=new Set<string>()
  const audit=(legacy=false)=>checkObservation(trace,level,'touch',0,trial.steps,png,true,
    {report,trial,viewport:'1x1',seen,legacy})
  return {trace,report,audit}
}

it('I2 a complete legacy record cannot replace a new one and a trace cannot be reused',()=>{
  const {audit,trace}=fixture()
  Reflect.deleteProperty(trace,'timeline')
  expect(()=>audit()).toThrow('/timeline')
  audit(true)
  expect(()=>audit(true)).toThrow('重复轨迹')
})

it('I2/I3 recomputes identity, raw values, window and all settlements before accepting a negative',()=>{
  type Case=ReturnType<typeof fixture>
  const faults:((c:Case)=>void)[]=[
    c=>c.report.caseId='other',c=>c.report.actual.kind='solution',c=>c.report.actual.observedSeed++,
    c=>c.report.device='Edge 1x1 mouse',c=>c.trace.projection.width++,c=>c.report.expected.observeMs--,
    c=>c.report.expected.timeoutMs++,c=>c.report.expected.tolerance++,c=>c.report.actual.actionMs--,
    c=>c.trace.frames[0].events++,c=>c.trace.frames[1].objects[0].on=true,
    c=>c.report.actual.raw['objects/item/on']=true,c=>c.report.result='失败'
  ]
  fixture().audit()
  for(const change of faults){
    const c=fixture()
    change(c)
    expect(()=>c.audit(),String(change)).toThrow('核验失败')
  }
})

it('rejects an idle observation when only the host timer advances',()=>{
  const {audit,trace}=fixture()
  trace.timeline[0].tick=trace.tick
  expect(()=>audit()).toThrow('/observeMs/clock')
})
