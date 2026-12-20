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
