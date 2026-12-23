import {it,afterEach,vi,expect} from 'vitest'
import {drive,recorder,sampleTarget} from './replay-browser'
import {bounded} from './replay-deadline'
import type {Page} from 'playwright'
import type {Trial} from './replay-core'

afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals()})
function session(delay:'once'|'always'|'mouse'|'stalled'|'slow'|'ack'|'miss'|'expired'|'missing',offset=0){
  let elapsed=0,reads=0,moves=0
  const events:string[]=[]
  if(delay==='once'||delay==='always'||delay==='mouse')vi.stubGlobal('performance',{now:()=>elapsed})
  let afterRead=0
  if(delay==='expired')vi.stubGlobal('performance',{now:()=>reads&&++afterRead>=5?75:0})
  const close=vi.fn(async()=>{})
  const point=async()=>{
    const now=performance.now()
    reads++
    if(delay==='stalled')return new Promise(()=>{})
    if(delay==='slow')await new Promise(resolve=>setTimeout(resolve,260))
    if(delay==='always'||delay==='once'&&reads===1)elapsed+=75
    return {visible:true,moving:true,xy:[100,200],startedMs:now,expiresMs:now+6,returnedMs:now,
      sample:{reason:'ordinary',tick:reads,drawMs:delay==='missing'?undefined:now,selectedMs:now,lead:offset?2:1}}
  }
  const cdp={async send(method:string,p:any){
    if(method==='Runtime.evaluate')return {result:p.expression==='performance.now()'?
      {type:'number',value:performance.now()}:{type:'object',value:await point()}}
    events.push(p.type)
    if(delay==='ack')await new Promise(()=>{})
  }}
  const page={close,context:()=>({newCDPSession:async()=>cdp}),
    mouse:{move:async()=>{if(++moves===1)elapsed+=75},down:async()=>events.push('down'),up:async()=>events.push('up')},
    evaluate:async(_:unknown,arg:unknown)=>arg?point():{x:100+offset,y:200,hitId:delay==='miss'?'other':'item',time:1,visible:true,center:[100,200]}} as unknown as Page
  const log=recorder(page)
  const run=(ms=1800)=>drive(page,delay!=='mouse',{kind:'solution',
    steps:[{type:'click',target:'item',durationMs:0,timeoutMs:ms}],timeoutMs:2500,observeMs:0} as Trial,offset,log)
  return {events,log,run,close,get reads(){return reads}}
}
it.each([0,4])('rejects all expired 75ms replies before sending offset %i',async offset=>{
  const b=session('always',offset)
  await expect(b.run()).rejects.toThrow(/sampling budget/)
  expect(b.events).toEqual([])
  expect(b.reads).toBe(16)
})
it.each([0,4])('takes only a new sample after a first 75ms delay, offset %i',async offset=>{
  const b=session('once',offset)
  await b.run()
  expect(b.reads).toBe(2)
  expect(b.events).toEqual(['touchStart','touchEnd'])
  expect(b.log.timing[0]).toMatchObject({transport:{skipped:[{tick:1}]}})
})
it('rechecks a moving mouse aim after the hover stalls',async()=>{
  const b=session('mouse')
  await b.run()
  expect(b.reads).toBe(2)
  expect(b.events).toEqual(['down','up'])
})
it.each([0,4])('rejects a last-moment expiry without an orphan release, offset %i',async offset=>{
  const b=session('expired',offset)
  await expect(b.run()).rejects.toThrow(/expired before dispatch/)
  expect(b.events).toEqual([])
})
it.each([0,4])('retains an actual miss and never retries input, offset %i',async offset=>{
  const b=session('miss',offset)
  await expect(b.run()).rejects.toThrow(/E_HIT/)
  expect(b.events).toEqual(['touchStart','touchEnd'])
  expect(b.reads).toBe(1)
})
it('requires the draw clock before aiming a moving ordinary touch',async()=>{
  const b=session('missing')
  await expect(b.run()).rejects.toThrow(/missing draw lifetime/)
  expect(b.events).toEqual([])
})
it('reports the deadline before cleanup errors and quarantines real late replies',async()=>{
  const first=performance.now()
  let resolved=false
  const operation=new Promise<void>(resolve=>setTimeout(()=>{resolved=true;resolve()},260))
  const close=vi.fn(()=>{throw Error('close failed')})
  await expect(bounded(operation,first+55,'E_TIMEOUT /steps/0',close)).rejects.toThrow('E_TIMEOUT /steps/0')
  expect(close).toHaveBeenCalledOnce()
  expect(resolved).toBe(false)
  await operation
  expect(resolved).toBe(true)
})
it.each(['stalled','slow','ack'] as const)('stops a %s operation at the step deadline and quarantines late replies',async delay=>{
  vi.useFakeTimers()
  const b=session(delay)
  const outcome=b.run(55).then(()=> 'ok',e=>String(e))
  await vi.advanceTimersByTimeAsync(54)
  expect(b.close).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(b.close).toHaveBeenCalledOnce()
  expect(await outcome).toContain('E_TIMEOUT /steps/0')
  await vi.advanceTimersByTimeAsync(300)
  expect(b.events).toEqual(delay==='ack'?['touchStart','touchEnd']:[])
  expect(b.log.input.every(i=>i.ackMs===undefined)).toBe(true)
})
it.each([true,false])('does not count a repeated tick as draw cost with start=%s',async measured=>{
  const interval=1000/60
  let i=1
  const rows=Array.from({length:40},(_,seq)=>{
    const tick=seq-Number(seq>=11)
    return {seq,tick,time:seq*interval+2,startedAt:measured?seq*interval:undefined,
      screen:{item:[tick<=7?100+tick:114-tick,200]},visible:{item:true}}
  })
  vi.stubGlobal('document',{timeline:{get currentTime(){return i*interval}}})
  vi.stubGlobal('performance',{now:()=>rows[i].time+(i===10?6.1:0.4)})
  vi.stubGlobal('requestAnimationFrame',(f:()=>void)=>{++i;f()})
  vi.stubGlobal('window',{observe:()=>({...rows[i],draws:rows.slice(0,i+1),
    frames:[{time:rows.find(r=>r.tick===rows[i].tick)!.seq*interval,tick:rows[i].tick}],input:[]})})
  const {sample}=await sampleTarget({id:'item',shift:4,touch:true,tap:true,budget:390})
  expect(sample.renderSpikes).toBe(0)
  expect(Math.max(0,...sample.costs)).toBeLessThan(3)
  if(measured)expect(sample.costs.at(-1)).toBeCloseTo(2)
})
