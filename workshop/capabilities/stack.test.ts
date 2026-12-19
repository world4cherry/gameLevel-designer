import {beforeAll,expect,it} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import {simulate} from '../engine/world'
import type {RuleObject,SupportContact} from '../engine/types'
import {RuleEngine} from './rules'
import {freeTower,tower} from './stack.fixture'
import {inspectStack} from './stack'

beforeAll(async()=>{await R.init()})

it('scores ground to three dynamic bodies from live solver contacts after 60 continuous steps',()=>{
  const sim=simulate(tower())
  try {
    for(let n=0;n<240 && !sim.hold.events;n++) {
      const before=sim.hold.elapsed
      sim.step()
      if(sim.hold.events) expect(before).toBe(59)
    }
    expect(sim.hold.events).toBe(1)
    expect(sim.hold.elapsed).toBe(60)
    expect(sim.items.slice(1).every(o=>o.body.isDynamic())).toBe(true)
  } finally {sim.dispose()}
})

it('preserves support across sleeping steps but rejects stale pairs after removal',()=>{
  const level=tower()
  if(level.winCondition.type!=='hold') throw Error('expected hold')
  level.winCondition.seconds=10
  const sim=simulate(level)
  try {
    for(let n=0;n<360;n++) sim.step()
    expect(sim.items[3].body.isSleeping()).toBe(true)
    expect(sim.hold.elapsed).toBeGreaterThan(180)
    sim.world.removeRigidBody(sim.items[1].body)
    sim.step()
    expect(sim.hold.elapsed).toBe(0)
    expect(sim.hold.events).toBe(0)
  } finally {sim.dispose()}
})

function setup(free=false){
  const level=free?freeTower():tower()
  const objects=level.objects.map((o):RuleObject=>({
    id:o.id,position:o.position,rotation:[0,0,0],velocity:[0,0,0],angularVelocity:[0,0,0],
    mass:1,worldCom:o.position,
    enabled:true,dragging:false,resetting:false,alive:true,on:false,locked:false,zones:[],
    colliders:[{shape:'box',size:o.size??[1,1,1],position:o.position,orientation:[0,0,0,1],enabled:true,present:true}]
  }))
  const contacts:SupportContact[]=[
    {from:'base',to:'a',fromPart:0,toPart:0,gap:0,normal:[0,1,0]},
    {from:'b',to:'a',fromPart:0,toPart:0,gap:0,normal:[0,-1,0]},
    {from:'b',to:'c',fromPart:0,toPart:0,gap:0,normal:[0,1,0]}
  ]
  const rule=new RuleEngine(level)
  return {rule,objects,contacts}
}

it('I27 accepts a settled tower with a different cube face down after 60 live steps',()=>{
  const level=freeTower()
  const sim=simulate(level)
  try{
    const s=Math.SQRT1_2
    sim.items[2].body.setRotation({x:s,y:0,z:0,w:s},true)
    for(let i=0;i<300 && !sim.hold.events;i++){
      const before=sim.hold.elapsed
      sim.step()
      if(sim.hold.events) expect(before).toBe(59)
    }
    expect(sim.hold.events).toBe(1)
    expect(sim.hold.elapsed).toBe(60)
    expect(Math.abs(sim.items[2].body.rotation().x)).toBeCloseTo(s,2)
  }finally{sim.dispose()}
})

it('I27 weighs the whole load above each contact instead of checking pairs independently',()=>{
  const {objects,rule,contacts}=setup(true)
  objects[2].position[0]=.4
  objects[3].position[0]=.8
  // Each pair has 60% overlap, but the combined load on block a is at .6.
  rule.step(objects,contacts)
  expect(rule.elapsed).toBe(0)
  const detail=rule.detail?.children?.[0].children?.[0]
  expect(detail?.reason).toContain('组合重心')
  expect(detail?.actual).toMatchObject({unsupported:{from:'a',to:'b',loadXZ:[expect.closeTo(.6),0]}})
  objects[2].mass=9
  const report=inspectStack(objects[0],objects.slice(1),contacts,true)
  expect(report.links[1].loadXZ?.[0]).toBeCloseTo(.44)
  for(let n=0;n<59;n++) rule.step(objects,contacts)
  expect(rule.elapsed).toBe(59)
  objects[3].mass=9
  expect(rule.step(objects,contacts)).toBe(0)
  expect(rule.elapsed).toBe(0)
})

it('I27 distinguishes the top face projection from the center slice at small solver tilts',()=>{
  const {objects,rule,contacts}=setup(true)
  objects[3].position[0]=.498
  rule.step(objects,contacts)
  expect(rule.elapsed).toBe(1)
  // The right edge of the middle block's top face moves left by about .0044 m.
  const angle=Math.PI/360
  objects[2].colliders![0].orientation=[0,0,Math.sin(angle/2),Math.cos(angle/2)]
  rule.step(objects,contacts)
  expect(rule.elapsed).toBe(0)
  objects[2].colliders![0].orientation=[0,0,-Math.sin(angle/2),Math.cos(angle/2)]
  rule.step(objects,contacts)
  expect(rule.elapsed).toBe(1)
})

it.each<[string,(s:ReturnType<typeof setup>)=>void]>([
  ['floating despite contacts',s=>s.objects[3].position[1]+=.03],
  ['tilted by 5 degrees',s=>s.objects[2].colliders![0].orientation=[0,0,Math.sin(Math.PI/72),Math.cos(Math.PI/72)]],
  ['zero mass',s=>s.objects[2].mass=0],
  ['missing mass',s=>s.objects[3].mass=null],
  ['missing COM',s=>s.objects[1].worldCom=null],
  ['nonfinite COM',s=>s.objects[2].worldCom=[NaN,0,0]],
  ['COM beyond the edge of the upper face',s=>s.objects[3].worldCom=[0,2.5,.5001]],
  ['30% overlap',s=>s.objects[3].position[2]=-.7],
  ['COM outside a rotated support despite a valid AABB',s=>{
    s.objects[2].colliders![0].orientation=[0,Math.sin(Math.PI/8),0,Math.cos(Math.PI/8)]
    s.objects[3].position[0]=.37
    s.objects[3].position[2]=.37
  }]
])('I27 breaks free stack hold on %s',(_,change)=>{
  const s=setup(true)
  s.objects[1].colliders![0].orientation=[1,0,0,0]
  s.rule.step(s.objects,s.contacts)
  expect(s.rule.elapsed).toBe(1)
  change(s)
  s.rule.step(s.objects,s.contacts)
  expect(s.rule.elapsed).toBe(0)
})

it('uses inclusive contact thresholds, handles reversed pairs, label order and one-shot HOLD',()=>{
  const {rule,objects,contacts}=setup()
  objects[3].position[0]=.75
  contacts[1].normal=[Math.sqrt(.19),-.9,0]
  contacts[1].gap=-.02
  contacts[2].gap=.02
  objects.reverse()
  for(let i=1;i<60;i++){
    expect(rule.step(objects,contacts)).toBe(0)
    expect(rule.elapsed).toBe(i)
  }
  rule.recheck(objects,contacts)
  expect(rule.elapsed).toBe(59)
  expect(rule.step(objects,contacts)).toBe(1)
  expect(rule.step(objects,contacts)).toBe(0)
})

it.each<[string,(s:ReturnType<typeof setup>)=>void]>([
  ['side wall',s=>s.contacts[0].normal=[1,0,0]],
  ['normal .899',s=>s.contacts[0].normal=[Math.sqrt(1-.899**2),.899,0]],
  ['opposite normal',s=>s.contacts[2].normal=[0,-1,0]],
  ['gap +.0201h',s=>s.contacts[1].gap=.0201],
  ['penetration -.0201h',s=>s.contacts[1].gap=-.0201],
  ['duplicate contacts',s=>s.contacts[0]=s.contacts[1]],
  ['incorrect collider',s=>s.contacts[0].toPart=1],
  ['missing floor',s=>s.contacts.shift()],
  ['hand support',s=>s.objects[3].dragging=true],
  ['locked block',s=>s.objects[2].locked=true],
  ['fallen block',s=>s.objects[2].colliders![0].orientation=[1,0,0,0]],
  ['incomplete collider',s=>s.objects[2].colliders![0].position=null],
  ['floating with stale contacts',s=>s.objects[3].position[1]=2.6],
  ['flat',s=>s.objects.slice(1).forEach(o=>o.position[1]=.5)],
  ['24.99 percent overlap',s=>s.objects[3].position[0]=.7501],
  ['rotated corner with misleading AABB',s=>{
    s.objects[3].position[0]=.8
    s.objects[3].colliders![0].orientation=[0,Math.sin(Math.PI/8),0,Math.cos(Math.PI/8)]
  }]
])('resets a 59-step stack timer on %s',(_,breakSupport)=>{
  const s=setup()
  for(let i=0;i<59;i++)s.rule.step(s.objects,s.contacts)
  expect(s.rule.elapsed).toBe(59)
  breakSupport(s)
  expect(s.rule.step(s.objects,s.contacts)).toBe(0)
  expect(s.rule.elapsed).toBe(0)
})

it('cannot advance from missing data and cannot retain a timer after support breaks between steps',()=>{
  const {rule,objects,contacts}=setup()
  rule.step(objects,contacts)
  rule.recheck(objects,[])
  expect(rule.elapsed).toBe(0)
  expect(rule.step(objects)).toBe(0)
  expect(rule.detail?.type).toBe('invalid')
})
