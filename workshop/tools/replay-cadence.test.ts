import {it,afterEach,vi,expect} from 'vitest'
import {drive,recorder,sampleTarget} from './replay-browser'
import {sampleOrdinary} from './replay-ordinary'
import type {Page} from 'playwright'
import type {Trial} from './replay-core'
afterEach(()=>vi.unstubAllGlobals())

// Keep the scheduler independent of gameplay: only rendered positions, frame
// timestamps and tick numbers are available. Never dispatch a synthetic hit.
function track(ticks:number[],cost:(tick:number)=>number,interval=17.6,budget=2200,position?:(tick:number)=>number){
  let i=1
  const rows=ticks.map((tick,seq)=>({
    tick,seq,time:seq*interval+cost(tick),startedAt:seq*interval,visible:{item:true},
    screen:{item:[position?.(tick)??(tick<=ticks[2]?100+tick:100+2*ticks[2]-tick),200]}
  }))
  vi.stubGlobal('document',{timeline:{get currentTime(){return i*interval}}})
  vi.stubGlobal('performance',{now:()=>rows[i].time+0.4})
  vi.stubGlobal('requestAnimationFrame',(f:()=>void)=>{
    if(!rows[++i])throw Error('No remaining samples')
    f()
  })
  vi.stubGlobal('window',{observe:()=>({...rows[i],draws:rows.slice(0,i+1),
    frames:[{time:i*interval,tick:ticks[i]}],input:[]})})
  return sampleTarget({id:'item',shift:4,touch:true,tap:true,budget})
}

it('does not treat a capped nine-tick stall as a correction for drift',async()=>{
  const result=await track([7,8,17,18,19,20,21,22,23,24,25,26,27,28,30,31,32],()=>2)
  expect(result.sample.tick).toBe(32)
  expect(result.sample.phaseAge).toBe(2)
  expect(result.sample.lead).toBe(2)
  expect(result.xy).toEqual([100,200])
})

it('defers after late rendering, without dispatching a speculative three-step tap',async()=>{
  const result=await track([50,51,52,53,54,55,56,57,58,59,60,61,62,63],t=>t<=60?7:2,1000/60)
  expect(result.sample.tick).toBe(61)
  expect(result.sample.lead).toBe(2)
  expect(result.sample.costs.at(-1)).toBeCloseTo(2)
  expect(result.sample.selectedMs).toBeGreaterThan(result.sample.drawMs)
})

// Replay measured time deltas on a synthetic straight after a turn. The
// first eligible projection is sample 7. No game state or result is fed in.
function dispatchWindow(mode:'control'|'read'|'start'|'continuous',jump=0){
  const read=mode==='read'
  const intervals=read?[16.8,16.6,16.7,16.7,16.6,16.6,16.7]:[16.7,16.9,16.5,16.7,16.6,16.6,16.7]
  const costs=read?[2.1,1.8,2.3,1.6,1.7,1.8,1.9,2.7]:[3.3,2.1,6.1,2.2,5.4,1.9,1.8,1.9]
  const starts=read?[.6,.6,.6,.6,.6,.9,.6,.6]:[10,.7,1.1,1,1.3,1,1,.7]
  let clock=300,i=-1
  const samples=Array.from({length:26},(_,j)=>{
    clock+=intervals[j-1]??1000/60
    const lag=mode==='continuous'?10:mode==='control'&&j===0 ? .7 : starts[j]??.7
    const tick=10+j,time=clock+lag+(costs[j]??2)
    return {clock,start:clock+lag,read:time+(read&&j===7?3.9:1.1),
      draw:{seq:j+1,tick,time,startedAt:clock+lag,screen:{item:[j<4?100+j:106-j,200]},visible:{item:true}}}
  })
  vi.stubGlobal('document',{timeline:{get currentTime(){return samples[i].clock}}})
  let checks=0
  vi.stubGlobal('performance',{now:()=>i<0?300:samples[i].read+(i===7&&++checks>=3?jump:0)})
  vi.stubGlobal('requestAnimationFrame',(f:()=>void)=>{i++;f()})
  vi.stubGlobal('window',{observe:()=>{
    const row=samples[i]
    const prior={seq:0,tick:9,time:302,screen:{item:[99,200]},visible:{item:true}}
    return {...row.draw,draws:[prior,...samples.slice(0,i+1).map(s=>s.draw)],
      frames:[{time:row.start,tick:row.draw.tick}],input:[]}
  }})
  return sampleTarget({id:'item',shift:4,touch:true,tap:true,budget:300})
}

it.each([5,5.3])('keeps page eligibility distinct from transport after a steady %s ms draw',async cost=>{
  const p=await track(Array.from({length:24},(_,i)=>i),()=>cost,1000/60,300)
  expect(p.sample.lead).toBe(2)
  if(!('expiresMs' in p))throw Error('missing driver deadline')
  expect(p.pageCutoffMs).toBeCloseTo(p.sample.frameMs!+1000/120)
  expect(p.returnedMs).toBeLessThanOrEqual(p.pageCutoffMs!)
  expect(p.expiresMs).toBeCloseTo(p.sample.drawMs+6)
  // A transport upper bound just past the sampling gate is still within
  // both the original draw age and a half interval from the return.
  expect(p.pageCutoffMs!+.25).toBeLessThan(p.expiresMs)
  expect(p.expiresMs-p.returnedMs).toBeLessThanOrEqual(1000/120)
})

it('avoids a render spike before projecting a moving target',async()=>{
  const ticks=Array.from({length:32},(_,i)=>i)
  const p=await track(ticks,t=>t<10?2.3:t===10?4.3:2.3,1000/60,360,t=>t<=6?100+t:112-t)
  expect(p.sample.renderSpikes).toBe(1)
  expect(p.sample.tick).toBeGreaterThan(10)
  expect(p.sample.lead).toBe(2)
})

// Retain the measured timing patterns, but use a synthetic straight line
// with exactly representable coordinates after a turn. No game data.
function recoveryWindow(mode:'rising'|'isolated'|'steady'|'repeat',budget=450){
  const repeat=mode==='repeat'
  const costs=repeat?[1.6,1.5,1.8,2.3,3.8,4,2.2,1.3]:[2.9,3.2,4,4.3,4.4,5.3,3.9,4.5]
  const intervals=repeat?[17.8,17.9,17.4,18,17.5,18.2,3.9,17.6]:[17.8,17.9,17.4,18.1,17.4,18.3,18.2,17.2]
  let i=0,clock=300
  const rows=Array.from({length:34},(_,seq)=>{
    clock+=intervals[seq-9]??17.8
    const tick=repeat?29+seq+Number(seq>=12)-Number(seq>=15):30+seq+Number(seq>=14)
    const cost=mode==='steady'?5.3:mode==='isolated'?(seq===14?5.3:1.6):costs[seq-9]??1.6
    const startedAt=clock+.5
    // On the duplicate step the proposed y lies exactly between adjacent
    // Float32 values. The first safe projection is the next single step.
    const y=repeat?200+(tick-48)*2**-18:200
    return {seq,tick,clock,startedAt,time:startedAt+cost,visible:{item:true},
      screen:{item:[tick<=36?100+tick:172-tick,y]}}
  })
  vi.stubGlobal('document',{timeline:{get currentTime(){return rows[i].clock}}})
  vi.stubGlobal('performance',{now:()=>rows[i].time+.2})
  vi.stubGlobal('requestAnimationFrame',(f:()=>void)=>{i++;f()})
  vi.stubGlobal('window',{observe:()=>({...rows[i],draws:rows.slice(0,i+1),input:[],
    frames:[{tick:rows[i].tick,time:rows.find(r=>r.tick===rows[i].tick)!.startedAt}]})})
  return sampleTarget({id:'item',shift:4,touch:true,tap:true,budget})
}
it('waits past a recent spike followed by a majority of heavy draws',async()=>{
  const p=await recoveryWindow('rising')
  expect(p.sample.tick).toBeGreaterThan(47)
  expect(p.sample).toMatchObject({heavyBursts:2,recoverySteps:0})
  expect(p.sample.lead).toBe(2)
  expect(p.xy).toEqual([170-p.sample.tick,200])
})
it('requires two normal raw single steps after a short duplicate on a drifting display',async()=>{
  const p=await recoveryWindow('repeat')
  expect(p.sample.tick).toBe(46)
  expect(p.sample).toMatchObject({shortRepeats:1,recoverySteps:0})
  expect(p.sample.lead).toBe(2)
  expect(p.xy).toEqual([124,200])
})
it.each([['steady',45],['isolated',47]] as const)('does not block %s render cost',async(mode,tick)=>{
  const p=await recoveryWindow(mode)
  expect(p.sample).toMatchObject({tick,lead:2})
})
it('does not extend the original sampling budget while waiting for recovery',async()=>{
  const p=await recoveryWindow('rising',290)
  expect(p.sample).toMatchObject({reason:'no-window',lead:0,recoverySteps:1})
})

it('drops a point that aged out after the initial dispatch check',async()=>{
  const p=await dispatchWindow('control',13.6)
  expect(p.sample.tick).toBe(18)
  expect(p.sample.selectedMs-p.sample.drawMs).toBeLessThan(6)
  expect(p.xy).toEqual([96,200])
})

it('does not restart the sampling budget after a stall at the end of projection',async()=>{
  const p=await dispatchWindow('control',300)
  expect(p.sample).toMatchObject({lead:0,reason:'no-window'})
})

it('rejects a slow read after a fast render before issuing the moving offset tap',async()=>{
  expect((await dispatchWindow('control')).sample.tick).toBe(17)
  const p=await dispatchWindow('read')
  expect(p.sample).toMatchObject({tick:18,lead:2,delayedReads:1,delayedStarts:0})
  expect(p.xy).toEqual([96,200])
})

it('requires a fresh scheduling window when JS started late on a regular animation timeline',async()=>{
  const p=await dispatchWindow('start')
  expect(p.sample.tick).toBe(18)
  expect(p.sample.delayedStarts).toBeGreaterThan(0)
  expect(p.sample.startLags?.every(ms=>ms<2)).toBe(true)
  expect(p.xy).toEqual([96,200])
})

it('does not relax timing or project across persistent callback delays',async()=>{
  const p=await dispatchWindow('continuous')
  expect(p.sample).toMatchObject({lead:0,reason:'no-window'})
  expect(p.sample.delayedStarts).toBeGreaterThan(0)
})

// The first eligible sample has only seven prior reads. A slow but
// consistent reader needs one more draw. Neither a spike nor a missing
// frame can be used to inflate the prior baseline.
async function slowReader(mode:'steady'|'spike'|'gap'|'half-frame'|'six-ms'|'mixed'){
  const interval=1000/60
  const rows=Array.from({length:35},(_,j)=>{
    const tick=j+10,seq=j+(mode==='gap'&&j>=8?1:0)
    const clock=300+seq*interval
    const read=mode==='six-ms'?6.1:mode==='half-frame'?5.1:mode==='spike'&&j===9?5.3:
      mode==='mixed'&&j>=1&&j<=4?1:3.2
    const time=clock+.7+(mode==='six-ms'?1:mode==='half-frame'?3:2)
    return {tick,seq,time,startedAt:clock+.7,clock,read,visible:{item:true},screen:{item:[j<5?100+j:108-j,200]}}
  })
  let j=0
  vi.stubGlobal('document',{timeline:{get currentTime(){return rows[j].clock}}})
  vi.stubGlobal('performance',{now:()=>rows[j].time+rows[j].read})
  vi.stubGlobal('requestAnimationFrame',(f:()=>void)=>{j++;f()})
  vi.stubGlobal('window',{observe:()=>({...rows[j],draws:rows.slice(0,j+1),
    frames:[{tick:rows[j].tick,time:rows[j].clock+.7}],input:[]})})
  return (await sampleTarget({id:'item',shift:4,touch:true,tap:true,budget:500})).sample
}

it('allows sustained slow reads only after eight contiguous prior samples',async()=>{
  const p=await slowReader('steady')
  expect(p).toMatchObject({tick:19,lead:2})
  expect(p.readBaselineMs).toBeCloseTo(3.2)
  expect((await slowReader('mixed')).tick).toBe(20)
  const gap=await slowReader('gap')
  expect(gap.tick).toBeGreaterThanOrEqual(26)
  expect(gap.lead).toBe(2)
})
it('defers a spike even with a previously established higher read cost',async()=>{
  const p=await slowReader('spike')
  expect(p).toMatchObject({tick:20,lead:2})
  expect(p.delayedReads).toBeGreaterThan(0)
})
it.each(['half-frame','six-ms'] as const)('keeps the absolute %s guard for sustained slow reads',async mode=>{
  expect(await slowReader(mode)).toMatchObject({reason:'no-window',lead:0})
})

async function roundingTrace(mode:'steady'|'paired'|'edge'|'noise'|'cross-axis'|'sparse'|'short-run'){
  const step=1000/60,ulp=2**-17
  const rows=Array.from({length:40},(_,t)=>t).filter(t=>mode!=='paired'||t!==14).map((tick,j)=>{
    const turn=mode==='short-run'
    const base=turn?(tick<3?100+tick:tick<12?104-tick:82+tick):tick<=8?100+tick:116-tick
    const fraction=mode==='edge'?.46:.375
    const x=base+ulp*(fraction+(mode==='noise'&&tick%4===0?1/64:0))
    const y=200+(mode==='cross-axis'&&tick%4===0?2*ulp*.25:0)
    const seq=j+1+(mode==='sparse'?Math.floor(j/3):0)
    return {seq,tick,startedAt:seq*step,time:seq*step+(turn&&tick<12?10:2),visible:{item:true},screen:{item:[x,y]}}
  })
  let i=1
  vi.stubGlobal('document',{timeline:{get currentTime(){return rows[i].seq*step}}})
  vi.stubGlobal('performance',{now:()=>rows[i].time+.2})
  vi.stubGlobal('requestAnimationFrame',(f:()=>void)=>{i++;f()})
  vi.stubGlobal('window',{observe:()=>({...rows[i],draws:rows.slice(0,i+1),
    frames:[{tick:rows[i].tick,time:rows[i].seq*step}],input:[]})})
  return sampleTarget({id:'item',shift:4,touch:true,tap:true,budget:420})
}

it.each(['steady','paired'] as const)('corroborates the exact unsnapped projection on a %s trace',async mode=>{
  const p=await roundingTrace(mode)
  expect(p.sample).toMatchObject({tick:15,lead:2,rounding:'four-sample'})
  expect(p.xy).toEqual([99+2**-17*.375,200])
})
it.each(['edge','noise','cross-axis','sparse','short-run'] as const)(
  'does not use a borderline projection for a %s trace',async mode=>{
    const p=await roundingTrace(mode)
    expect(p.sample).toMatchObject({reason:'no-window',lead:0})
    expect(p.sample).not.toHaveProperty('rounding')
  })

async function ordinaryTap(mode:'turn'|'repeat'|'reverse'|'straight'|'rest'|'mouse'|'hidden'|'gap'|'deadline'){
  // A short final step in the old direction precedes a reversal. A
  // double-step draw on the new line must be normalized by its tick gap.
  const ticks=[96,97,98,...(mode==='repeat'?[98]:[]),100,101]
  const rows=ticks.map((tick,j)=>{
    const old=[256.156+1.906*(tick-97),331.606-2.263*(tick-97)]
    const pivot=mode==='reverse'?[255,334]:[256.69,330.971]
    const point=mode==='straight'||tick<98?old:mode==='rest'?[256.156,331.606]:
      [pivot[0]-.319*(tick-98),pivot[1]+2.701*(tick-98)]
    const seq=j+1+(mode==='gap'&&tick>=100?1:0)
    return {seq,tick,time:j*17,visible:{item:mode!=='hidden'||tick!==100},screen:{item:point}}
  })
  let i=1
  vi.stubGlobal('performance',{now:()=>rows[i].time+.1})
  vi.stubGlobal('requestAnimationFrame',(f:()=>void)=>{i++;f()})
  vi.stubGlobal('window',{observe:(since:number)=>{
    expect(since).toBe(-1)
    return {...rows[i],draws:rows.slice(0,i+1),input:[]}
  }})
  return sampleOrdinary({id:'item',shift:0,touch:mode!=='mouse',tap:true,budget:mode==='deadline'?25:180})
}
it.each(['turn','repeat'] as const)('waits for the new line on an ordinary touch with %s',async mode=>{
  const p=await ordinaryTap(mode)
  expect(p.sample).toMatchObject({tick:101,lead:1,reason:'ordinary',turnWaits:mode==='repeat'?3:2})
  expect(p.xy[0]).toBeCloseTo(255.414)
  expect(p.xy[1]).toBeCloseTo(341.775)
})
it('detects a reversal without a short step and preserves straight, resting and mouse taps',async()=>{
  expect((await ordinaryTap('reverse')).sample).toMatchObject({tick:101,lead:1})
  for(const mode of ['straight','rest','mouse'] as const){
    const p=await ordinaryTap(mode)
    expect(p.sample).toMatchObject({tick:98,lead:mode==='rest'?0:1})
    expect(p.sample).not.toHaveProperty('turnWaits')
  }
})
it.each(['hidden','gap','deadline'] as const)('does not carry an old aim past a turn on %s',async mode=>{
  expect((await ordinaryTap(mode)).sample).toMatchObject({reason:'unstable-turn',lead:0})
})
it('does not dispatch a stale ordinary touch when the direction is unavailable',async()=>{
  const send=vi.fn()
  const page={context:()=>({newCDPSession:async()=>({send})}),
    evaluate:async()=>({xy:[100,200],visible:true,moving:true,sample:{reason:'unstable-turn'}})} as unknown as Page
  const test:Trial={kind:'solution',steps:[{type:'click',target:'item',timeoutMs:1000,durationMs:0}],
    expected:{raw:{},tolerance:0,settlements:1},id:'tap',timeoutMs:2000,observeMs:0}
  const log=recorder(page)
  await expect(drive(page,true,test,0,log)).rejects.toThrow('no stable visible direction')
  expect(send).not.toHaveBeenCalled()
  expect(log.input).toHaveLength(0)
})

it('waits past an apparent correction when repeated draws alternate with double steps',async()=>{
  const ticks=[17,18,19,21,21,22,23,24,25,27,28,29,30,30,31,32,33,34,35,36]
  const result=await track(ticks,tick=>tick<29?9:1,1000/60)
  expect(result.sample.tick).toBeGreaterThan(30)
  expect(result.sample.lead).toBe(2)
})
it('distinguishes exhaustion from a measured projection without changing the sampling budget',async()=>{
  const result=await track(Array.from({length:22},(_,i)=>i+10),()=>11,1000/60,230)
  expect(result.sample.reason).toBe('no-window')
  expect(result.sample.lead).toBe(0)
  expect(result.sample.skips?.cost).toBeGreaterThan(0)
})

// Both readers see the same raw draws and clock. Polling misses one draw,
// and a repeated tick is immediately followed by a double physics step.
async function replayWindow(mode:'full'|'delta'|'empty'|'gap'|'stale'|'reset'|'late',shift=4,
  compact=false,touch=true,tap=true){
  const interval=1000/60
  const rows=Array.from({length:64},(_,i)=>{
    const seq=i+1,tick=seq===27?26:seq
    return {seq,tick,startedAt:seq*interval,time:seq*interval+2,visible:{item:true},
      screen:{item:[tick<=26?100+tick:152-tick,200]}}
  })
  let seq=24
  const calls:number[]=[]
  const readers:number[]=[]
  vi.stubGlobal('document',{timeline:{get currentTime(){return seq*interval}}})
  vi.stubGlobal('performance',{now:()=>seq*interval+(mode==='late'?10:3)})
  vi.stubGlobal('requestAnimationFrame',(f:()=>void)=>{
    seq+=seq===26?2:1
    if(seq>rows.length)throw Error('unexpected extra poll')
    f()
  })
  const observe=(since:number,after:number)=>{
    readers.push(since)
    calls.push(after)
    const current=rows[seq-1]
    const draws=rows.slice(after<0?Math.max(0,seq+after):after,seq)
    let rendered=mode==='full'?undefined:seq
    if(after===26){
      if(mode==='empty')draws.length=0
      if(mode==='gap')draws[0]={...draws[0],seq:26}
      if(mode==='stale')draws[1]={...draws[1],tick:26}
      if(mode==='reset')rendered=1
    }
    return {...current,rendered,draws,frames:[{time:seq*interval,tick:current.tick}],input:[]}
  }
  vi.stubGlobal('window',{observe:compact?Object.assign(observe,{drawWindow:true}):observe})
  const result=await (shift?sampleTarget:sampleOrdinary)({id:'item',shift,touch,tap,budget:450})
  return {calls,readers,result}
}

it('uses the advertised draw window only for shifted touch taps, including a gap reread',async()=>{
  const legacy=await replayWindow('gap'),compact=await replayWindow('gap',4,true)
  expect(legacy.readers.every(r=>r===-1)).toBe(true)
  expect(compact.readers.every(r=>r===-3)).toBe(true)
  expect(compact.calls).toEqual(legacy.calls)
  expect(compact.result).toEqual({...legacy.result,sample:{...legacy.result.sample,reader:'draw-window'}})
  for(const [shift,touch,tap] of [[0,true,true],[4,false,true],[4,true,false]] as const){
    const other=await replayWindow('delta',shift,true,touch,tap)
    expect(other.readers.every(r=>r===-1)).toBe(true)
  }
})

it('preserves the full-window tap across turns, duplicate ticks and multiple new draws',async()=>{
  const full=await replayWindow('full'),delta=await replayWindow('delta')
  expect(full.calls.every(c=>c===-24)).toBe(true)
  expect(delta.calls.slice(0,4)).toEqual([-24,25,26,28])
  expect(delta.calls.length).toBe(full.calls.length)
  expect(delta.result).toEqual(full.result)
  expect(delta.result.sample.lead).toBe(2)
  expect((await replayWindow('delta',0)).calls).toEqual([-24])
})
it.each(['empty','gap','stale','reset'] as const)('rereads the complete draw window on %s without waiting',async mode=>{
  const full=await replayWindow('full'),broken=await replayWindow(mode)
  expect(broken.calls.slice(0,5)).toEqual([-24,25,26,-24,28])
  expect(broken.result).toEqual(full.result)
})
it('reports late moving samples on exhaustion without projecting a stale tap',async()=>{
  const {result}=await replayWindow('late')
  expect(result.sample.reason).toBe('no-window')
  expect(result.sample.lead).toBe(0)
  if(!('skips' in result.sample))throw Error('missing precise sampling diagnostics')
  expect(result.sample.skips?.late).toBeGreaterThan(0)
  expect(result.sample.skips?.cost).toBe(0)
})

it('defers a late extrapolation after observing a short turn interval',async()=>{
  // Straight runs at ticks 4–15 and 16–25. The first uncongested
  // opportunity at 25 would predict the old direction through a turn.
  const position=(t:number)=>t<4?100-t:t<16?94+t:t<26?124-t:74+t
  const result=await track(Array.from({length:37},(_,i)=>i),t=>t<25?8:1,1000/60,1200,position)
  expect(result.sample.tick).toBeGreaterThanOrEqual(29)
  expect(result.sample.lead).toBe(2)
  expect(result.xy).toEqual([position(result.sample.tick+2),200])
})

it.each([17,18])('ages a turn hidden by a double draw skipping tick %d',async skipped=>{
  // The first run spans ticks 4..16, then a shortened step at 17.
  // A double draw can contain that step and the first new one, or two
  // steps on the new line. Sampling at 27 would cross the turn at 28.
  const ticks=Array.from({length:44},(_,i)=>i).filter(t=>![skipped,22,30].includes(t))
  const position=(t:number)=>t<=3?100+t:t<=16?106-t:t<=27?89.5+t-17:100-(t-28)
  const p=await track(ticks,t=>t<27?9:1,17.6,600,position)
  expect(p.sample.tick).toBe(33)
  expect(p.xy).toEqual([position(35),200])
})

it('does not let a recent clock correction override the end of an unmeasured short run',async()=>{
  const ticks=Array.from({length:36},(_,i)=>i).filter(t=>t!==11&&t!==19)
  const position=(t:number)=>t<=3?100+t:t<=15?106-t:90.5+t-16
  const p=await track(ticks,t=>t<15?9:1,17.6,550,position)
  expect(p.sample.tick).toBe(22)
  expect(p.xy).toEqual([position(24),200])
})

// One measured two-step draw at 6, then single draws up to the first
// uncongested sample at 15. Both axes remain exactly representable.
const lateSlot=Array.from({length:36},(_,i)=>i).filter(t=>t!==5)
const freshLine=(t:number)=>t<=8?100+t:116-t
it('uses a later fresh-line slot only with measured time for two further single draws',async()=>{
  const p=await track(lateSlot,t=>t<15?9:1,17.6,440,freshLine)
  expect(p.sample).toMatchObject({tick:15,phaseAge:9,lead:2,reason:'post-correction'})
  expect(p.sample.debtUpperMs).toBeCloseTo(10*(17.6-1000/60))
  expect(p.sample.reserveMs).toBeCloseTo(1000/240)
  expect(p.xy).toEqual([freshLine(17),200])
})

it('uses measured headroom after a long straight exceeds the previous turn interval',async()=>{
  const ticks=Array.from({length:48},(_,i)=>i).filter(t=>t!==16)
  const position=(t:number)=>t<4?100-t:t<12?94+t:116-t
  const p=await track(ticks,t=>t<26?9:1,17.6,700,position)
  expect(p.sample).toMatchObject({tick:26,phaseAge:9,lead:2})
  expect(p.xy).toEqual([position(28),200])
})

it.each(['insufficient','duplicate','unobserved'] as const)('does not extend a late slot on %s clock evidence',async mode=>{
  const ticks=[...lateSlot]
  if(mode==='duplicate')ticks.splice(ticks.indexOf(8),0,7)
  if(mode==='unobserved')ticks.splice(0,4)
  const p=await track(ticks,t=>t<15?9:1,mode==='insufficient'?18:17.6,440,freshLine)
  expect(p.sample.reason).toBe('no-window')
  expect(p.sample.lead).toBe(0)
})
