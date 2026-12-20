import {isDeepStrictEqual as same} from 'node:util'
import {Matrix4} from 'three'
import type {Trial} from './replay-core'

type Viewport={width:number,height:number}
type Projection=Viewport&{matrix:number[],left?:number,top?:number}
export type Interval={start:number,tick?:number,end?:number,draw?:number,selectedMs?:number}
const finite=Number.isFinite
export function inViewport(x:number,y:number,{width,height}:Viewport){
  return [x,y,width,height].every(finite)&&x>=0&&x<width&&y>=0&&y<height
}

// Column-major clip matrix from the current draw. Reject invalid depth before
// dividing, including a point behind the near plane of an orthographic view.
export function project(world:number[],view:Projection){
  const bad=()=>Error('E_INPUT /world invalid projection or outside viewport')
  if(!view||!Array.isArray(world)||world.length!==3||!world.every(finite))throw bad()
  const [x,y,z]=world,{matrix:m,width,height,left=0,top=0}=view
  if(!Array.isArray(m)||m.length!==16||!m.every(finite)||![left,top,width,height].every(finite)||
    width<=0||height<=0)throw bad()
  const determinant=new Matrix4().fromArray(m).determinant()
  if(!finite(determinant)||determinant===0)throw bad()
  const row=(i:number)=>x*m[i]+y*m[i+4]+z*m[i+8]+m[i+12]
  const w=row(3),depth=row(2)
  if(!finite(w)||w<=0||!finite(depth)||Math.abs(depth)>w)throw bad()
  const u=width*(1+row(0)/w)/2,v=height*(1-row(1)/w)/2
  if(!inViewport(u,v,view)||![left+u,top+v].every(finite))throw bad()
  return [left+u,top+v]
}

// Pending push/lift retains the existing quick start and deceleration.
export function motionSample(index:number,duration:number,elapsed:number,immediate:boolean){
  const t=index/10
  return {fraction:immediate?t*(2-t):t,wait:immediate?Math.max(0,duration*t-elapsed):duration/10}
}

function check(ok:unknown,why:string):asserts ok{
  if(!ok)throw Error('E_TRACE '+why)
}
const xy=(e:any)=>[e.x,e.y]
const close=(a:number[],b:number[])=>a.length===2&&b.length===2&&a.every((v,i)=>Math.abs(v-b[i])<1e-8)
const received=(sent:any,e:any)=>e?.type==='pointer'+sent.type&&
  Math.fround(sent.x)===e.x&&Math.fround(sent.y)===e.y

// Aiming at a moving object may lead its sampled centre. Bind that prediction
// to the actual draw, independently of event-time hit and offset verification.
function aim(draws:any[],timing:any,target:string,step:number,mode:string,shift:number){
  const p='/timing/'+step
  check(timing?.step===step&&timing.target===target&&timing.touch===(mode==='touch')&&
    timing.offset===shift,p)
  const s=timing.sample,d=draws[s?.seq-1]
  check(d&&d.time===s.drawMs&&d.tick===s.tick&&d.visible[target]&&same(s.center,d.screen[target])&&
    s.selectedMs>=d.time&&finite(s.selectedMs)&&(!draws[s.seq]||s.selectedMs<=draws[s.seq].time)&&
    same(s.viewport,[d.projection.width,d.projection.height]),p+'/draw')
  const [x,y]=s.center
  if(s.lead===0)return [x+shift,y]
  const previous=draws.slice(0,s.seq-1).reverse().find(d=>d.visible[target]&&
    (s.lead===2?d.tick===s.tick-2:d.tick<s.tick))
  check(previous&&finite(s.lead)&&(shift?s.lead===2:s.lead>0&&s.lead<=1),p+'/lead')
  const scale=s.lead/(s.tick-previous.tick)
  const [u,v]=previous.screen[target]
  return [x+(x-u)*scale+shift,y+(y-v)*scale]
}

// Evaluate only a completed run. Failure checkpoints remain evidence of failure.
// Time spans are driver-relative. DOM event timestamps are compared only within
// their own clock. Legacy archives lack spans and can only prove lower bounds.
export function checkInput(state:any,mode:string,offset:number,test:Trial,actionMs:number,
  viewport:Viewport,legacy=false){
  const {dispatch,input,draws,timing,timeline}=state
  const {steps,observeMs,timeoutMs}=test
  check(state.ready&&!state.paused&&state.pauses?.length===0,'/paused')
  check(Array.isArray(timing)&&Array.isArray(dispatch)&&Array.isArray(input),'/input')
  check(legacy&&timeline===undefined||Array.isArray(timeline)&&timeline.length===steps.length+1,'/timeline')
  check(finite(actionMs)&&actionMs>=observeMs&&actionMs<timeoutMs,'/timeoutMs')
  for(const d of [...draws,state]){
    const v=d.projection
    check(v?.width===viewport.width&&v.height===viewport.height&&v.left===0&&v.top===0,'/viewport')
  }
  let last=0
  for(const [i,e] of dispatch.entries()){
    check(finite(e.ms)&&e.ms>=last&&e.ms<=actionMs&&inViewport(e.x,e.y,viewport),'/dispatch/'+i)
    last=e.ms
  }
  let sent=0,got=0,samples=0,clock=0,previousDraw=0
  let point:number[]|undefined,press:number[]|undefined,down:any
  let moves:any[]=[]
  function finish(end:any){
    if(moves.length||!same(xy(down),xy(end))){
      const interior=moves.filter(m=>!same(xy(m),xy(down))&&!same(xy(m),xy(end)))
      check(new Set(interior.map(m=>JSON.stringify(xy(m)))).size>=5&&
        end.receivedAt-down.receivedAt>=250&&end.time-down.time>=250,'/input/drag require 5 intermediate points and 250 ms')
    }
    moves=[]
    down=undefined
  }
  for(const [i,s] of steps.entries()){
    const path='/steps/'+i
    const span=timeline?.[i]
    const from=sent
    while(dispatch[sent]?.step===i)sent++
    const part=dispatch.slice(from,sent)
    if(timeline){
      check(span&&finite(span.start)&&finite(span.end)&&span.start>=clock&&span.end>=span.start&&
        span.end-span.start<s.timeoutMs&&part.every(e=>span.start<=e.ms&&e.ms<=span.end),path+'/timeoutMs')
      clock=span.start
    }
    check(s.durationMs<s.timeoutMs,path+'/durationMs')
    if(s.type==='wait'){
      check(!part.length,path+'/wait')
      clock+=s.durationMs
    }else{
      const first=part[0],end=part.at(-1)
      check(first&&first.ms>=clock&&part.every(e=>e.target===s.target),path+'/dispatch')
      const pressStep=s.type==='click'||s.type==='down'
      check(pressStep===!down,path+'/sequence')
      let goal:number[]
      const timingRow=s.target?timing[samples++]:undefined
      if(s.target){
        goal=aim(draws,timingRow,s.target,i,mode,offset)
        check(timingRow.sample.seq>=previousDraw&&first.visible===true&&
          (!got||timingRow.sample.selectedMs>=input[got-1].receivedAt),path+'/visible')
        previousDraw=timingRow.sample.seq
      }else if(s.world){
        const seq=span?.draw
        // Without a recorded sampling draw, only a fixed camera is provable.
        if(!timeline)check(draws.every((d:any)=>same(d.projection,state.projection)),path+'/world camera')
        else{
          // A second input may arrive between draws. The selected draw must
          // still be the last one at sampling time, even if it predates that input.
          const d=draws[seq-1],time=span.selectedMs
          // Chromium may enqueue the last touchmove before sampling but
          // deliver it to the page on the following render. Require both the
          // original event time and its eventual ordered receipt, not a guessed delay.
          const prior=input[got-1]
          const queued=mode==='touch'&&prior?.type==='pointermove'&&steps[i-1]?.type==='move'&&
            finite(prior.time)&&prior.time<=time&&time<prior.receivedAt&&d?.received<got&&
            input[got]&&prior.receivedAt<=input[got].receivedAt&&prior.time<=input[got].time
          check(Number.isInteger(seq)&&seq>=previousDraw&&d&&d.received<=got&&finite(time)&&
            d.time<=time&&(!draws[seq]||time<=draws[seq].time)&&(!got||time>=prior.receivedAt||queued)&&
            (!input[got]||time<=input[got].receivedAt),path+'/world draw')
          previousDraw=seq
        }
        goal=project(s.world,timeline?draws[seq-1].projection:state.projection)
      }else if(s.repeat){
        check(press&&s.type==='click',path+'/repeat')
        goal=press
      }else goal=[s.x!,s.y!]
      check(close(xy(end),goal),path+'/point')
      if(pressStep){
        check(first.type==='down'&&part.length===(s.type==='click'?2:1)&&close(xy(first),goal),path+'/down')
        press=xy(first)
        clock=first.ms+s.durationMs
      }else if(s.type==='move'){
        check(point&&part.length===10,path+'/move')
        const immediate=down.gesture==='pending'&&steps[i-1]?.type==='down'&&
          !!steps[i-1].target&&steps[i-1].durationMs===0
        for(const [j,e] of part.entries()){
          const t=motionSample(j+1,s.durationMs,0,immediate).fraction
          check(e.type==='move'&&close(xy(e),point.map((v,k)=>v+(goal[k]-v)*t)),path+'/move/'+j)
        }
        // An immediate push includes the time since the down receipt.
        check(end.ms>=(immediate?dispatch[from-1].ms:clock)+s.durationMs,path+'/move duration')
        clock=end.ms
      }else{
        check(point&&part.length===(same(point,goal)?1:2)&&
          (part.length===1||first.type==='move'&&close(xy(first),goal)),path+'/up point')
        clock=(part.length===1?clock:first.ms)+s.durationMs
      }
      if(s.type==='up'||s.type==='click'){
        check(end.type==='up'&&end.ms>=clock,path+'/up')
        clock=end.ms
      }
      point=xy(end)
      const before=got
      for(const event of part){
        const e=input[got]
        // The browser may coalesce moves. Match an ordered subsequence and
        // require the endpoint, including release after an automatic reset.
        if(event.type==='move'&&!received(event,e))continue
        check(received(event,e)&&e.pointerType===mode&&(!down||e.pointerId===down.pointerId),path+'/receipt')
        got++
        if(event.type==='down'){
          down=e
          if(s.target){
            const d=draws.findLast((d:any)=>d.received<e.seq)
            check(e.visible&&e.hitId===s.target&&d?.tick===e.tick&&d.visible[s.target]&&
              same(e.center,d.screen[s.target])&&timingRow.sample.selectedMs<=e.receivedAt&&
              timingRow.receivedMs===e.receivedAt&&timingRow.receivedTick===e.tick&&
              timingRow.eventMs===e.time&&same(timingRow.actual,xy(e))&&
              same(timingRow.receivedCenter,e.center)&&timingRow.hitId===s.target,path+'/hit')
          }
          if(offset){
            check(s.target&&Math.fround(e.center[0]+offset)===e.x&&Math.fround(e.center[1])===e.y,path+'/offset')
            offset=0
          }
        }else if(event.type==='move')moves.push(e)
        else finish(e)
      }
      if(s.type==='move')check(got>before&&(received(end,input[got-1])||
        input[got]?.type==='pointerup'&&received({...end,type:'up'},input[got])),path+'/move receipt')
    }
    if(timeline){
      check(span.end>=clock,path+'/durationMs')
      clock=span.end
    }
  }
  if(down){
    check(test.kind==='author','/input/unreleased')
    finish(input.at(-1))
  }
  check(!offset&&got===input.length&&sent===dispatch.length&&samples===timing.length,'/input/incomplete')
  const tail=timeline?.at(-1)
  if(timeline)check(tail&&finite(tail.start)&&finite(tail.end)&&tail.start>=clock&&
    tail.end-tail.start>=observeMs&&tail.end<=actionMs,'/observeMs')
  check(actionMs>=clock+observeMs&&(!got||state.tick>input.at(-1).tick||state.frames?.at(-1)?.events>0),'/observeMs')
  if(test.kind==='author'&&timeline){
    // A forbidden win freezes the physics clock. Let assess report that
    // actual settlement as E_ASSERT instead of masking it as a stalled run.
    const terminal=state.frames?.at(-1)
    const stoppedOnWin=terminal?.events>0&&terminal.tick===state.tick&&state.tick===tail.tick
    check(Number.isSafeInteger(tail.tick)&&tail.tick>=0&&(state.tick>tail.tick||stoppedOnWin),'/observeMs/clock')
  }
  if(test.kind==='solution'){
    const history=state.presentation?.history
    // Only explicit archive readers may encounter a pre-presentation player.
    if(legacy&&timeline===undefined&&history===undefined)return
    const tick=state.frames.find((f:any)=>f.events>0)?.tick
    check(Number.isInteger(tick)&&tick===state.tick&&Array.isArray(history)&&
      history.at(-1)?.pageShown===true&&history.every(row=>row?.tick===tick),'/presentation/history')
  }
}
