import type {Page} from 'playwright'
import {setTimeout as delay} from 'node:timers/promises'
import type {Trial} from './replay-core'

type Dispatch={step:number,type:string,x:number,y:number,ms:number,target?:string,visible?:boolean}

// A pending push/lift gesture followed by motion is an immediate push. Start it
// briskly, then decelerate along the same line. Keep all ten samples and the
// full requested duration, including time spent waiting for input receipts.
export function motionSample(index:number,duration:number,elapsed:number,immediate:boolean){
  const t=index/10
  return {fraction:immediate?t*(2-t):t,wait:immediate?Math.max(0,duration*t-elapsed):duration/10}
}

// Project a data-defined waypoint via the last rendered camera. Interaction still uses browser input.
function project([x,y,z]:number[],{matrix:m,width,height,left=0,top=0}:{matrix:number[],width:number,height:number,left?:number,top?:number}){
  const row=(i:number)=>x*m[i]+y*m[i+4]+z*m[i+8]+m[i+12]
  const w=row(3)
  if(!(w>0)) throw Error('E_INPUT /world behind camera')
  return [left+width*(1+row(0)/w)/2,top+height*(1-row(1)/w)/2]
}

/** Only the public read-only snapshot crosses from the game into the driver. */
export function recorder(page:Page){
  const frames:any[]=[],input:Dispatch[]=[]
  let state:any=null,startedAt:number|undefined
  async function capture(){
    // Transfer a single JSON string. Serializing each nested position as a
    // separate protocol value can stall touch delivery during long gestures.
    const next=JSON.parse(await page.evaluate(from=>{
      const data=(window as any).observe(from)
      return JSON.stringify({...data,frames:data.frames.filter((f:any)=>f.tick>=from)})
    },frames.length))
    for(const frame of next.frames) frames.push(frame)
    state={...next,frames}
    return state
  }
  return {capture,input,get state(){return state},start(){
    startedAt=performance.now()
    return startedAt
  },get actionMs(){return startedAt===undefined?undefined:performance.now()-startedAt}}
}

export async function drive(page:Page,touch:boolean,test:Trial,offset:number,log:ReturnType<typeof recorder>){
  const cdp=touch?await page.context().newCDPSession(page):null
  const start=log.start(),deadline=start+test.timeoutMs
  let end=deadline,path='',lastCapture=start,x=0,y=0
  function check(){
    if(performance.now()>=end) throw Error('E_TIMEOUT '+path)
  }
  async function wait(ms:number){
    const until=Math.min(end,performance.now()+ms)
    while(performance.now()<until){
      await delay(Math.min(15000,Math.ceil(until-performance.now())))
      check()
      if(performance.now()-lastCapture>=15000){
        await log.capture()
        lastCapture=performance.now()
      }
    }
    check()
  }
  let step=0,lastPress:number[]|undefined,pressStart=0,pendingPush=false
  for(const s of test.steps){
    path='/steps/'+step
    end=Math.min(deadline,performance.now()+s.timeoutMs)
    check()
    if(s.type==='wait'){await wait(s.durationMs);step++;continue}
    const target=s.target
    const xy=s.world?await page.evaluate(()=>(window as any).observe(-1).projection):undefined
    const point=target===undefined ? {xy:s.repeat?lastPress:s.world?project(s.world,xy):[s.x!,s.y!],visible:undefined,lastDown:undefined} :
      await page.evaluate(async({id,align,predict,tapLead})=>{
        if(align) await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
        let data=(window as any).observe(-1)
        // A resting object can still settle by a fraction of a pixel on load.
        // Wait for a stable projection inside the existing step budget. Never
        // stop the simulation or relax the event-time coordinate check.
        const until=performance.now()+600
        while(align&&data.visible[id]&&performance.now()<until){
          const previous=data.draws?.findLast((d:any)=>d.tick<=data.tick-5&&d.visible[id])
          if(!previous)break
          const [x,y]=data.screen[id], [px,py]=previous.screen[id]
          const drift=Math.hypot(x-px,y-py)
          if(drift===0||drift>.05)break
          await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
          data=(window as any).observe(-1)
        }
        const lastDown=data.input.filter((e:any)=>e.type==='pointerdown').at(-1)?.time
        const xy=data.screen[id]?.slice()
        // Chromium may deliver touchStart after the compositor has advanced.
        // Estimate travel solely from two consecutive visible samples. The event-time
        // hit and offset below are authoritative, even when this estimate is wrong.
        if((predict||tapLead)&&xy&&data.draws?.length>1){
          // Lead by two rendering intervals. If a one-tick render already
          // consumed over a quarter of its budget, allow the extra tick
          // observed when the protocol round trip crosses the next frame.
          const recent=data.draws.slice(-8)
          const gaps=recent.slice(1).map((d:any,i:number)=>d.tick-recent[i].tick)
            .sort((a:number,b:number)=>a-b)
          const interval=Math.max(1,gaps[Math.floor(gaps.length/2)])
          const frame=data.frames.at(-1)
          const cost=recent.at(-1).time-frame.time
          // A quick tap must still be inside the same target on release.
          // Aim between press and release using only visible movement. Keep
          // offset trials anchored to the predicted press, checked below.
          const lead=tapLead||2*interval+(interval===1&&cost>data.dt*1000/4?1:0)
          const prev=recent.findLast((d:any)=>d.tick<data.tick&&d.visible[id])
          if(prev){
            const delta=xy.map((v:number,i:number)=>(v-prev.screen[id][i])*lead/(data.tick-prev.tick))
            // A foreground target may reverse before the gesture is delivered.
            // Bound ordinary tap prediction to a small on-screen displacement.
            const scale=tapLead?Math.min(1,8/Math.max(1,Math.hypot(...delta))):1
            for(let i=0;i<2;i++)xy[i]+=delta[i]*scale
          }
        }
        return {xy,visible:data.visible[id],lastDown}
      },{id:target,align:!!offset,predict:!!offset&&touch,
         tapLead:!offset&&s.type==='click'&&s.durationMs===0?(touch?4:3):0})
    if(!point.xy?.every(Number.isFinite)||point.xy.length!==2) throw Error('E_INPUT '+path+'/target '+target)
    let [a,b]=point.xy as [number,number]
    const shift=offset
    if(offset&&(s.type==='down'||s.type==='click')){
      if(!target||!point.visible) throw Error('E_OFFSET '+path+'/target requires a visible center')
      a+=offset
      offset=0
    }
    async function send(type:'down'|'move'|'up',u:number,v:number){
      check()
      if(cdp){
        await cdp.send('Input.dispatchTouchEvent',{
          type:({down:'touchStart',move:'touchMove',up:'touchEnd'} as const)[type],
          touchPoints:type==='up'?[]:[{x:u,y:v,id:1}]
        })
      }else if(type==='move') await page.mouse.move(u,v)
      else await page.mouse[type]()
      x=u;y=v
      log.input.push({step,type,x,y,ms:performance.now()-start,target,visible:point.visible})
      check()
    }
    if(s.type==='move'){
      const u=x,v=y
      const previous=test.steps[step-1]
      const immediate=pendingPush&&previous?.type==='down'&&previous.durationMs===0
      for(let i=1;i<=10;i++){
        const sample=motionSample(i,s.durationMs,performance.now()-pressStart,immediate)
        await wait(sample.wait)
        if(immediate)await send('move',u+(a-u)*sample.fraction,v+(b-v)*sample.fraction)
        else await send('move',u+(a-u)*i/10,v+(b-v)*i/10)
      }
    }else{
      if(s.type!=='up'){
        lastPress=[a,b]
        pendingPush=false
        if(!cdp) await page.mouse.move(a,b)
        await send('down',a,b)
        pressStart=performance.now()
      }else if(x!==a||y!==b){
        // CDP ends at the last touch point. Move explicitly for an up at a new point.
        await send('move',a,b)
      }
      if(s.durationMs) await wait(s.durationMs)
      if(s.type!=='down') await send('up',a,b)
      if(target&&(s.type==='down'||s.type==='click')){
        const hit=await page.evaluate(()=>(window as any).observe(-1).input
          .filter((e:any)=>e.type==='pointerdown').at(-1))
        if(hit&&hit.time===point.lastDown)
          throw Error('E_HIT '+path+'/target expected '+target+', no new pointerdown was recorded')
        if(!point.visible||!hit||hit.hitId!==target)
          throw Error('E_HIT '+path+'/target expected '+target+', visible '+point.visible+', hit '+(hit?.hitId??null))
        pendingPush=hit.gesture==='pending'
        // CDP exposes client coordinates as floats. A moving target may advance after sampling.
        if(shift&&(!hit.center||!hit.visible||Math.fround(hit.center[0]+shift)!==Math.fround(hit.x)||
            Math.fround(hit.center[1])!==Math.fround(hit.y)))
          throw Error('E_OFFSET '+path+' pointer did not land at the requested event-time offset')
        check()
      }
    }
    step++
    if(performance.now()-lastCapture>=15000){
      await log.capture()
      lastCapture=performance.now()
    }
  }
  end=deadline
  path='/observeMs'
  const afterDispatch=test.kind==='author'&&log.input.length?
    await page.evaluate(()=>(window as any).observe(-1).tick):undefined
  if(test.observeMs) await wait(test.observeMs)
  if(afterDispatch!==undefined){
    // Pointer samples carry the last completed tick. The transition caused by
    // that input first appears in the next frame, even for a 1 ms observation.
    while(!await page.evaluate(tick=>{
      const state=(window as any).observe(-1)
      const last=state.input.at(-1),frame=state.frames.at(-1)
      return frame.events>0||frame.tick>Math.max(tick,last?.tick??0)
    },afterDispatch)) await wait(4)
    check()
  }
  if(test.kind!=='author'){
    if(offset) throw Error('E_OFFSET /steps no target')
    path='/timeoutMs'
    // A final click may arrive between two physics ticks.
    while(!await page.evaluate(()=>{
      const state=(window as any).observe(-1)
      // Keep the entire presentation when the observer exports a history.
      // Older lab builds only have the physical settlement event.
      const history=state.presentation?.history
      return state.frames.at(-1)?.events&&(!history||history.at(-1)?.pageShown)
    })){
      await wait(50)
    }
    check()
  }
}
