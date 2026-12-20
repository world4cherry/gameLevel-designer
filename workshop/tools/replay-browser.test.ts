import type {Page} from 'playwright'
import {afterEach,expect,it,vi} from 'vitest'
import {drive,recorder,sampleTarget} from './replay-browser'
import type {Trial} from './replay-core'

afterEach(()=>vi.unstubAllGlobals())

function render(points:number[],hiddenAt=-1){
  let tick=1
  const draws=points.map((x,tick)=>({tick,screen:{target:[x,200]},visible:{target:tick!==hiddenAt},time:0}))
  vi.stubGlobal('requestAnimationFrame',(fn:()=>void)=>{
    if(++tick>=points.length)throw Error('unexpected frame')
    fn()
  })
  vi.stubGlobal('window',{observe:()=>{
    draws[tick].time=performance.now()
    return {...draws[tick],draws:draws.slice(0,tick+1),input:[]}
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

function browser({error=false,x=104,moving=true}={}){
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
  const results=[{xy:[100,200],visible:true,moving},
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
