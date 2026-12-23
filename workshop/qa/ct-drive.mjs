import {ok,deepStrictEqual as equal} from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {project,inViewport,motionSample} from '../tools/input-proof.ts'

export const viewport=mode=>mode==='touch'?{width:390,height:844}:{width:1280,height:720}

// Capture in segments below the rolling buffer limits, and never drop a hole.
export async function collect(page,trace){
  const state=JSON.parse(await page.evaluate(([tick,draw,received])=>{
    const o=window.observe(tick,draw,received)
    return JSON.stringify({frames:o.frames,draws:o.draws,input:o.input,seed:o.seed,
      presentation:o.presentation,pauses:o.pauses,raw:o.raw,tick:o.tick,dt:o.dt,rendered:o.rendered,ready:o.ready,paused:o.paused,
      audio:o.audioEvents},(key,value)=>{
        if(typeof value==='number'&&!Number.isFinite(value))throw Error('E_CT_NONFINITE '+key)
        return value
      })
  },[trace.frames.length,trace.draws.length,trace.input.length]))
  for(const name of ['frames','draws','input']){
    for(const row of state[name]){
      equal(name==='frames'?row.tick:row.seq-1,trace[name].length,'E_CT_GAP '+name)
      trace[name].push(row)
    }
    delete state[name]
  }
  Object.assign(trace,state)
}
export async function execute(page,job,trace){
  const {mode,variant,test}=job
  const touch=mode==='touch'
  const cdp=touch?await page.context().newCDPSession(page):null
  let state=await page.evaluate(()=>window.ct.state())
  trace.initial=state
  equal([state.seq,state.units,state.tick,state.received,state.finished],[0,0,0,0,false])
  let [x,y]=[0,0],press,pending=false,shift=job.offset,chunk=0
  const budget=test.timeoutMs*3
  trace.scheduledEnd=test.steps.reduce((n,s)=>n+3*s.durationMs,0)
  const hold=async ms=>{
    const start=performance.now()
    do{await delay(Math.ceil(ms-performance.now()+start))}while(performance.now()-start<ms)
    trace.waits.push({received:state.received,units:state.units,ms,elapsed:performance.now()-start})
  }
  if(variant==='C')await hold(600)

  // Grouping affects only command boundaries. Never advance across a scheduled event.
  async function until(target){
    ok(target<=budget,'E_TIMEOUT /trial')
    if(state.units>=target)return
    const commands=await page.evaluate(({initial,target,variant,chunk})=>{
      const a=[],api=window.ct
      let s=initial
      while(s.units<target&&!s.finished){
        const n=variant==='B'?[1,7,13][chunk++%3]:variant==='A'?1:1000
        const units=Math.min(target,(Math.floor(s.units/50)+n)*50)
        s=api.send({epoch:s.epoch,seq:s.seq+1,op:'advance',tick:s.tick,units,received:s.received})
        a.push(s)
      }
      return a
    },{initial:state,target,variant,chunk})
    chunk+=commands.length
    ok(commands.length,'E_CT_CLOSED')
    trace.commands.push(...commands.map(s=>({...s,op:'advance'})))
    state=commands.at(-1)
    if(state.draw-trace.draws.length>1000||state.tick-trace.frames.length>1000)await collect(page,trace)
  }
  async function dispatch(type,u,v,step,selected){
    ok(inViewport(u,v,viewport(mode))&&inViewport(Math.fround(u),Math.fround(v),viewport(mode)),'E_INPUT /viewport')
    if(type==='down'&&!cdp)await page.mouse.move(u,v)
    if(type==='down'){
      // Compare the live camera, not just the previously rendered snapshot.
      // This runs after both the C wait and any mouse hover. No further await
      // is allowed between this check and issuing the actual down.
      const {cursor,projection,center,visible}=await page.evaluate(target=>{
        const current=window.observe(-2)
        return {cursor:window.ct.state(),projection:current.projection,
          center:target?current.screen[target]:null,visible:target?current.visible[target]:null}
      },test.steps[step].target??null)
      equal(cursor,state,'E_CT_STALE_SESSION')
      equal(projection,selected.projection,'E_CT_STALE_VIEW')
      const target=test.steps[step].target
      if(target){
        equal(center,selected.screen[target],'E_CT_STALE_POINT')
        ok(visible,'E_CT_HIDDEN')
      }
    }
    const sent={step,type,x:u,y:v,units:state.units,tick:state.tick,draw:state.draw,seq:state.received+1,wall:performance.now()}
    if(type==='down')sent.target=test.steps[step].target
    trace.dispatch.push(sent)
    if(cdp)await cdp.send('Input.dispatchTouchEvent',{
      type:{down:'touchStart',move:'touchMove',up:'touchEnd'}[type],
      touchPoints:type==='up'?[]:[{id:1,x:u,y:v}]
    })
    else if(type==='move')await page.mouse.move(u,v)
    else await page.mouse[type]()
    // Acknowledgement by CDP is not the page receipt.
    await page.waitForFunction(n=>window.ct.state().received>=n,sent.seq,{timeout:2500})
    state=await page.evaluate(({epoch,seq,tick,units,received})=>
      window.ct.send({epoch,seq:seq+1,tick,units,received:received+1,op:'barrier'}),state)
    trace.commands.push({...state,op:'barrier'})
    sent.ack=performance.now()
    x=u;y=v
    if(type==='down'){
      const hit=await page.evaluate(()=>window.observe(-2).input.at(-1))
      if(test.steps[step].target)equal(hit.hitId,test.steps[step].target,'E_HIT /steps/'+step)
      pending=hit.gesture==='pending'
    }
  }
  for(const [i,s] of test.steps.entries()){
    const begin=state.units
    ok(s.durationMs<=s.timeoutMs,'E_TIMEOUT /steps/'+i)
    const end=begin+s.durationMs*3
    if(s.type==='wait'){
      await until(end)
      if(state.finished&&i!==test.steps.length-1)throw Error('E_CT_EARLY_END')
      continue
    }
    const d=await page.evaluate(()=>window.observe(-1,-1).draws.at(-1))
    equal([d.tick,d.seq,d.units],[state.tick,state.draw,state.units])
    if(s.target)ok(d.visible[s.target],'E_HIT /visible/'+s.target)
    const [a,b]=s.target?d.screen[s.target]:s.repeat?press:s.world?project(s.world,d.projection):[s.x,s.y]
    if(s.type==='move'){
      const u=x,v=y,immediate=pending&&test.steps[i-1]?.type==='down'&&!test.steps[i-1].durationMs
      for(let j=1;j<=10;j++){
        await until(begin+Math.round(s.durationMs*3*j/10))
        const t=motionSample(j,s.durationMs,0,immediate).fraction
        await dispatch('move',j===10?a:u+t*(a-u),j===10?b:v+t*(b-v),i)
      }
      pending=false
      continue
    }
    if(s.type!=='up'){
      if(shift)ok(s.target,'E_OFFSET /missing')
      press=[a+shift,b]
      if(variant==='C'&&s.target)await hold(75)
      await dispatch('down',press[0],press[1],i,d)
      shift=0
    }else if(a!==x||b!==y)await dispatch('move',a,b,i)
    await until(end)
    if(s.type!=='down')await dispatch('up',x,y,i)
  }
  trace.observeAt=state
  if(test.kind==='author'){
    await until(Math.max(state.units+3*test.observeMs,50*(state.tick+1)))
  }else{
    ok(!shift,'E_OFFSET /missing')
    while(!state.finished&&state.units<budget)await until(Math.min(budget,state.units+1500))
    ok(state.finished,'E_TIMEOUT /victory')
  }
  trace.last=state
  await collect(page,trace)
}
