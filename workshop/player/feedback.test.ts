import R from '@dimforge/rapier3d-compat'
import {Vector3} from 'three'
import {afterEach,beforeAll,expect,it} from 'vitest'
import {simulate,type Level,type Sim,type Spec,type Zone} from '../engine/world'
import type {Condition} from '../engine/types'
import {placementGoals} from './placement'
import {playerFeedback} from './feedback'
import sample from '../contracts/examples/level.json'

const sessions:Sim[]=[]
beforeAll(async()=>{await R.init()})
afterEach(()=>{for(const sim of sessions.splice(0))sim.dispose()})

const box=(id:string,z:number,tags=[id]):Spec=>({
  id,tags,position:[0,1,z],size:[.4,.4,.4],prefab:'box@1',
  physics:{type:'kinematic'},behaviors:[{type:'drag',plane:'XZ'}]
})
const zone=(id:string,x:number):Zone=>({id,shape:'box',center:[x,1,0],size:[1,1,6]})
const inside=(tag:string,zone:string,value=1):Condition=>({type:'countInZone',zone,tag,op:'==',value})
const on=(target:string):Condition=>({type:'compare',target,property:'on',op:'==',value:true})
const all=(...children:Condition[]):Condition=>({type:'all',children})
const hold=(child:Condition):Condition=>({type:'hold',seconds:.05,child})
const toggle=(id:string,z:number):Spec=>({...box(id,z),behaviors:[{type:'click',action:'toggle'}]})
it('rail guidance keeps the same progress and cannot override a win',()=>{
  const {read,sim,drag}=start([box('a',0)],hold(inside('a','z')),[zone('z',2)])
  expect(read({rail:true,railNotice:'blocked'})).toEqual({hint:'0 / 1　前方受阻，试试其他滑块',progress:0})
  expect(read({rail:true,railNotice:'end'}).hint).toContain('轨道尽头')
  expect(read({rail:true}).hint).not.toContain('轨道尽头')
  sim.release(drag(0,2))
  for(let i=0;i<6;i++)sim.step()
  expect(read({rail:true,railNotice:'end'})).toEqual({hint:'目标达成！',progress:1})
})

function start(objects:Spec[],winCondition:Condition,zones:Zone[]=[]){
  const level:Level={...sample as Level,scene:{template:'studio@1',gravity:[0,0,0],task:'测试'},objects,winCondition,zones}
  const goals=placementGoals(level)
  const sim=simulate(level)
  sessions.push(sim)
  const read=(input:Partial<Parameters<typeof playerFeedback>[2]>={})=>playerFeedback(goals,sim,{
    collection:true,rail:sim.items.some(o=>!!o.drag?.rail),gesture:'idle',guide:null,missed:false,...input})
  function drag(i:number,x:number){
    const o=sim.items[i]
    expect(sim.grab(o)).toBe(true)
    sim.move(o,[x,1,o.s.position[2]])
    sim.step()
    return o
  }
  return {sim,read,drag}
}

it.each([false,true])('uses every zone, deduplicates overlapping labels and retracts credit on the first draw, reversed=%s',reverse=>{
  const rules=[inside('a','left'),inside('alias','overlap'),inside('a','left'),inside('b','right')]
  const zones=[zone('left',-2),zone('overlap',-2.4),zone('right',2)]
  if(reverse){rules.reverse();zones.reverse()}
  const {sim,read,drag}=start([box('a',-1,['a','alias']),box('b',1)],hold(all(...rules)),zones)
  expect(read()).toEqual({hint:'已入区　0 / 2',progress:0})
  sim.release(drag(0,2))
  expect(read().hint).toMatch(/0 \/ 2.*核对区域/)
  sim.release(drag(0,-1.5))
  expect(read().progress).toBe(0)
  sim.release(drag(1,2))
  expect(read().progress).toBe(.5)
  const a=drag(0,-2)
  expect(read().hint).toMatch(/2 \/ 2.*请松手/)
  expect(sim.hold.elapsed).toBe(0)
  sim.release(a,true)
  expect(read().progress).toBe(.5)
  sim.release(drag(0,-2))
  expect(read().hint).toContain('保持')
  expect(sim.hold.elapsed).toBe(0)
  sim.step();sim.step()
  expect(sim.hold.elapsed).toBe(2)
  expect(sim.grab(a)).toBe(true)
  expect(read().hint).toContain('请松手')
  sim.move(a,[0,1,-1])
  sim.step()
  expect(read().progress).toBe(.5)
  sim.release(a)
  expect(sim.hold.elapsed).toBe(0)
  sim.release(drag(0,-2))
  for(let i=1;i<=3;i++){
    sim.step()
    expect(sim.hold.events).toBe(Number(i===3))
    expect(read().hint).toContain(i===3?'达成':'保持')
  }
  sim.step()
  expect(sim.grab(a)).toBe(false)
  expect(sim.hold.events).toBe(1)
  expect(start([box('c',0)],inside('c','right'),zones).read().hint).toBe('已入区　0 / 1')
})

it('intersects obligations for each identity across multiple tags, anchors, and repeated switch predicates',()=>{
  const a=toggle('a',-1)
  const b=toggle('b',1)
  const {sim,read}=start([a,b],hold(all(on('a'),all(on('b'),on('a')),inside('a','here'),
    {type:'at',target:'a',position:a.position,tolerance:.01})),[zone('here',0)])
  for(const [i,p] of [[0,.5],[0,0],[1,.5],[0,1]]){
    expect(sim.click(sim.items[i])).toBe(true)
    expect(read().progress).toBe(p)
    expect(sim.hold.events).toBe(0)
  }
  sim.step();sim.step()
  expect(sim.hold.elapsed).toBe(2)
  sim.click(sim.items[1])
  expect(read().hint).not.toContain('保持')
  sim.click(sim.items[1])
  expect(read().hint).toContain('保持')
  expect(sim.hold.elapsed).toBe(0)
  sim.step();sim.step()
  expect(sim.hold.events).toBe(0)
  sim.step()
  expect(sim.hold.events).toBe(1)
})

it('never invents a ratio from alternative or excluded branches and inactive nested timers',()=>{
  const any:Condition={type:'any',children:[on('a'),on('b')]}
  const {sim,read}=start([toggle('a',-1),toggle('b',1)],all(hold(any),{type:'not',child:on('b')}))
  expect(read()).toEqual({hint:'任选一个目标完成',progress:null})
  sim.click(sim.items[1])
  for(let i=0;i<4;i++)sim.step()
  expect(read()).toEqual({hint:'请避开禁止状态',progress:null})
  sim.click(sim.items[1])
  expect(read().hint).toContain('任选')
  sim.click(sim.items[0])
  expect(read().hint).toContain('保持')
  sim.step();sim.step();sim.step()
  expect(read().hint).toContain('达成')
})

it('does not label a partial group quota as per-object placement',()=>{
  const {sim,read,drag}=start([box('a',-1,['both']),box('b',1,['both'])],inside('both','goal'),[zone('goal',0)])
  expect(read()).toEqual({hint:'调整区内数量　当前 2',progress:null})
  sim.release(drag(0,2))
  expect(read().hint).toBe('等待确认')
  expect(sim.hold.events).toBe(0)
  sim.step()
  expect(read().hint).toBe('目标达成！')
})

it('only credits tagged eliminations and rejects a disabled live target',()=>{
  const clickable=(id:string,z:number):Spec=>({...box(id,z),behaviors:[{type:'click',action:'eliminate'}]})
  const {sim,read}=start([clickable('a',-1),clickable('b',1)],{type:'eliminated',tag:'b',op:'==',value:1})
  expect(sim.click(sim.items[0])).toBe(true)
  expect(sim.click(sim.items[0])).toBe(false)
  expect(read().hint).toBe('已点中　0 / 1')
  sim.items[1].body.setEnabled(false)
  sim.step()
  expect(read().progress).toBeNull()
  expect(read().hint).toContain('无效')
  expect(sim.click(sim.items[1])).toBe(false)
  sim.items[1].body.setEnabled(true)
  sim.step()
  expect(sim.click(sim.items[1])).toBe(true)
  expect(read().hint).toContain('1 / 1')
  expect(sim.hold.events).toBe(0)
  sim.step()
  expect(read().hint).toBe('已点中　1 / 1')
  expect(sim.hold.events).toBe(1)
})

it('recomputes rail counts on cancel, integer release and undo before another tick',()=>{
  const cart=box('cart',0)
  cart.physics.translations=[true,false,false]
  cart.behaviors=[{type:'drag',plane:'XZ',rail:[-2,2,1]}]
  const {sim,read,drag}=start([cart],hold(all(inside('cart','lane',0))),[zone('lane',0)])
  sim.release(drag(0,2),true)
  expect(read().hint).toBe('已移开 0 / 1　·　0 步')
  const a=drag(0,2)
  expect(read().hint).toBe('已移开 1 / 1　·　0 步　请松手')
  sim.release(a)
  expect(read().hint).toBe('已移开 1 / 1　·　1 步　保持清空…')
  sim.step();sim.step()
  expect(sim.undoRail()).toBe(true)
  expect(read().hint).toBe('已移开 0 / 1　·　0 步')
  expect(sim.undoRail()).toBe(false)
  sim.step()
  expect(sim.hold.events).toBe(0)
})

it('counts every required exit, including across repeated zones, and restarts without old progress',()=>{
  const create=()=>start([box('a',-1,['both']),box('b',1,['both'])],
    hold(all(inside('both','left',0),inside('both','right',0),inside('both','left',0))),
    [zone('left',0),zone('right',2)])
  const {sim,read,drag}=create()
  sim.release(drag(0,2))
  expect(read().progress).toBe(0)
  sim.release(drag(1,-2))
  expect(read().progress).toBe(.5)
  sim.release(drag(0,-2))
  expect(read().hint).toContain('保持清空')
  for(let i=0;i<3;i++)sim.step()
  expect(read().hint).toBe('目标达成！')
  const reset=create()
  expect(reset.read()).toEqual({hint:'已移开　0 / 2',progress:0})
  expect(reset.sim.hold.events).toBe(0)
})

it('uses preview only for display, never resetting or advancing the rule engine',()=>{
  const {sim}=start([toggle('a',0)],hold(on('a')))
  sim.click(sim.items[0])
  sim.step();sim.step()
  const before=sim.hold.detail
  const objects=sim.snapshot().objects
  expect(sim.hold.preview(objects)).toMatchObject({actual:2,ok:false})
  expect(sim.hold.preview([]).type).toBe('invalid')
  expect(sim.hold.preview(objects.concat(objects)).type).toBe('invalid')
  objects[0].on=false
  expect(sim.hold.preview(objects).actual).toBe(0)
  expect(sim.hold.elapsed).toBe(2)
  expect(sim.hold.detail).toBe(before)
  expect(sim.hold.events).toBe(0)
  sim.step()
  expect(sim.hold.events).toBe(1)
})

it('interrupts stability on a push and distinguishes the lift, movement, cancel and settling phases',()=>{
  const a=box('a',0)
  a.physics={type:'dynamic',mass:1,pushable:true}
  a.behaviors=[{type:'drag',plane:'XZ',gesture:'pushLift',canPush:true,maxPushForce:24}]
  const {sim,read}=start([a],hold(all(inside('a','pad'),{type:'still',tag:'a'})),[zone('pad',0)])
  const item=sim.items[0]
  sim.step()
  expect(read().hint).toContain('保持')
  expect(sim.grab(item)).toBe(true)
  expect(read({gesture:'carry'}).hint).toContain('已拿起')
  sim.release(item,true)
  expect(sim.beginPush(item,new Vector3(-.2,1,0))).toBe(true)
  sim.push(item,new Vector3(1,1,0))
  sim.step()
  expect(read({gesture:'push'}).hint).toContain('推动中')
  sim.release(item,true)
  expect(read().hint).toContain('等待物体停稳')
  expect(sim.hold.elapsed).toBe(0)
  for(let i=0;i<4;i++)sim.step()
  expect(sim.hold.events).toBe(0)
})

it('clearing a zone and eliminating the very same target credits it once during hold',()=>{
  const target:Spec={...box('a',0),behaviors:[{type:'click',action:'eliminate'}]}
  const {sim,read}=start([target],hold(all(inside('a','pad',0),
    {type:'eliminated',tag:'a',op:'==',value:1})),[zone('pad',0)])
  expect(read().progress).toBe(0)
  expect(sim.click(sim.items[0])).toBe(true)
  sim.step()
  expect(read().progress).toBe(1)
  expect(read().hint).toMatch(/1 \/ 1.*保持/)
  expect(sim.hold.events).toBe(0)
  for(let i=0;i<4;i++)sim.step()
  expect(sim.hold.events).toBe(1)
})
