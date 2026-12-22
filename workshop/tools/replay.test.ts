import {describe,expect,it,vi} from 'vitest'
import {motionSample} from './replay-browser'
import {assess,options,plan,requireInteraction} from './replay-core'
import level from '../contracts/examples/level.json'
import solution from '../contracts/examples/solution.json'
import acceptance from '../contracts/examples/acceptance.json'
import type {Level} from '../engine/types'

it('starts direct drags promptly without skipping points, shortening the path or changing a carry',()=>{
  let time=110 // driver receipt latency, in ms
  const fractions=Array.from({length:10},(_,i)=>{
    const s=motionSample(i+1,620,time,true)
    time+=s.wait
    return s.fraction
  })
  expect(fractions[0]*59).toBeGreaterThan(8)
  expect(fractions.every((f,i)=>f>(fractions[i-1]??0))).toBe(true)
  expect(fractions.at(-1)).toBe(1)
  expect(time).toBe(620)
  expect(motionSample(1,620,110,false)).toEqual({fraction:.1,wait:62})
})

describe('replay CLI and trial selection',()=>{
  const args=['--id',level.id,'--revision','1','--seed','0','--mode','both','--timeout-ms','50']
  const opts=options(args),sel=opts.selections[0]
  it('uses original document references before applying a seed and timeout cap',()=>{
    const data=plan(sel,opts,level as Level,solution,acceptance)
    expect(data.level.seed).toBe(0)
    expect(data.documents.solution).toMatchObject({seed:0})
    expect(data.documents.acceptance).toMatchObject({seed:0})
    expect(data.trials.map(t=>t.timeoutMs)).toEqual([50,50])
    expect(opts.modes).toEqual(['mouse','touch'])
    expect(level.seed).toBe(42)
    expect(()=>plan(sel,opts,level as Level,{...solution,seed:0},acceptance)).toThrow('/seed')
    expect(()=>plan({...sel,id:'other'},opts,level as Level,solution,acceptance)).toThrow('/id')
    expect(()=>plan({...sel,revision:2},opts,level as Level,solution,acceptance)).toThrow('/revision')
  })
  it('refuses non-author documents and permits solution only',()=>{
    const foreign={...acceptance,cases:[{...acceptance.cases[0],source:'independent'}]}
    expect(()=>plan(sel,opts,level as Level,solution,foreign)).toThrow('/cases/0/source')
    expect(plan(sel,{...opts,kind:'solution'},level as Level,solution).trials).toHaveLength(1)
  })
  it('rejects invalid arguments before reading files',()=>{
    for(const bad of [['--id','../x','--revision','1'],['1','--all'],['--revision','0','--id','x'],
      ['--seed','4294967296'],['--seed','-1'],['--mode','desktop'],['--timeout-ms','0'],['--case','qa']])
      expect(()=>options(bad)).toThrow()
  })
  it('does not infer a historical run from missing or numeric author input',()=>{
    vi.stubGlobal('__AUTHOR_KIT__',true)
    vi.stubEnv('LEVELS',undefined)
    try{
      expect(()=>options([])).toThrow('E_EMPTY')
      expect(()=>options(['1'])).toThrow('E_EMPTY')
      const chosen=options(['--id','item','--revision','1'])
      expect(chosen.legacy).toBe(false)
      expect(chosen.selections).toEqual([{id:'item',revision:1}])
      expect(chosen.levels.replaceAll('\\','/')).toMatch(/\/data\/levels$/)
    }finally{
      vi.unstubAllEnvs()
      vi.unstubAllGlobals()
    }
  })
  it('preserves legacy lab revisions separately from named runs',()=>{
    expect(options([]).selections).toEqual([{id:'lab',revision:1},{id:'lab',revision:2}])
    expect(options(['1']).legacy).toBe(true)
    expect(opts.legacy).toBe(false)
  })
})

describe('per-tick event counts and typed raw values',()=>{
  const frames=[{tick:0,events:0},{tick:1,events:1,inZone:2,
    objects:[{id:'a.1',on:false,position:[.5,0,0]}]}]
  const raw={'objects/a.1/position/0':.75,'objects/a.1/on':false,inZone:2}
  const expected={raw,tolerance:.25,settlements:1}
  it('accepts the tolerance boundary and reports the actual value and first event',()=>{
    expect(assess(frames,expected)).toEqual({actual:{raw:{...raw,'objects/a.1/position/0':.5},
      settlements:1,firstSettlementTick:1,tick:1},failures:[]})
  })
  it('does not coerce booleans, ignore missing fields, or hide extra events',()=>{
    const checked=assess([...frames,{...frames[1],tick:2}],{...expected,
      raw:{'objects/a.1/on':0,'objects/a.1/position/0':.751,missing:false,'constructor/length':1}})
    expect(checked.failures).toHaveLength(5)
    expect(checked.failures[0]).toContain('/expected/raw/objects~1a.1~1on')
    expect(checked.actual.firstSettlementTick).toBe(1)
    expect(checked.actual.settlements).toBe(2)
  })
  it('rejects missing, gapped and malformed traces',()=>{
    for(const broken of [[],frames.slice(1),[{tick:0}], [{tick:0,events:-1}], [frames[0],{tick:4,events:0}]])
      expect(()=>assess(broken,expected)).toThrow('E_TRACE')
  })
  it('requires a matching hit and an accepted interaction by first settlement for a solution',()=>{
    const samples=[{type:'pointerdown',hitId:'a.1',tick:1}]
    const actions=[{type:'toggle',id:'a.1'}]
    const trace=[{tick:0},{tick:1},{tick:2,inputs:actions}]
    expect(()=>requireInteraction(trace,samples,2)).not.toThrow()
    expect(()=>requireInteraction(trace,samples,1)).toThrow('E_INTERACTION')
    expect(()=>requireInteraction(trace,[],2)).toThrow('E_INTERACTION')
    expect(()=>requireInteraction(trace,[{...samples[0],hitId:'front'}],2)).toThrow('E_INTERACTION')
    expect(()=>requireInteraction([{tick:2,inputs:[{type:'reset',id:'a.1'}]}],samples,2)).toThrow('E_INTERACTION')
  })
})
