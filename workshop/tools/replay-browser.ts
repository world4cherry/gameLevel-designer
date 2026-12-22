import type {Page} from 'playwright'
import {setTimeout as delay} from 'node:timers/promises'
import type {Trial} from './replay-core'
import type {Level} from '../engine/types'
import {verifyObservation} from './observe-r10'
import {inViewport,project,motionSample,type Interval} from './input-proof'
import {attemptedPoint} from './input-diagnosis'
export {motionSample} from './input-proof'

type Dispatch={step:number,type:string,x:number,y:number,ms:number,ackMs?:number,target?:string,visible?:boolean}

type Probe={before:number,page:number,after:number}
// Map driver action time to page time using round-trip bounds, without
// assuming equal one-way delays. Allow for reduced browser clock precision.
export function clockBounds(probes:Probe[]){
  if(!probes.length||probes.some(p=>![p.before,p.page,p.after].every(Number.isFinite)||p.before>p.after))return
  const low=Math.max(...probes.map(p=>p.page-p.after))-.1
  const high=Math.min(...probes.map(p=>p.page-p.before))+.1
  if(low<=high)return {low,high}
}

/** Only the public read-only snapshot crosses from the game into the driver. */
export function recorder(page:Page,level?:Level){
  const frames:any[]=[],input:Dispatch[]=[]
  const draws:any[]=[],samples:any[]=[]
  let state:any=null,startedAt:number|undefined
  async function capture(checkpoint=false){
    // Transfer a single JSON string. Serializing each nested position as a
    // separate protocol value can stall touch delivery during long gestures.
    const next=JSON.parse(await page.evaluate(([from,rendered,received])=>{
      const data=(window as any).observe(from,rendered,received)
      return JSON.stringify(data)
    },[frames.length,draws.length,samples.length]))
    for(const key of ['frames','input','draws'])if(!Array.isArray(next[key])){
      state=next
      throw Error('E_TRACE /'+key+' missing')
    }
    for(const frame of next.frames) frames.push(frame)
    for(const draw of next.draws)draws.push(draw)
    for(const sample of next.input)samples.push(sample)
    state={...next,frames,draws,input:samples}
    if(level&&!checkpoint)verifyObservation(state,level,input)
    return state
  }
  const timing:Record<string,unknown>[]=[]
  const timeline:Interval[]=[]
  async function calibrate(){
    if(startedAt===undefined||!input.length&&!timing.some(t=>t.dispatchProbe))return
    const probes:Probe[]=[]
    try{
      for(let i=0;i<5;i++){
        const before=performance.now()-startedAt
        const stamp=await page.evaluate(()=>performance.now())
        probes.push({before,page:stamp,after:performance.now()-startedAt})
      }
      return {probes,bounds:clockBounds(probes)}
    }catch{return {probes,unavailable:true}}
  }
  return {capture,calibrate,input,timing,timeline,get state(){return state},start(){
    startedAt=performance.now()
    return startedAt
  },get actionMs(){return startedAt===undefined?undefined:performance.now()-startedAt}}
}

// Runs in the browser. Use only rendered, visible screen samples. In particular,
// a turn may make the previous direction invalid before a touch arrives.
export async function sampleTarget({id,shift,touch,tap,budget}:{
  id:string,shift:number,touch:boolean,tap:boolean,budget:number
}){
  const start=performance.now()
  if(shift||tap) await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
  let data=(window as any).observe(-1,-24)
  let moving=false,turnedAt:number|undefined,lastRun:number|undefined
  let turnPadding=0,beforePair:[number,number]|undefined
  const stepMs=1000/60
  let previousSeq:number|undefined,debtUpper:number|undefined,reserve:number|undefined
  let aim:number[]|undefined,lead=0
  const costs:number[]=[]
  const intervals:number[]=[]
  let lastFrame:number|undefined,phaseAge:number|undefined,phaseSupport:number|undefined
  let reason='direct'
  let windowSkips=0,costSkips=0,lateSkips=0,otherSkips=0
  let stable=0,last:[number,number]|undefined,lastTick:number|undefined
  while(data.visible[id]&&(shift||tap)){
    const [x,y]=data.screen[id]
    const latest=data.draws?.at(-1)
    const frame=data.frames?.at(-1)
    if(frame&&frame.tick===data.tick&&latest&&Number.isFinite(frame.time)){
      costs.push(latest.time-frame.time)
      if(costs.length>8)costs.shift()
    }
    const priorFrame=lastFrame
    if(typeof document!=='undefined'){
      const now=Number(document.timeline?.currentTime)
      if(lastFrame!==undefined&&now>lastFrame)intervals.push(now-lastFrame)
      if(intervals.length>8)intervals.shift()
      lastFrame=now
    }
    const previous=data.draws?.findLast((d:any)=>d.tick<data.tick&&d.visible[id])
    if(!previous)break
    const gap=data.tick-previous.tick
    const [px,py]=previous.screen[id]
    const dx=(x-px)/gap,dy=(y-py)/gap
    moving=Math.hypot(dx,dy)>.01
    if(!shift){
      // Normal taps need a small lead only. Longer extrapolation can put the
      // aim beyond both hit regions when the object turns during delivery.
      if(tap&&moving){
        const scale=Math.min(1,4/Math.hypot(dx,dy))
        aim=[x+dx*scale,y+dy*scale]
        lead=scale
        reason='ordinary'
      }
      break
    }
    if(!moving){
      // A resting object can still settle by a fraction of a pixel on load.
      const earlier=data.draws.findLast((d:any)=>d.tick<=data.tick-5&&d.visible[id])
      if(!earlier||x===earlier.screen[id][0]&&y===earlier.screen[id][1])break
      last=undefined
      stable=0
      previousSeq=debtUpper=undefined
    }else if(touch){
      // A fresh turn gives a new line of travel. Otherwise take a longer
      // sample of uninterrupted motion. Never wait through occlusion.
      if(last&&Math.hypot(last[0]-dx,last[1]-dy)>.001){
        // A turn can include a shortened step followed by a new direction.
        // Count only a completed straight run, not the transition itself.
        if(turnedAt!==undefined&&stable>=4)lastRun=data.tick-gap-turnedAt
        // A double can show two steps on the new line, or hide the first
        // one inside the preceding transition. In the latter case, removing
        // one new step leaves a displacement parallel to the old line.
        const mixed=beforePair&&stable===1&&lastTick===previous.tick&&
          Math.abs(beforePair[0]*(2*last[1]-dy)-beforePair[1]*(2*last[0]-dx))<=
            .001*Math.hypot(...beforePair)
        turnPadding=(gap===2?1:0)+(mixed?1:0)
        beforePair=gap===2?last:undefined
        stable=0
        turnedAt=data.tick
      }
      // PlayClock enters a draw with strictly less than one step due.
      // After an observed two-step draw the remainder is therefore below
      // elapsed - stepMs. Carry that bound only over distinct, consecutive
      // single-step draws measured on the same animation-frame clock.
      const elapsed=lastFrame!==undefined&&priorFrame!==undefined?lastFrame-priorFrame:NaN
      if(previousSeq!==undefined&&latest?.seq===previousSeq+1&&latest.tick===data.tick&&
        lastTick===previous.tick&&elapsed>=stepMs*.8&&elapsed<=stepMs*1.2){
        if(gap===2&&elapsed>stepMs)debtUpper=elapsed-stepMs
        else if(gap===1&&debtUpper!==undefined){
          debtUpper+=elapsed-stepMs
          if(debtUpper<=0||debtUpper>=stepMs)debtUpper=undefined
        }else debtUpper=undefined
      }else debtUpper=undefined
      previousSeq=latest?.seq
      // dx and dy are already normalized per tick. A two-tick draw
      // with unchanged velocity is still a sample on the same line.
      if(data.tick!==lastTick)stable=gap===1||gap===2?stable+1:0
      lastTick=data.tick
      last=[dx,dy]
      // The display and fixed physics clocks drift relative to each other.
      // After a double step, sample early in the new sequence of single
      // steps. Near the end of that sequence a two-draw touch can advance
      // three ticks. Keep the ordinary path on displays with no such drift.
      const recent=data.draws.slice(-22).filter((d:any,i:number,rows:any[])=>!i||rows[i-1].tick!==d.tick)
      const correction=recent.findLastIndex((d:any,i:number)=>i>0&&d.tick-recent[i-1].tick>1)
      const age=recent.length-1-correction
      // Usually project from two single-step draws. A double step is
      // itself a complete measurement over the projection interval, but
      // only trust it after three measured intervals on a fresh line.
      const sinceTurn=turnedAt===undefined?Infinity:data.tick-turnedAt
      const oldest=sinceTurn+turnPadding
      const freshTicks=10
      const measuredPair=gap===2&&sinceTurn>=6&&oldest<=freshTicks
      const singles=recent.at(-2)?.tick===data.tick-1&&recent.at(-3)?.tick===data.tick-2
      // A long stall is capped by the physics clock and does not establish
      // the phase of the next step. Only use measured two-step corrections.
      const corrected=correction>0&&recent[correction].tick-recent[correction-1].tick===2
      const cadence=intervals.length>=4?[...intervals].sort((a,b)=>a-b)[Math.floor(intervals.length/2)]:undefined
      const drifting=cadence!==undefined&&cadence>stepMs+.25
      const anchored=corrected&&age<=8
      // A later slot needs two more single draws. Reserve at least a
      // quarter-step and cover twice the largest recent measured overrun.
      // Do not extend short runs near a previously measured turn.
      const later=drifting&&corrected&&age>8&&debtUpper!==undefined&&turnedAt!==undefined&&
        (lastRun===undefined?oldest<=freshTicks:sinceTurn>lastRun+2)
      reserve=later?Math.max(stepMs/4,2*(Math.max(...intervals)-stepMs)):undefined
      const headroom=reserve!==undefined&&debtUpper!==undefined&&debtUpper+reserve<stepMs
      phaseAge=corrected?age:undefined
      // A duplicate draw can cancel a double step on a near-60 Hz display.
      // Deduplicating first would hide that oscillation. Compare the current
      // physics tick minus draw index to the preceding raw render sequence.
      const raw=data.draws.slice(-10)
      const oscillates=!drifting&&cadence!==undefined&&raw.some((d:any,i:number)=>
        i>0&&d.tick===raw[i-1].tick)&&raw.some((d:any,i:number)=>i>0&&d.tick-raw[i-1].tick===2)
      phaseSupport=oscillates?raw.filter((d:any,i:number)=>
        data.tick-d.tick===raw.length-1-i).length:undefined
      const aligned=phaseSupport===undefined||phaseSupport>raw.length/2&&raw.at(-2)?.tick===data.tick-1
      // A correction can outlive the disturbance in the 22-draw history.
      // Require a full raw window of consecutive single steps and a measured
      // near-60 Hz clock. A duplicate, missed draw or drifting clock still
      // needs the usual correction and phase checks.
      const nearStep=cadence!==undefined&&Math.abs(cadence-stepMs)<=.25
      const settled=nearStep&&raw.length===10&&intervals.every(ms=>Math.abs(ms-stepMs)<=.5)&&
        raw.every((d:any,i:number)=>d.visible[id]&&(!i||
          d.seq===raw[i-1].seq+1&&d.tick===raw[i-1].tick+1))
      // Keep a two-tick safety margin before the end of the last
      // measured run. On a short zigzag a perfect two-frame delivery can
      // otherwise straddle the next turn. No waypoint or seed is consulted.
      // The first observed turn gives a direction but no measured period.
      // A single-step render has the same prediction horizon as a double.
      // On a steady display, wait for a fresh line or sustained uniform
      // motion. Even on a drifting display, avoid spanning the two steps
      // immediately beyond a fresh line of unknown duration.
      // After the first turn, a fixed fraction of the budget can expire
      // just before another turn. On a measured 60 Hz display, accept a
      // sustained straight after a second full window of single draws.
      const sustained=nearStep?settled&&sinceTurn>=freshTicks+raw.length:
        sinceTurn>=Math.ceil(.75*Math.min(1200,budget)/(1000/60))
      const early=lastRun===undefined?
        turnedAt===undefined||(drifting?oldest:sinceTurn)<=freshTicks||
          drifting&&anchored&&sinceTurn>freshTicks+2||sustained:
        oldest+2<=lastRun-2||sinceTurn>lastRun+2
      const inWindow=early&&aligned&&(measuredPair||singles&&(anchored&&age>=2||headroom||settled||!drifting&&correction<0))
      // Measure recent render cost rather than relying on one fast outlier.
      const typical=costs.length>=5?[...costs].sort((a,b)=>a-b)[Math.floor(costs.length/2)]:0
      const interval=cadence??1000/60
      const costly=typical>interval/3&&costs.at(-1)!>interval/4
      const congested=costly||
        (lastFrame!==undefined&&lastFrame>0&&performance.now()-lastFrame>interval/2)
      // Prefer a measured turn. Extrapolating a long initial segment just
      // before a waypoint can miss the exact offset even on a valid hit.
      // Keep a quarter of the observation window for uniform motion.
      const fallback=.75*Math.min(1200,budget)
      if(inWindow&&!congested&&stable>=4&&(turnedAt!==undefined||performance.now()-start>=fallback)&&performance.now()-data.draws.at(-1).time<6){
        // Browser touch takes about two rendering intervals. Use displacement
        // over that exact interval to avoid amplifying per-step rounding.
        const prev=data.draws.findLast((d:any)=>d.tick===data.tick-2)
        if(prev?.visible[id]){
          const [u,v]=prev.screen[id],tx=2*x-u,ty=2*y-v
          // Avoid extrapolation near the edge of a float rounding interval.
          // The event-time equality check remains authoritative.
          const safe=[tx+shift,ty].every(c=>{
            const ulp=2**(Math.floor(Math.log2(Math.abs(c)))-23)
            return Math.abs(c-Math.fround(c))<ulp*.33
          })
          if(safe){
            aim=[tx,ty]
            lead=2
            reason=measuredPair?'measured-pair':anchored||headroom?'post-correction':'steady'
            break
          }
        }
      }
      // First failed gate per moving sample. No extra clock reads or
      // per-frame trace objects on the input dispatch path.
      if(!inWindow)windowSkips++
      else if(costly)costSkips++
      else if(congested)lateSkips++
      else otherSkips++
    }else break
    if(performance.now()-start>=Math.min(moving?1200:600,budget))break
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
    // A draw sequence advances even on a repeated physics tick. Preserve
    // all raw draws, including multiple renders since the preceding poll.
    // A missing cursor, gap, reset or stale tail requires a complete read.
    const cursor=latest?.seq
    if(shift&&touch&&moving&&Number.isSafeInteger(cursor)&&cursor>0&&cursor===data.rendered){
      const next=(window as any).observe(-1,cursor)
      const delta=next.draws
      if(Array.isArray(delta)&&delta.length&&next.rendered===cursor+delta.length&&
        delta.every((d:any,i:number)=>d?.seq===cursor+i+1)&&delta.at(-1).tick===next.tick){
        next.draws=data.draws.concat(delta).slice(-24)
        data=next
        continue
      }
    }
    data=(window as any).observe(-1,-24)
  }
  // No suitable render interval was observed. Sending the unprojected
  // center would test a stale coordinate and can even miss the target.
  if(shift&&touch&&moving&&!aim&&data.visible[id])reason='no-window'
  const lastDown=data.input.filter((e:any)=>e.type==='pointerdown').at(-1)?.time
  const sample={tick:data.tick,seq:data.draws?.at(-1)?.seq,drawMs:data.draws?.at(-1)?.time,
    selectedMs:performance.now(),frameMs:lastFrame,lead,reason,phaseAge,phaseSupport,costs,intervals,
    ...(reserve!==undefined?{debtUpperMs:debtUpper,reserveMs:reserve}:{}),
    center:data.screen[id]?.slice(),viewport:typeof innerWidth==='number'?[innerWidth,innerHeight]:undefined,
    ...(reason==='no-window'?{skips:{window:windowSkips,cost:costSkips,late:lateSkips,other:otherSkips}}:{})}
  return {xy:aim??data.screen[id]?.slice(),visible:data.visible[id],lastDown,moving,sample,
    ...(touch&&tap&&shift?{returnedMs:performance.now()}:{})}
}

// Return the visible sampling result by value on the input session. The
// browser only observes. No DOM handler, synthetic event or game write.
async function sampleTouch(cdp:import('playwright').CDPSession,args:Parameters<typeof sampleTarget>[0]){
  const reply=await cdp.send('Runtime.evaluate',{
    expression:'('+sampleTarget.toString()+')('+JSON.stringify(args)+')',
    awaitPromise:true,returnByValue:true
  })
  const point=reply?.result?.value
  if(reply?.exceptionDetails||reply?.result?.type!=='object'||!point||
    typeof point.visible!=='boolean'||typeof point.moving!=='boolean'||!Array.isArray(point.xy))
    throw Error('E_INPUT /target invalid sampling response')
  return point as Awaited<ReturnType<typeof sampleTarget>>
}

// A browser may acknowledge a touch before the last pointer sample is
// delivered. Count the entire observation from the later page timestamp.
export function observedThrough({tick,start,ms}:{tick:number,start:number,ms:number}){
  const state=(window as any).observe(-1,-1)
  const last=state.input.at(-1),frame=state.frames.at(-1)
  const now=performance.now()
  if(now-Math.max(start,last?.receivedAt??start)<ms)return null
  return frame.events>0||frame.tick>Math.max(tick,last?.tick??0)?now:null
}

export async function drive(page:Page,touch:boolean,test:Trial,offset:number,log:ReturnType<typeof recorder>){
  const cdp=touch?await page.context().newCDPSession(page):null
  const viewport=page.viewportSize?.()??(touch?{width:390,height:844}:{width:1280,height:720})
  const start=log.start(),deadline=start+test.timeoutMs
  let end=deadline,path='',lastCapture=start,x=0,y=0
  function check(){
    if(performance.now()>=end) throw Error('E_TIMEOUT '+path)
  }
  function checkpointDue(){
    // A synchronous trace transfer between two drag samples can take
    // seconds. Prefer the release boundary, but continue to checkpoint
    // prolonged holds. Time spent copying still counts toward the trial.
    const last=log.input.at(-1)?.type
    const active=last==='down'||last==='move'
    return performance.now()-lastCapture >= (active?20000:15000)
  }
  async function wait(ms:number){
    const until=Math.min(end,performance.now()+ms)
    while(performance.now()<until){
      await delay(Math.min(15000,Math.ceil(until-performance.now())))
      check()
      if(checkpointDue()){
        await log.capture(true)
        lastCapture=performance.now()
      }
    }
    check()
  }
  let step=0,lastPress:number[]|undefined,pressStart=0,pendingPush=false
  for(const s of test.steps){
    path='/steps/'+step
    const begin=performance.now()
    end=Math.min(deadline,begin+s.timeoutMs)
    const span:Interval={start:begin-start}
    log.timeline.push(span)
    check()
    if(s.type==='wait'){await wait(s.durationMs);span.end=performance.now()-start;step++;continue}
    const target=s.target
    if(s.repeat&&(s.type!=='click'||!lastPress))throw Error('E_INPUT '+path+'/repeat')
    const view=s.world?await page.evaluate(()=>{
      const data=(window as any).observe(-1,-1)
      const draw=data.draws.at(-1)
      return {projection:draw?.projection,seq:draw?.seq,selectedMs:performance.now()}
    }):undefined
    if(view)Object.assign(span,{draw:view.seq,selectedMs:view.selectedMs})
    function worldPoint(){
      try{return project(s.world!,view?.projection)}
      catch{
        const rejected={viewport,world:s.world,...attemptedPoint(s.world!,view?.projection)}
        Object.assign(span,{rejected})
        throw Error('E_INPUT '+path+'/world invalid projection or outside viewport '+JSON.stringify(rejected))
      }
    }
    function checkPoint(x:number,y:number){
      if(inViewport(x,y,viewport)&&inViewport(Math.fround(x),Math.fround(y),viewport))return
      const rejected={viewport,x,y}
      Object.assign(span,{rejected})
      throw Error('E_INPUT '+path+' outside viewport '+JSON.stringify(rejected))
    }
    const tap=s.type==='click'&&s.durationMs===0
    const args={id:target!,shift:offset,touch,tap,budget:end-performance.now()}
    const point=target===undefined ? {xy:s.repeat?lastPress:s.world?worldPoint():[s.x!,s.y!],visible:undefined,lastDown:undefined,moving:false} :
      cdp&&offset&&tap?await sampleTouch(cdp,args):await page.evaluate(sampleTarget,args)
    const driverGotMs=performance.now()-start
    if(!point.xy?.every(Number.isFinite)||point.xy.length!==2) throw Error('E_INPUT '+path+'/target '+target)
    let [a,b]=point.xy as [number,number]
    const timing:Record<string,unknown>={step,target,touch,offset,sample:'sample' in point?point.sample:undefined}
    if(target)log.timing.push(timing)
    const shift=offset
    if(offset&&(s.type==='down'||s.type==='click')){
      if(!target||!point.visible) throw Error('E_OFFSET '+path+'/target requires a visible center')
      if('sample' in point&&point.sample?.reason==='no-window')
        throw Error('E_OFFSET '+path+'/target no stable visible sampling window')
      a+=offset
      offset=0
    }
    checkPoint(a,b)
    async function send(type:'down'|'move'|'up',u:number,v:number){
      check()
      checkPoint(u,v)
      if(type==='down')timing.dispatchActionMs=performance.now()-start
      const sent:Dispatch={step,type,x:u,y:v,ms:performance.now()-start,target,visible:point.visible}
      log.input.push(sent)
      if(cdp){
        const invokeMs=performance.now()-start
        const receipt=cdp.send('Input.dispatchTouchEvent',{
          type:({down:'touchStart',move:'touchMove',up:'touchEnd'} as const)[type],
          touchPoints:type==='up'?[]:[{x:u,y:v,id:1}]
        })
        if(type==='down'&&'returnedMs' in point&&point.returnedMs!==undefined){
          const enqueuedMs=performance.now()-start
          timing.dispatchProbe={route:'cdp',returnedMs:point.returnedMs,driverGotMs,invokeMs,enqueuedMs}
        }
        await receipt
        if(type==='down'&&timing.dispatchProbe)Object.assign(timing.dispatchProbe,{ackMs:performance.now()-start})
      }else if(type==='move') await page.mouse.move(u,v)
      else await page.mouse[type]()
      sent.ackMs=performance.now()-start
      x=u;y=v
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
      const quickTouch=cdp&&point.moving&&s.type==='click'&&s.durationMs===0
      if(s.type!=='up'){
        lastPress=[a,b]
        pendingPush=false
        if(!cdp) await page.mouse.move(a,b)
        if(quickTouch){
          // Queue both real CDP events in order. Waiting for a down receipt
          // before sending a zero-duration up adds an unintended hold.
          const pair=await Promise.allSettled([send('down',a,b),send('up',a,b)])
          for(const receipt of pair)if(receipt.status==='rejected')throw receipt.reason
        }else await send('down',a,b)
        pressStart=performance.now()
      }else if(x!==a||y!==b){
        // CDP ends at the last touch point. Move explicitly for an up at a new point.
        await send('move',a,b)
      }
      if(s.durationMs) await wait(s.durationMs)
      if(s.type!=='down'&&!quickTouch) await send('up',a,b)
      if(target&&(s.type==='down'||s.type==='click')){
        const hit=await page.evaluate(()=>(window as any).observe(-1,-1).input
          .filter((e:any)=>e.type==='pointerdown').at(-1))
        if(hit)Object.assign(timing,{eventMs:hit.time,receivedMs:hit.receivedAt,receivedTick:hit.tick,
          actual:[hit.x,hit.y],receivedCenter:hit.center,hitId:hit.hitId})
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
    span.end=performance.now()-start
    step++
    if(checkpointDue()){
      await log.capture(true)
      lastCapture=performance.now()
      if(lastCapture>=deadline) throw Error('E_TIMEOUT /timeoutMs')
    }
  }
  end=deadline
  path='/observeMs'
  const observation:Interval&{pageStart?:number,pageEnd?:number}={start:performance.now()-start}
  log.timeline.push(observation)
  if(test.kind==='author'){
    const initial=await page.evaluate(()=>{
      const tick=(window as any).observe(-1,-1).tick
      return {tick,pageStart:performance.now()}
    })
    Object.assign(observation,initial)
  }
  if(test.observeMs) await wait(test.observeMs)
  if(test.kind==='author'){
    // Pointer samples carry the last completed tick. The transition caused by
    // that input first appears in the next frame, even for a 1 ms observation.
    for(;;){
      const end=await page.evaluate(observedThrough,
        {tick:observation.tick!,start:observation.pageStart!,ms:test.observeMs})
      if(end!==null){
        observation.pageEnd=end
        break
      }
      await wait(4)
    }
    check()
  }
  if(test.kind!=='author'){
    if(offset) throw Error('E_OFFSET /steps no target')
    path='/timeoutMs'
    // A final click may arrive between two physics ticks.
    while(!await page.evaluate(()=>{
      const state=(window as any).observe(-1,-1)
      const frame=state.frames.at(-1),history=state.presentation?.history
      const last=Array.isArray(history)?history.at(-1):undefined
      return frame?.events===1&&last?.pageShown===true&&last.tick===frame.tick
    })){
      await wait(50)
    }
    check()
  }
  observation.end=performance.now()-start
}
