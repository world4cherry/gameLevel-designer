import {deepStrictEqual as equal,ok} from 'node:assert/strict'
import {assess,requireInteraction} from '../tools/replay-core.ts'
import {checkCapture,checkPress} from '../tools/trace-audit.ts'
import {verifyObservation} from '../tools/observe-r10.ts'
import {project,inViewport} from '../tools/input-proof.ts'
import {hash,levels,read} from './ct-plan.mjs'
import {viewport} from './ct-drive.mjs'

function checkSchedule(job,t){
  const {steps,observeMs,timeoutMs,kind}=job.test
  let units=0,i=0,press,shift=job.offset,last,pending=false
  const waits=job.variant==='C'?[[0,0,600]]:[]
  const chunks=[]
  let current=0
  function advance(target){
    const end=Math.min(target,t.last.units)
    while(current<end){
      const n=job.variant==='A'?1:job.variant==='B'?[1,7,13][chunks.length%3]:1000
      current=Math.min(end,50*(Math.floor(current/50)+n))
      chunks.push(current)
    }
  }
  for(const [step,s] of steps.entries()){
    const start=units
    units+=3*s.durationMs
    ok(s.durationMs<=s.timeoutMs&&units<=3*timeoutMs,'E_CT_TIMEOUT')
    if(s.type==='wait'){advance(units);continue}
    const draw=t.draws[t.dispatch[i]?.draw-1]
    ok(draw,'E_CT_DRAW')
    const goal=s.target?draw.screen[s.target]:s.world?project(s.world,draw.projection):s.repeat?press:[s.x,s.y]
    if(s.target)ok(draw.visible[s.target],'E_CT_VISIBLE')
    function expect(type,at,point){
      advance(at)
      const event=t.input[i],sent=t.dispatch[i]
      equal([sent.step,sent.type,sent.units],[step,type,at],'E_CT_STEP '+step)
      equal([sent.x,sent.y],point,'E_CT_AIM '+step)
      equal([event.pointerType,event.type,event.units,event.seq],[job.mode,'pointer'+type,at,i+1])
      ok(inViewport(event.x,event.y,viewport(job.mode)),'E_CT_VIEW')
      const near=point.map(Math.fround)
      const exact=near[0]===event.x&&near[1]===event.y
      ok(exact||job.mode==='mouse'&&Math.floor(point[0])===event.x&&Math.floor(point[1])===event.y,
        'E_CT_POINT '+i+' '+[event.x,event.y]+' vs '+near)
      last=point
      i++
      return event
    }
    if(s.type==='move'){
      const from=last,immediate=pending&&steps[step-1]?.type==='down'&&!steps[step-1].durationMs
      for(let j=1;j<=10;j++){
        const f=immediate?(j/10)*(2-j/10):j/10
        expect('move',start+Math.round(3*s.durationMs*j/10),j===10?goal:goal.map((p,k)=>from[k]+f*(p-from[k])))
      }
      pending=false
      continue
    }
    if(s.type!=='up'){
      if(job.variant==='C'&&s.target)waits.push([i,start,75])
      press=[goal[0]+shift,goal[1]]
      const hit=expect('down',start,press)
      if(s.target)equal(hit.center,goal,'E_CT_CENTER')
      equal(hit.ray.projection,draw.projection,'E_CT_CAMERA')
      pending=hit.gesture==='pending'
      shift=0
    }else if(last[0]!==goal[0]||last[1]!==goal[1])expect('move',start,goal)
    advance(units)
    if(s.type!=='down')expect('up',units,last)
  }
  equal([i,units,shift],[t.input.length,t.scheduledEnd,0])
  // A trailing solution wait can outlast the victory animation. The world
  // stops on the final presentation draw. Never truncate an action or a negative.
  const tail=steps.at(-1)
  if(units!==t.observeAt.units){
    ok(kind==='solution'&&tail.type==='wait'&&t.observeAt.finished&&t.last.units===t.observeAt.units&&
       units>t.last.units&&units-tail.durationMs*3<=t.last.units&&t.presentation.history.at(-1)?.units===t.last.units,
       'E_CT_EARLY_END')
  }
  equal(t.waits.map(w=>[w.received,w.units,w.ms]),waits)
  ok(t.waits.every(w=>Number.isFinite(w.elapsed)&&w.elapsed>=w.ms))
  ok(i>0&&t.last.units<=3*timeoutMs,'E_CT_TIMEOUT')
  if(kind==='author'){
    equal(t.last.units,Math.max(units+observeMs*3,50*(t.observeAt.tick+1)),'E_CT_OBSERVE')
    ok(t.tick>t.input.at(-1).tick,'E_CT_SHORT')
    advance(t.last.units)
  }else{
    ok(t.last.finished&&t.presentation.history.at(-1)?.pageShown,'E_CT_PRESENTATION')
    while(current<t.last.units)advance(current+1500)
  }
  equal(t.commands.filter(s=>s.op==='advance').map(s=>s.units),chunks,'E_CT_CHUNKS')
}

export function checkCommands(t){
  let prev=t.initial
  equal([prev.seq,prev.received,prev.tick,prev.units,prev.finished],[0,0,0,0,false])
  ok(prev.draw>=3&&prev.epoch,'E_CT_INITIAL')
  for(const {op,...s} of t.commands){
    equal([s.epoch,s.seq],[prev.epoch,prev.seq+1],'E_CT_SEQUENCE')
    ok(Number.isSafeInteger(s.units)&&s.tick>=prev.tick&&s.draw>prev.draw,'E_CT_ORDER')
    const d=t.draws[s.draw-1]
    equal([d.tick,d.received],[s.tick,s.received],'E_CT_RECEIPT')
    equal(d.units,s.units)
    if(op==='barrier'){
      const i=prev.received,a=t.dispatch[i],e=t.input[i]
      equal([s.units,s.tick,s.received],[prev.units,prev.tick,i+1])
      equal([a.draw,a.tick,a.units,a.seq,e.units,e.tick],[prev.draw,prev.tick,prev.units,i+1,prev.units,prev.tick])
      ok(a.ack>=a.wall&&(!i||a.wall>=t.dispatch[i-1].ack),'E_CT_ACK')
    }else ok(op==='advance'&&s.units>prev.units&&s.received===prev.received&&!prev.finished,'E_CT_ADVANCE')
    prev=s
  }
  equal(prev,t.last)
  equal([prev.draw,prev.tick,prev.received,t.dispatch.length],[t.draws.length,t.tick,t.input.length,t.input.length])
  ok(t.draws.every((d,i)=>Number.isSafeInteger(d.units)&&d.units>=50*d.tick&&(!i||d.units>=t.draws[i-1].units)))
  ok(t.frames.every(f=>Number.isFinite(f.randomState)&&f.units===50*f.tick),'E_CT_STATE')
}

export function validate(job,t,png){
  equal([t.schema,t.session,t.job,t.errors,t.pauses,t.ready,t.paused],['ct-browser/1',job.session,hash(job),[],[],true,false])
  checkCapture(png)
  equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),job.viewport)
  const level=read(levels+'/'+job.key.replace('@','/')+'/level.json')
  verifyObservation(t,{...level,seed:job.seed})
  checkCommands(t)
  checkPress(t,job.mode,job.offset,job.test.steps)
  const {actual,failures}=assess(t.frames,job.test.expected)
  equal(failures,[],'E_CT_EXPECTED '+failures.join(','))
  checkSchedule(job,t)
  if(job.test.kind==='solution')requireInteraction(t.frames,t.input,actual.firstSettlementTick)
  return actual
}

// Display-only particle count changes with the host's animation frames.
// Preserve it in the raw record, together with wall times and pointer IDs.
export function canonical(t){
  function contact(c){
    if(c.from<c.to||c.from===c.to&&c.fromPart<=c.toPart)return c
    return {...c,from:c.to,to:c.from,fromPart:c.toPart,toPart:c.fromPart,normal:c.normal.map(x=>-x||0)}
  }
  const sort=(a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:JSON.stringify(a)>JSON.stringify(b)?1:0
  return {frames:t.frames.map(({time,contacts,objects,...f})=>({...f,
      objects:[...objects].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0),contacts:contacts.map(contact).sort(sort)})),
    input:t.input.map(({time,receivedAt,pointerId,...e})=>e),
    draws:t.draws.map(({time,startedAt,particles,...d})=>d),history:t.presentation.history.map(({time,...e})=>e)}
}
export function compare(a,b,path=''){
  if(Object.is(a,b))return
  if(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)){
    for(const key of new Set([...Object.keys(a),...Object.keys(b)]))compare(a[key],b[key],path+'/'+(a[key]?.id??key))
    return
  }
  throw Error('E_CT_DIFF '+path+' '+String(a)+' vs '+String(b))
}
