import {expect,it} from 'vitest'
import {spawnSync} from 'node:child_process'
import {canonical,compare,checkCommands} from './ct-check.mjs'
import {processBudget} from '../tools/runs.ts'
import {matrix} from './ct-plan.mjs'
import {bounded} from '../tools/replay-deadline.ts'

it('covers original planned cases including every author negative',()=>{
  const cases=matrix().rows
  expect(cases.filter(x=>x.offset)).toHaveLength(3)
  expect(cases.filter(x=>x.test.kind==='solution'&&!x.offset)).toHaveLength(18)
  expect(cases.filter(x=>x.test.kind==='author').length).toBeGreaterThanOrEqual(20)
})
it('distinguishes a contact, RNG, camera or object mutation from presentation timing',()=>{
  const sample={frames:[{time:1,randomState:42,objects:[{id:'cup',alive:true}],contacts:[
    {from:'cup',to:'box',fromPart:0,toPart:0,normal:[1,0,0]}]}],draws:[{time:0,particles:4,projection:[0]}],input:[],presentation:{history:[]}}
  const a=canonical(sample)
  sample.draws[0].particles++
  sample.frames[0].time++
  expect(canonical(sample)).toEqual(a)
  for(const mutate of [b=>b.frames[0].contacts[0].normal[0]++,b=>b.frames[0].randomState++,
    b=>b.frames[0].objects[0].alive=false,b=>b.draws[0].projection[0]++]){
    const b=structuredClone(a)
    mutate(b)
    expect(()=>compare(a,b)).toThrow('E_CT_DIFF')
  }
})
it('rejects a missing or cross-session receipt',()=>{
  const initial={epoch:'a',seq:0,received:0,draw:3,tick:0,units:0,finished:false}
  const last={...initial,draw:4,seq:1,tick:1,units:50}
  const t={initial,last,frames:[0,1].map(tick=>({tick,randomState:42,units:tick*50})),tick:1,input:[],dispatch:[],
    draws:[0,0,0,1].map(tick=>({tick,units:tick*50,received:0})),commands:[{...last,op:'advance'}]}
  checkCommands(t)
  t.commands[0].epoch='b'
  expect(()=>checkCommands(t)).toThrow()
  t.commands=[]
  expect(()=>checkCommands(t)).toThrow()
})
it('quarantines late replies even during event loop starvation',async()=>{
  let stopped=false
  const late=bounded(Promise.resolve('late'),performance.now()-1,'E_TIMEOUT',()=>{stopped=true})
  await expect(late).rejects.toThrow('E_TIMEOUT')
  expect(stopped).toBe(true)
})
it('terminates a stranded worker without accepting a partial result',()=>{
  const one=['--id','L03','--revision','6','--case','solution','--mode']
  expect(processBudget([...one,'both'])).toBeGreaterThan(processBudget([...one,'touch']))
  const worker=spawnSync(process.execPath,['-e','setInterval(()=>{},1000)'],{timeout:250,killSignal:'SIGKILL'})
  expect(worker.error?.code).toBe('ETIMEDOUT')
  expect(worker.status).not.toBe(0)
})
