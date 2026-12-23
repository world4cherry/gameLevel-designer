import R from '@dimforge/rapier3d-compat'
import {beforeAll,expect,it,vi} from 'vitest'
import {simulate,dt,type Level,type Sim} from '../engine/world'
import beeFixture from '../../production/levels/L03/6/level.json'
import lab from '../../production/levels/lab/1/level.json'
import {PlayClock} from './clock'
import {ControlledTime,controlledSession} from './controlled'

beforeAll(async()=>{await R.init()})
const bees=beeFixture as unknown as Level

function harness(){
  const time=new ControlledTime(),clock=new PlayClock(0,dt,.35)
  let tick=0,draw=0,received=0
  const cancel=vi.fn()
  const {api,close}=controlledSession(time,{
    clock,read:()=>({tick,draw,received}),cancel,
    simulate:()=>{tick++;return false},paint:()=>{draw++}
  })
  const command=(op:'advance'|'barrier'|'dispose',units=time.units)=>{
    const {epoch,seq}=api.state()
    return {op,units,tick,received,epoch,seq:seq+1}
  }
  return {time,clock,...api,close,cancel,command,pointer:()=>received++}
}

it('AT02 keeps tick zero, rejects stale and arbitrary commands before effects, requires input acknowledgement',()=>{
  const {state,send,pointer,command}=harness()
  const first=command('barrier')
  send(first)
  send(command('barrier'))
  send(command('barrier'))
  const frozen=state()
  expect(frozen).toMatchObject({seq:3,tick:0,draw:3,units:0,received:0})
  const advance=command('advance',50)
  for(const invalid of [first,{...advance,seq:5},{...advance,tick:1},{...advance,op:'hit'},
    {...advance,epoch:harness().state().epoch},{...advance,position:[1,2,3]},
    {...advance,received:1},...[-1,0,.5,NaN,Infinity,180001].map(units=>({...advance,units}))]){
    expect(()=>send(invalid as typeof advance)).toThrow(/CT_COMMAND|CT_TIME/)
    expect(state()).toEqual(frozen)
  }
  pointer()
  pointer()
  expect(()=>send(advance)).toThrow('CT_COMMAND')
  expect(()=>send(command('advance',50))).toThrow('CT_UNCONFIRMED')
  expect(send(command('barrier'))).toMatchObject({draw:4,tick:0,received:2})
  expect(send(command('advance',50))).toMatchObject({draw:5,tick:1,received:2})
})

it.each([1,10,60])('AT03 %d s exact fixed-step counts under uneven segments',seconds=>{
  for(const pattern of [[50],[17,233,19,409],[seconds*3000]]){
    const {send,command,state}=harness()
    for(let i=0,units=0;units<seconds*3000;i++){
      units=Math.min(seconds*3000,units+pattern[i%pattern.length])
      send(command('advance',units))
      expect(state().tick).toBe(Math.floor(units/50))
    }
    expect(state().tick).toBe(seconds*60)
  }
})

it('AT03 resolves equal deadlines in order before the step, screen input and redraw',()=>{
  const time=new ControlledTime(),clock=new PlayClock(0,dt,.35)
  const events:string[]=[]
  time.defer(50,()=>{events.push('first');drop()})
  const drop=time.defer(50,()=>events.push('cancelled'))
  time.defer(50,()=>events.push('third'))
  let tick=0,received=0
  const {api}=controlledSession(time,{
    clock,read:()=>({tick,received,draw:0}),cancel:()=>{},
    simulate:()=>{tick++;events.push('physics','sync');return false},
    paint:()=>{events.push('draw')}
  })
  const epoch=api.state().epoch
  api.send({op:'advance',epoch,tick,received,seq:1,units:150})
  events.push('down','up')
  received+=2
  api.send({op:'barrier',epoch,tick,received,seq:2,units:150})
  expect(events.slice(6)).toEqual(['first','third','physics','sync','draw','down','up','draw'])
})

it('AT03 pause adds no debt, disposed callbacks and commands cannot cross epochs',()=>{
  const {state,command,send,time,clock,cancel,close}=harness()
  const expired=vi.fn()
  time.defer(500,expired)
  const old=command('advance',50)
  clock.pause()
  expect(()=>send(old)).toThrow('CT_TIME')
  clock.resume(2000)
  expect(send(old)).toMatchObject({tick:1,units:50})
  send(command('dispose'))
  close()
  expect(cancel).toHaveBeenCalledOnce()
  expect(state).toThrow('CT_CLOSED')
  expect(()=>time.advance(1500,clock,()=>false,()=>{})).toThrow('CT_TIME')
  const next=harness()
  expect(()=>next.send(old)).toThrow('CT_COMMAND')
  next.send(next.command('advance',1500))
  expect(expired).not.toHaveBeenCalled()
})

it('AT02 closes a partially executed command without retrying a world step',()=>{
  const {state,command,send,time,cancel}=harness()
  time.defer(33,()=>{throw Error('timer fault')})
  const partial=command('advance',100)
  expect(()=>send(partial)).toThrow('timer fault')
  expect(()=>send(partial)).toThrow('CT_CLOSED')
  expect(state).toThrow('CT_CLOSED')
  expect(cancel).toHaveBeenCalledOnce()
})

it('AT03 stops a batched command at the last presentation draw and rejects further advances',()=>{
  const time=new ControlledTime(),clock=new PlayClock(0,dt,.35)
  const shown:number[]=[]
  let tick=0,draw=0
  const {api}=controlledSession(time,{
    clock,read:()=>({tick,draw,received:0}),cancel:()=>{},
    simulate:()=>++tick===3,
    paint:done=>{draw++;if(done)shown.push(time.units)}
  })
  const cmd={op:'advance' as const,epoch:api.state().epoch,seq:1,tick,units:3000,received:0}
  const final=api.send(cmd)
  expect(final).toMatchObject({tick:3,units:1200,draw:24,finished:true})
  expect(()=>api.send({...cmd,tick,seq:2})).toThrow('CT_TIME')
  expect(api.state()).toEqual(final)
  expect(shown).toEqual([1200])
})

// Wall time is a diagnostic. Compare every other witness at the corresponding world tick.
function witness(sim:Sim){
  const {time:_,...frame}=sim.snapshot(sim.hold.events)
  return {...frame,detail:sim.hold.detail,waypoints:sim.items.map(o=>o.waypoint)}
}

async function replay(level:Level,pattern:number[],exercise:(sim:Sim,go:(tick:number)=>Promise<void>)=>Promise<void>,wait=false){
  const sim=simulate(structuredClone(level)),time=new ControlledTime(),clock=new PlayClock(0,dt,.35)
  const frames=[witness(sim)],shown:number[]=[]
  function step(){
    sim.step()
    frames.push(witness(sim))
    return !!sim.hold.events
  }
  async function go(tick:number){
    if(wait)await new Promise(resolve=>setTimeout(resolve,3))
    for(let i=0;time.units<tick*50&&!time.finished;i++)
      time.advance(Math.min(tick*50,time.units+pattern[i%pattern.length]),clock,step,done=>{
        if(done)shown.push(time.units)
      })
  }
  try{
    await exercise(sim,go)
    expect(shown).toEqual([(sim.tick+21)*50])
    expect(sim.hold.events).toBe(1)
    return frames
  }finally{sim.dispose()}
}
async function threeRuns(level:Level,exercise:Parameters<typeof replay>[2]){
  const baseline=await replay(level,[50],exercise)
  for(const [pattern,wait] of [[[150,350,650],false],[[13,47,190],true]] as [number[],boolean][]){
    const actual=await replay(level,pattern,exercise,wait)
    expect(actual.length).toBe(baseline.length)
    for(let i=0;i<baseline.length;i++)expect(actual[i],'tick '+i).toStrictEqual(baseline[i])
  }
}

it.each([42,43,44].flatMap(seed=>[0,1].map(first=>({seed,first}))))(
  'AT04 identical motion, one elimination each, first success at 46, seed $seed first $first',async({seed,first})=>{
    await threeRuns({...bees,seed},async(sim,go)=>{
      const targets=sim.items.filter(o=>o.click?.action==='eliminate')
      const a=targets[first],b=targets[1-first]
      await go(12)
      expect(sim.click(a)).toBe(true)
      expect(sim.click(a)).toBe(false)
      expect(targets.filter(o=>o.alive)).toEqual([b])
      await go(45)
      expect(sim.hold.events).toBe(0)
      expect(sim.click(b)).toBe(true)
      expect(targets.filter(o=>o.alive)).toHaveLength(0)
      expect(sim.hold.events).toBe(0)
      await go(46)
      expect(sim.hold.events).toBe(1)
      await go(90)
      expect(sim.tick).toBe(46)
    })
  })

it('AT04 released HOLD interrupted at 18 needs 30 new consecutive steps and only wins once',async()=>{
  await threeRuns(lab as Level,async(sim,go)=>{
    const orb=sim.items[1]
    await go(120)
    expect(sim.grab(orb)).toBe(true)
    sim.move(orb,[2.8,1,0])
    sim.release(orb)
    await go(138)
    expect(sim.hold.elapsed).toBe(18)
    expect(sim.grab(orb)).toBe(true)
    sim.release(orb)
    expect(sim.hold.elapsed).toBe(0)
    await go(167)
    expect(sim.hold.elapsed).toBe(29)
    expect(sim.hold.events).toBe(0)
    await go(168)
    expect(sim.hold.events).toBe(1)
    await go(169)
    await go(198)
    expect(sim.tick).toBe(168)
  })
})

it.each([30,60,120])('AT09 %d Hz live clock matches CT by physical tick with the original startup cap',hz=>{
  const realtime=simulate(structuredClone(bees)),fixed=simulate(structuredClone(bees))
  const live=new PlayClock(0,dt,.35),ct=new PlayClock(0,dt,.35),time=new ControlledTime()
  function step(){
    realtime.step()
    time.advance(realtime.tick*50,ct,()=>{fixed.step();return false},()=>{})
    expect(witness(realtime),'tick '+realtime.tick).toStrictEqual(witness(fixed))
    return false
  }
  try{
    live.advance(500,step)
    expect(realtime.tick).toBe(9)
    for(let i=1;i<=hz;i++)live.advance(500+i*1000/hz,step)
    expect(realtime.tick).toBe(69)
    live.pause()
    live.advance(3500,step)
    live.resume(3500)
    expect(realtime.tick).toBe(69)
    for(const [now,total] of [[3501,69],[3534,71],[4040,80],[4540,89],[4546,89],[4550,90]]) {
      live.advance(now,step)
      expect(realtime.tick,'at '+now).toBe(total)
    }
  }finally{
    realtime.dispose()
    fixed.dispose()
  }
})
