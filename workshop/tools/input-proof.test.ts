import {expect,it} from 'vitest'
import {checkInput,project} from './input-proof'
import {assess,options,plan,type Trial} from './replay-core'
import level from '../contracts/examples/level.json'
import solution from '../contracts/examples/solution.json'
import acceptance from '../contracts/examples/acceptance.json'
import type {Level} from '../engine/types'

const viewport={width:390,height:844}
const view={...viewport,left:0,top:0,matrix:[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]}
const state={ready:true,paused:false,pauses:[],tick:50,projection:view,timing:[]}
const test:Trial={kind:'author',id:'probe',timeoutMs:1000,observeMs:100,
  expected:{raw:{inZone:1},tolerance:0,settlements:0},steps:[]}
const budget={durationMs:0,timeoutMs:600}

it('I1 clips the projected depth and CSS rectangle before dispatch',()=>{
  expect(project([0,0,0],{...view,left:10,top:4})).toEqual([205,426])
  expect(project([-1,1,-1],view)).toEqual([0,0])
  for(const world of [[1,0,0],[0,-1,0],[0,0,1.1],[0,0,-1.1],[0,NaN,0],[0,0]])
    expect(()=>project(world,view)).toThrow('E_INPUT')
  for(const patch of [{width:0},{height:-1},{left:NaN},{matrix:[]},{matrix:[...Array(15).fill(0),1]},
    ...[0,-1,NaN,Infinity].map(w=>({matrix:[...view.matrix.slice(0,15),w]}))])
    expect(()=>project([0,0,0],{...view,...patch})).toThrow('E_INPUT')
})

it('I1/I2 rejects orphan repeats, repeat drags and missing objects in the negative criteria',()=>{
  const opts=options(['--id',level.id,'--revision','1'])
  const make=(steps:object[],raw:object={inZone:0})=>plan(opts.selections[0],opts,level as Level,solution,
    {...acceptance,cases:[{...acceptance.cases[0],steps,expected:{...test.expected,raw}}]})
  const repeat={type:'click',repeat:true,...budget}
  expect(()=>make([repeat])).toThrow('/repeat')
  expect(()=>make([{type:'down',x:3,y:5,...budget},{...repeat,type:'move'}])).toThrow('/steps/1')
  expect(()=>make([],{'objects/absent/dragging':false})).toThrow('E_REF')
})

it('I1 binds each world step to the latest camera while repeat keeps the previous press',()=>{
  const rotated={...view,matrix:[0,0,-1,0, 0,1,0,0, 1,0,0,0, 0,0,0,1]}
  const world:Trial['steps'][number]={type:'click',world:[.5,0,0],...budget}
  const trial:Trial={...test,steps:[world,{type:'click',repeat:true,...budget},world]}
  const dispatch=[292.5,292.5,195].flatMap((x,step)=>['down','up'].map((type,index)=>
    ({step,x,y:422,type,ms:step*100+10+index})))
  const trace={...state,projection:rotated,dispatch,
    draws:[{seq:1,time:1,received:0,projection:view},{seq:2,time:80,received:2,projection:rotated}],
    timeline:[{start:0,end:50,draw:1,selectedMs:5},{start:100,end:150},
      {start:200,end:250,draw:2,selectedMs:205},{start:250,end:350,tick:5}],
    input:dispatch.map(e=>({...e,tick:1,type:'pointer'+e.type,pointerType:'touch',
      pointerId:e.step+1,receivedAt:e.ms+1}))}
  const check=()=>checkInput(trace,'touch',0,trial,350,viewport)
  check()
  trace.timeline[2].draw=1
  expect(check).toThrow('/world draw')
  trace.timeline[2].draw=2
  for(const i of [2,3])trace.input[i].x=trace.dispatch[i].x=195
  expect(check).toThrow('/point')
})

function drag(){
  const steps:Trial['steps']=[{type:'down',x:10,y:10,...budget},
    {type:'move',x:110,y:10,...budget,durationMs:250},{type:'up',x:110,y:10,...budget},
    {type:'wait',...budget,durationMs:50}]
  const dispatch=Array.from({length:12},(_,i)=>({
    type:i===0?'down':i===11?'up':'move',x:10+Math.min(i,10)*10,y:10,
    ms:5+Math.min(i,10)*25,step:i===0?0:i===11?2:1}))
  const input=dispatch.map(e=>({...e,receivedAt:e.ms,time:e.ms,tick:1,pointerType:'touch',pointerId:1,type:'pointer'+e.type}))
  const trace={...state,dispatch,input,draws:[{projection:view}],timeline:[
    {start:0,end:5},{start:5,end:255},{start:255,end:260},{start:260,end:310},{start:310,end:410,tick:5}]}
  const check=()=>checkInput(trace,'touch',0,{...test,steps},410,viewport)
  return {check,trace,steps}
}

it('I3 counts five distinct intermediate receipts at 250 ms, including an endpoint confirmed on release',()=>{
  const {check,trace}=drag()
  check()
  trace.input.splice(6,5)
  check()
  trace.input.splice(5,1)
  expect(check).toThrow('5 intermediate')
})

it('I2/I3 rejects incomplete gestures, replacement, cross-finger input, shortened windows and timeouts',()=>{
  type Trace=ReturnType<typeof drag>['trace']
  const faults:((trace:Trace)=>void)[]=[
    t=>{t.input.pop()},t=>{t.input[2].pointerId++},t=>{t.input[2].pointerType='mouse'},
    t=>{t.input[1].type='pointercancel'},t=>{t.input[11].receivedAt--},
    t=>{t.input[11].time--},t=>{t.input[11].x++},t=>{t.dispatch[3].step=0},
    t=>{t.dispatch[3].x=t.input[3].x=99},t=>{t.dispatch.splice(1,1)},
    t=>{t.timeline[3].end--},t=>{t.timeline[4].end--},t=>{t.timeline.splice(0)},
    t=>{t.timeline[2].end=855},t=>{t.paused=true},t=>{t.tick=1}
  ]
  for(const change of faults){
    const {check,trace}=drag()
    change(trace)
    expect(check,String(change)).toThrow()
  }
})

it('I3 binds a moving offset tap to its sample and the visible centre on receipt',()=>{
  const trial:Trial={...test,steps:[{type:'click',target:'button',...budget}]}
  const draws=[10,12,14].map((x,i)=>({seq:i+1,tick:2*i,time:10*i,received:0,
    projection:view,screen:{button:[x,100]},visible:{button:true}}))
  const dispatch=['down','up'].map((type,i)=>({step:0,type,ms:10+i,target:'button',visible:true,x:18,y:100}))
  const input=dispatch.map((e,i)=>({...e,time:25+i,receivedAt:25+i,tick:4,seq:i+1,
    type:'pointer'+e.type,hitId:'button',center:[14,100],pointerType:'touch',pointerId:1}))
  const timing=[{step:0,target:'button',touch:true,offset:4,
    sample:{seq:2,tick:2,drawMs:10,lead:2,center:[12,100],selectedMs:12,viewport:[390,844]},
    receivedMs:25,receivedTick:4,eventMs:25,actual:[18,100],receivedCenter:[14,100],hitId:'button'}]
  const trace={...state,input,draws,dispatch,timing,timeline:[{start:0,end:50},{start:50,end:150,tick:5}]}
  const check=()=>checkInput(trace,'touch',4,trial,150,viewport)
  check()
  timing[0].sample.center[0]++
  expect(check).toThrow('/draw')
  timing[0].sample.center[0]--
  draws[2].screen.button[1]=input[0].center[1]=timing[0].receivedCenter[1]=101
  expect(check).toThrow('/offset')
})

it('I2 requires the final success page on the first settlement tick, including on reread',()=>{
  const {trace,steps}=drag()
  const trial:Trial={...test,steps,kind:'solution',id:'solve',observeMs:0,
    expected:{settlements:1,raw:{},tolerance:0}}
  const frames=[{tick:49,events:0},{tick:50,events:1}]
  const audit=(history?:unknown,legacy=false,archive=false)=>checkInput({...trace,frames,
    presentation:{history},timeline:archive?undefined:trace.timeline},'touch',0,trial,410,viewport,legacy)
  const shown={tick:50,pageShown:true}
  audit([{...shown,pageShown:false},shown])
  for(const history of [undefined,[],[shown,{...shown,pageShown:false}],[{...shown,pageShown:1}],
    [{...shown,tick:49}],[{tick:49,pageShown:false},shown]])
    expect(()=>audit(history)).toThrow('/presentation/history')
  expect(()=>audit(undefined,true)).toThrow('/presentation/history')
  expect(()=>audit([{...shown,tick:49}],true,true)).toThrow('/presentation/history')
  audit(undefined,true,true)
  frames[0].events=1
  expect(()=>audit([shown])).toThrow('/presentation/history')
})

it('preserves a forbidden settlement as the failure when physics has already stopped',()=>{
  const trace={...state,timeline:[{start:0,end:100,tick:50}],input:[],dispatch:[],draws:[],
    frames:Array.from({length:51},(_,tick)=>({tick,events:Number(tick===50),inZone:1}))}
  checkInput(trace,'touch',0,test,100,viewport)
  expect(assess(trace.frames as any,test.expected).failures.length).toBeGreaterThan(0)
  trace.frames[50].events=0
  expect(()=>checkInput(trace,'touch',0,test,100,viewport)).toThrow('/observeMs/clock')
})

it('binds the world release to the current draw while the last touchmove is queued',()=>{
  const {trace,steps,check}=drag()
  for(const e of [...trace.input,...trace.dispatch]){e.x+=85;e.y=422}
  Object.assign(steps[0],{x:95,y:422})
  Object.assign(steps[1],{x:195,y:422})
  steps[2]={type:'up',world:[0,0,0],...budget}
  Object.assign(trace.timeline[2],{draw:1,selectedMs:256})
  Object.assign(trace.draws[0],{time:252,received:10})
  Object.assign(trace.input[10],{time:255,receivedAt:263})
  Object.assign(trace.input[11],{time:258,receivedAt:280})
  check()
  trace.input[10].time=257
  expect(check).toThrow('/world draw')
  trace.input[10].time=255
  trace.input[10].receivedAt=281
  expect(check).toThrow('/world draw')
  trace.input.pop()
  expect(check).toThrow()
})
