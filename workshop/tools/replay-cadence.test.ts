import {it,afterEach,vi,expect} from 'vitest'
import {sampleTarget} from './replay-browser'
afterEach(()=>vi.unstubAllGlobals())

// Keep the scheduler independent of gameplay: only rendered positions, frame
// timestamps and tick numbers are available. Never dispatch a synthetic hit.
function track(ticks:number[],cost:(tick:number)=>number,interval=17.6,budget=2200,position?:(tick:number)=>number){
  let i=1
  const rows=ticks.map((tick,seq)=>({
    tick,seq,time:seq*interval+cost(tick),visible:{item:true},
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
async function replayWindow(mode:'full'|'delta'|'empty'|'gap'|'stale'|'reset'|'late',shift=4){
  const interval=1000/60
  const rows=Array.from({length:64},(_,i)=>{
    const seq=i+1,tick=seq===27?26:seq
    return {seq,tick,time:seq*interval+2,visible:{item:true},
      screen:{item:[tick<=26?100+tick:152-tick,200]}}
  })
  let seq=24
  const calls:number[]=[]
  vi.stubGlobal('document',{timeline:{get currentTime(){return seq*interval}}})
  vi.stubGlobal('performance',{now:()=>seq*interval+(mode==='late'?10:3)})
  vi.stubGlobal('requestAnimationFrame',(f:()=>void)=>{
    seq+=seq===26?2:1
    if(seq>rows.length)throw Error('unexpected extra poll')
    f()
  })
  vi.stubGlobal('window',{observe:(since:number,after:number)=>{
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
  }})
  const result=await sampleTarget({id:'item',shift,touch:true,tap:true,budget:450})
  return {calls,result}
}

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
