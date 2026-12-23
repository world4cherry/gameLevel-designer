import type {Page} from 'playwright'
import {afterEach,expect,it,vi} from 'vitest'
import {clockBounds,drive,observedThrough,recorder,sampleTarget} from './replay-browser'
import {sampleOrdinary} from './replay-ordinary'
import type {Trial} from './replay-core'

afterEach(()=>vi.unstubAllGlobals())

it('observes a full window from the last browser receipt even when dispatch was acknowledged earlier',()=>{
  const state={input:[{tick:178,receivedAt:3335.1}],frames:[{tick:238,events:0}]}
  const request={tick:178,start:3320.2,ms:1000}
  let now=4333.7
  vi.stubGlobal('window',{observe:()=>state})
  vi.stubGlobal('performance',{now:()=>now})
  expect(observedThrough(request)).toBeNull()
  now=4335.1
  expect(observedThrough(request)).toBe(now)
  state.input[0].receivedAt=3000
  expect(observedThrough({...request,start:3350})).toBeNull()
})

function render(points:number[],hiddenAt=-1,doubleAt=-1,repeat=false,lateUntil=0){
  let tick=1
  const draws=points.map((x,tick)=>({tick:tick+(doubleAt>=0&&tick>=doubleAt?1:0),screen:{target:[x,200]},visible:{target:tick!==hiddenAt},time:0}))
  vi.stubGlobal('requestAnimationFrame',(fn:()=>void)=>{
    if(++tick>=points.length)throw Error('unexpected frame')
    fn()
  })
  vi.stubGlobal('window',{observe:()=>{
    draws[tick].time=performance.now()-(tick<lateUntil?10:0)
    return {...draws[tick],draws:draws.slice(0,tick+1).flatMap(d=>repeat?[d,d]:[d]),input:[]}
  }})
  return ()=>tick
}

const request={id:'target',shift:4,tap:true,touch:true,budget:1000}

it('uses the new direction after a turn and rejects an aim at a float rounding edge',async()=>{
  // Tick 6 is the first candidate, but its x coordinate is midway between
  // two float values. Tick 7 resolves that tie.
  const half=2**-19
  const tick=render([60,62,64,63,62,61,60+half/2,59])
  const p=await sampleTarget(request)
  expect(tick()).toBe(7)
  expect(p.xy).toEqual([57,200])
  expect(p.moving).toBe(true)
})

it('prefers a fresh direction over extrapolating the first straight segment after 500 ms',async()=>{
  const tick=render([10,11,12,13,14,15,16,17,18,19,18,17,16,15])
  vi.stubGlobal('performance',{now:()=>tick()*80})
  const p=await sampleTarget({...request,budget:3500})
  expect(tick()).toBe(13)
  expect(p.xy).toEqual([13,200])
})

it('keeps a bounded fallback for uninterrupted motion',async()=>{
  const tick=render(Array.from({length:20},(_,i)=>10+i))
  vi.stubGlobal('performance',{now:()=>tick()*80})
  const p=await sampleTarget({...request,budget:3500})
  expect(tick()).toBeLessThan(16)
  expect(p.xy).toEqual([10+tick()+2,200])
})

it('keeps measured velocity across a two-step draw but projects from two single draws',async()=>{
  // Direction changes at draw 3. Draw 6 advances two ticks at the same
  // velocity. The first two single draws after it are still on that line.
  const tick=render([60,62,64,63,62,61,59,58,57,58,59,60,61],-1,6)
  const p=await sampleTarget(request)
  expect(tick()).toBe(8)
  expect(p.xy).toEqual([55,200])
})

it('uses a full two-tick interval on an established new line before the next turn',async()=>{
  const tick=render([60,62,64,63,62,61,60,59,58,56,55,54,53,54],-1,9,false,9)
  expect((await sampleTarget(request)).xy).toEqual([54,200])
  expect(tick()).toBe(9)
})

it('does not extrapolate across a second turn when the first usable single draw is late',async()=>{
  // The first fresh line starts at tick 3. The renderer is congested
  // until tick 15, one tick before the next turn. No period is known.
  const tick=render(Array.from({length:24},(_,i)=>i<3?30-i:i<16?26+i:56-i),-1,-1,false,15)
  const p=await sampleTarget(request)
  expect(tick()).toBe(19)
  expect(p.xy).toEqual([35,200])
})
it('still acquires sustained straight motion following a single early turn',async()=>{
  const tick=render(Array.from({length:60},(_,i)=>i<3?30-i:26+i),-1,-1,false,16)
  const p=await sampleTarget(request)
  expect(tick()).toBe(48)
  expect(p.xy).toEqual([76,200])
})

function timedTrack(ticks:number[],position:(t:number)=>number,lateUntil=0){
  let i=1
  const rows=ticks.map((tick,seq)=>({seq,tick,time:seq*1000/60+1,
    screen:{target:[position(tick),200]},visible:{target:true}}))
  vi.stubGlobal('document',{timeline:{get currentTime(){return i*1000/60}}})
  vi.stubGlobal('performance',{now:()=>rows[i].time+(rows[i].tick<lateUntil?9:1)})
  vi.stubGlobal('requestAnimationFrame',(fn:()=>void)=>{
    if(!rows[++i])throw Error('unexpected frame')
    fn()
  })
  vi.stubGlobal('window',{observe:()=>({...rows[i],draws:rows.slice(Math.max(0,i-23),i+1),input:[]})})
}

it('uses a recovered single-step window while an old double is still in history',async()=>{
  const ticks=Array.from({length:22},(_,t)=>t).filter(t=>t!==4)
  const position=(t:number)=>t<12?100+t:122-t
  timedTrack(ticks,position)
  const p=await sampleTarget(request)
  expect(p.sample).toMatchObject({tick:15,phaseAge:10,reason:'steady'})
  expect(p.xy).toEqual([position(17),200])
})

it('acquires a settled straight before the budget fallback would project across a turn',async()=>{
  const position=(t:number)=>t<4?100+t:t<50?106-t:t+7
  timedTrack(Array.from({length:60},(_,t)=>t),position,16)
  const p=await sampleTarget(request)
  expect(p.sample.tick).toBeGreaterThan(16)
  expect(p.sample.tick+2).toBeLessThan(50)
  expect(p.xy).toEqual([position(p.sample.tick+2),200])
})

it('does not revive an unsettled line on the budget fallback alone',async()=>{
  const ticks=Array.from({length:66},(_,i)=>i===46?45:i)
  timedTrack(ticks,t=>t<4?100+t:106-t,49)
  const p=await sampleTarget(request)
  expect(p.sample.tick).toBeGreaterThanOrEqual(56)
  expect(p.xy).toEqual([104-p.sample.tick,200])
})

it('discards the old direction when a two-step draw contains a turn',async()=>{
  const tick=render([60,62,64,63,62,61,62,63,64,65,66,67],-1,6)
  expect((await sampleTarget(request)).xy).toEqual([68,200])
  expect(tick()).toBe(10)
})

it('uses distinct physics ticks even when each tick is drawn twice',async()=>{
  const tick=render([60,62,64,63,62,61,60,59],-1,-1,true)
  expect((await sampleTarget(request)).xy).toEqual([58,200])
  expect(tick()).toBe(6)
})

it('does not wait through occlusion or lead a stationary target',async()=>{
  const tick=render([50,51,52,53,54],3)
  expect((await sampleTarget(request)).visible).toBe(false)
  expect(tick()).toBe(3)
  render([50,50,50])
  expect(await sampleTarget(request)).toMatchObject({xy:[50,200],moving:false})
})

it('bounds ordinary taps even when the target moves far in one tick',async()=>{
  render([20,40,60])
  expect((await sampleOrdinary({...request,shift:0})).xy).toEqual([64,200])
})

const trial:Trial={
  kind:'solution',steps:[{type:'click',target:'target',timeoutMs:1000,durationMs:0}],
  expected:{raw:{},tolerance:0,settlements:1},id:'tap',timeoutMs:2000,observeMs:0
}

function browser({error=false,x=104,moving=true,noWindow=false,target='target'}={},reply?:()=>unknown){
  const events:string[]=[]
  const evaluations:{expression:string,awaitPromise:boolean,returnByValue:boolean}[]=[]
  const point={xy:[100,200],visible:true,moving,startedMs:performance.now(),expiresMs:performance.now()+1000,
    sample:noWindow?{reason:'no-window'}:{tick:2,lead:2,drawMs:performance.now(),selectedMs:performance.now()}}
  let downPending=false,queued=false
  const cdp={async send(method:string,e:any){
    if(method==='Runtime.evaluate'){
      if(e.expression==='performance.now()')return {result:{type:'number',value:performance.now()}}
      evaluations.push(e)
      return reply?reply():{result:{type:'object',value:{...point,returnedMs:7}}}
    }
    expect(method).toBe('Input.dispatchTouchEvent')
    expect(e).not.toHaveProperty('timestamp')
    events.push(e.type)
    if(e.type==='touchStart'){
      downPending=true
      await new Promise(resolve=>setTimeout(resolve,5))
      downPending=false
      if(error)throw Error('receipt failed')
    }else queued=downPending
  }}
  const results=[{time:10,receivedAt:30,hitId:target,center:[100,200],x,y:200,visible:true},true]
  const evaluate=vi.fn(async(fn:unknown)=>fn===sampleOrdinary||fn===sampleTarget?point:results.shift())
  const page={context:()=>({newCDPSession:async()=>cdp}),evaluate} as unknown as Page
  const log=recorder(page)
  return {log,events,evaluations,evaluate,queued:()=>queued,run:(test=trial,offset=4)=>drive(page,true,test,offset,log)}
}

it('queues a zero-duration moving touch in dispatch order even if up acknowledges first',async()=>{
  const b=browser()
  await b.run()
  expect(b.queued()).toBe(true)
  expect(b.events).toEqual(['touchStart','touchEnd'])
  expect(b.log.input.map(e=>[e.type,e.x,e.y])).toEqual([['down',104,200],['up',104,200]])
  expect(b.evaluations).toHaveLength(1)
  expect(b.log.timing[0]).toMatchObject({eventMs:10,receivedMs:30,dispatchProbe:{route:'cdp',returnedMs:7}})
  const probe=b.log.timing[0].dispatchProbe as Record<string,number>
  // Driver and browser clocks cannot be compared until calibrated.
  expect(probe.driverGotMs).toBeLessThanOrEqual(probe.invokeMs)
  expect(probe.invokeMs).toBeLessThanOrEqual(probe.enqueuedMs)
  expect(probe.enqueuedMs).toBeLessThanOrEqual(probe.ackMs)
})

it('keeps nonzero holds and stationary taps sequential',async()=>{
  const hold=browser(),stationary=browser({moving:false})
  await hold.run({...trial,steps:[{...trial.steps[0],durationMs:1}]})
  await stationary.run()
  expect(hold.queued()).toBe(false)
  expect(stationary.queued()).toBe(false)
  expect(hold.evaluations).toHaveLength(0)
  expect(stationary.evaluations).toHaveLength(1)
})

it('leaves unshifted taps on the ordinary reader',async()=>{
  const b=browser({x:100})
  await b.run(trial,0)
  expect(b.evaluations).toHaveLength(0)
  expect(b.evaluate.mock.calls[0][0]).toBe(sampleOrdinary)
  expect(b.events).toEqual(['touchStart','touchEnd'])
  expect(b.log.timing[0]).not.toHaveProperty('dispatchProbe')
})

it('passes quoted target text only as JSON data to the sampling function',async()=>{
  const target='quoted " \\ \n }]); unexpectedCall() //'
  const b=browser({target})
  await b.run({...trial,steps:[{...trial.steps[0],target}]})
  const [params]=b.evaluations
  expect(params).toMatchObject({awaitPromise:true,returnByValue:true})
  const prefix='('+sampleTarget.toString()+')('
  expect(params.expression.startsWith(prefix)).toBe(true)
  const args=JSON.parse(params.expression.slice(prefix.length,-1))
  expect(params.expression).toBe(prefix+JSON.stringify(args)+')')
  expect(args).toMatchObject({id:target,touch:true,tap:true,shift:4})
  expect(args.budget).toBeGreaterThan(0)
  expect(args.budget).toBeLessThanOrEqual(trial.steps[0].timeoutMs)
})

const value={xy:[100,200],visible:true,moving:true,returnedMs:7,expiresMs:Number.MAX_SAFE_INTEGER,sample:{tick:2,lead:2}}
it.each([
  {name:'no reply',reply:undefined},
  {name:'no result',reply:{}},
  {name:'no value',reply:{result:{type:'object'}}},
  {name:'wrong protocol type',reply:{result:{type:'string',value}}},
  {name:'exception with value',reply:{exceptionDetails:{text:'failed'},result:{type:'object',value}}},
  {name:'missing motion',reply:{result:{type:'object',value:{...value,moving:undefined}}}},
  {name:'missing cutoff',reply:{result:{type:'object',value:{...value,expiresMs:undefined}}}},
  {name:'invalid visibility',reply:{result:{type:'object',value:{...value,visible:1}}}},
  {name:'invalid coordinates',reply:{result:{type:'object',value:{...value,xy:[NaN,200]}}}}
])('rejects a malformed CDP sample without dispatch or a second reader: $name',async({reply})=>{
  const b=browser({},()=>reply)
  await expect(b.run()).rejects.toThrow('E_INPUT')
  expect(b.evaluations).toHaveLength(1)
  expect(b.evaluate).not.toHaveBeenCalled()
  expect(b.events).toEqual([])
  expect(b.log.input).toEqual([])
})

it('intersects clock bounds including timestamp precision and rejects inconsistent measurements',()=>{
  const first={before:10,page:113,after:15},second={before:20,page:124,after:23}
  expect(clockBounds([first,second])).toEqual({low:100.9,high:103.1})
  expect(clockBounds([])).toBeUndefined()
  expect(clockBounds([first,{...second,page:150}])).toBeUndefined()
  expect(clockBounds([{...first,before:16}])).toBeUndefined()
  expect(clockBounds([{...first,page:NaN}])).toBeUndefined()
})

it('skips irrelevant clock probes and keeps calibration failure distinct from a verdict',async()=>{
  const evaluate=vi.fn().mockResolvedValueOnce(101).mockRejectedValueOnce(Error('closed'))
  const log=recorder({evaluate} as unknown as Page)
  log.start()
  expect(await log.calibrate()).toBeUndefined()
  expect(evaluate).not.toHaveBeenCalled()
  log.timing.push({dispatchProbe:{route:'cdp'}})
  const result=await log.calibrate()
  expect(result).toMatchObject({unavailable:true,probes:[{page:101}]})
  expect(result).not.toHaveProperty('bounds')
  expect(evaluate).toHaveBeenCalledTimes(2)
})

it('preserves receipt failures and strict event-time offset checks',async()=>{
  const b=browser({error:true})
  await expect(b.run()).rejects.toThrow('receipt failed')
  expect(b.log.input.map(e=>e.type)).toEqual(['down','up'])
  await expect(browser({x:104.00001}).run()).rejects.toThrow('E_OFFSET')
})

it('does not dispatch a stale center when a moving offset has no eligible interval',async()=>{
  const b=browser({noWindow:true})
  await expect(b.run()).rejects.toThrow('no stable visible sampling window')
  expect(b.events).toEqual([])
  expect(b.log.input).toEqual([])
  expect(b.log.timing[0]).toMatchObject({sample:{reason:'no-window'}})
})

it('resamples only before down when transport outlives the measured drawing window',async()=>{
  let n=0
  const b=browser({},()=>({result:{type:'object',value:{
    ...value,expiresMs:performance.now()+(n++===0?-7:100)
  }}}))
  await b.run()
  expect(b.evaluations).toHaveLength(2)
  const budgets=b.evaluations.map(e=>JSON.parse(e.expression.slice(sampleTarget.toString().length+3,-1)).budget)
  expect(budgets[1]).toBeLessThan(budgets[0])
  expect(b.log.timing[0]).toMatchObject({transport:{skipped:[{tick:2}]}})
  expect(b.events).toEqual(['touchStart','touchEnd'])
})

it.each([true,false])('keeps the original budget if the response is late (moving=%s)',async moving=>{
  let elapsed=0
  vi.stubGlobal('performance',{now:()=>elapsed})
  const b=browser({},()=>{
    elapsed+=1201
    return {result:{type:'object',value:{...value,moving,expiresMs:1210}}}
  })
  await expect(b.run({...trial,steps:[{...trial.steps[0],timeoutMs:1800}]})).rejects.toThrow('E_OFFSET')
  expect(b.evaluations).toHaveLength(1)
  expect(b.events).toEqual([])
  expect(b.log.input).toEqual([])
})

it('keeps the original step timeout distinct from projection expiry',async()=>{
  let elapsed=0
  vi.stubGlobal('performance',{now:()=>elapsed})
  const b=browser({},()=>{
    elapsed=1001
    return {result:{type:'object',value}}
  })
  await expect(b.run()).rejects.toThrow('E_TIMEOUT /steps/0')
  expect(b.log.timing[0]).toMatchObject({transport:{driverGotMs:1001,limitMs:1000}})
  expect(b.events).toEqual([])
})

it('attributes expiry to the last sample even when transport exhausts the budget',async()=>{
  let elapsed=0
  vi.stubGlobal('performance',{now:()=>elapsed})
  const b=browser({},()=>{
    elapsed+=610
    return {result:{type:'object',value:{...value,returnedMs:elapsed-20,expiresMs:elapsed-15,
      sample:{tick:elapsed/610,lead:2}}}}
  })
  await expect(b.run({...trial,steps:[{...trial.steps[0],timeoutMs:1800}]})).rejects.toThrow('E_OFFSET')
  expect(b.log.timing[0]).toMatchObject({sample:{tick:2},transport:{
    expiresMs:1205,driverGotMs:1220,sendBefore:1200,skipped:[{tick:1,expiresMs:595}]}})
  expect(b.events).toEqual([])
})

it('checks expiry after preparing the down, without sending an orphan up',async()=>{
  let reads=0,ready=false
  // Point received, step checked, dispatch action and log time read, then
  // the driver stalls at the last clock read before the protocol call.
  vi.stubGlobal('performance',{now:()=>ready&&++reads>=5?16:0})
  const b=browser({},()=>{
    ready=true
    return {result:{type:'object',value:{...value,expiresMs:12}}}
  })
  await expect(b.run()).rejects.toThrow('projection expired before dispatch')
  expect(b.events).toEqual([])
  expect(b.log.input).toEqual([])
})
