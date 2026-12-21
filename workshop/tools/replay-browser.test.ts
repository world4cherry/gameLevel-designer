import type {Page} from 'playwright'
import {afterEach,expect,it,vi} from 'vitest'
import {drive,recorder,sampleTarget} from './replay-browser'
import type {Trial} from './replay-core'

afterEach(()=>vi.unstubAllGlobals())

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
  expect((await sampleTarget({...request,shift:0})).xy).toEqual([64,200])
})

const trial:Trial={
  kind:'solution',steps:[{type:'click',target:'target',timeoutMs:1000,durationMs:0}],
  expected:{raw:{},tolerance:0,settlements:1},id:'tap',timeoutMs:2000,observeMs:0
}

function browser({error=false,x=104,moving=true,noWindow=false}={}){
  const events:string[]=[]
  let downPending=false,queued=false
  const cdp={async send(_:string,e:{type:string}){
    events.push(e.type)
    if(e.type==='touchStart'){
      downPending=true
      await new Promise(resolve=>setTimeout(resolve,5))
      downPending=false
      if(error)throw Error('receipt failed')
    }else queued=downPending
  }}
  const results=[{xy:[100,200],visible:true,moving,sample:noWindow?{reason:'no-window'}:undefined},
    {time:10,hitId:'target',center:[100,200],x,y:200,visible:true},true]
  const page={context:()=>({newCDPSession:async()=>cdp}),evaluate:async()=>results.shift()} as unknown as Page
  const log=recorder(page)
  return {log,events,queued:()=>queued,run:(test=trial)=>drive(page,true,test,4,log)}
}

it('queues a zero-duration moving touch in dispatch order even if up acknowledges first',async()=>{
  const b=browser()
  await b.run()
  expect(b.queued()).toBe(true)
  expect(b.events).toEqual(['touchStart','touchEnd'])
  expect(b.log.input.map(e=>[e.type,e.x,e.y])).toEqual([['down',104,200],['up',104,200]])
})

it('keeps nonzero holds and stationary taps sequential',async()=>{
  const hold=browser(),stationary=browser({moving:false})
  await hold.run({...trial,steps:[{...trial.steps[0],durationMs:1}]})
  await stationary.run()
  expect(hold.queued()).toBe(false)
  expect(stationary.queued()).toBe(false)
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
