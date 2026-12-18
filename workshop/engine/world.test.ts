import R from '@dimforge/rapier3d-compat'
import {afterEach,beforeAll,expect,it} from 'vitest'
import {simulate,type Sim,type Level,type Spec} from './world'
import lab from '../../production/levels/lab/1/level.json'

beforeAll(async()=>{await R.init()})
const runs:Sim[] = []
afterEach(()=>{for(const s of runs.splice(0)) s.dispose()})

function start(level:Level) {
  const s=simulate(level)
  runs.push(s)
  return s
}
function cycle(sim:Sim,n:number) {
  for(let i=0;i<n;i++) sim.step()
}
function fixture(object:Partial<Spec>={},winCondition:Level['winCondition']={type:'at',target:'tool',position:[3,3,3],tolerance:.01}):Level {
  return {
    schemaVersion:1,id:'fixture',revision:1,seed:42,
    scene:{template:'studio@1',gravity:[0,0,0]},
    objects:[{id:'tool',position:[0,1,0],prefab:'box@1',physics:{type:'dynamic'},...object}],
    zones:[],winCondition,onWin:[{type:'showSuccess'}]
  }
}

it('uses the current physical shape, not the visible mesh or center, and gates on release',()=>{
  const level=structuredClone(lab) as Level
  level.objects[1].physics.collider={shape:'box',size:[2,1,1]}
  const s=start(level),o=s.items[1]
  cycle(s,90)
  expect(o.radius).toBe(.6)
  expect(s.snapshot().objects[1].collider.shape).toBe('box')
  expect(s.grab(o)).toBe(true)
  s.move(o,[2,0,0])
  s.step()
  expect(s.count).toBe(1)
  s.move(o,[2.25,0,0])
  cycle(s,35)
  expect(s.count).toBe(0)
  expect(s.hold.elapsed).toBe(0)
  s.release(o)
  cycle(s,29)
  expect(s.hold.events).toBe(0)
  s.step()
  expect(s.hold.events).toBe(1)
  const tick=s.tick
  expect(s.grab(o)).toBe(false)
  cycle(s,5)
  expect(s.tick).toBe(tick)
})

it('exposes the solver contact point, gap and consistently oriented normal, excluding sensors',()=>{
  const sim=start(structuredClone(lab) as Level)
  cycle(sim,190)
  const [first]=sim.contacts()
  expect([first.from,first.to]).toEqual(['floor','orb'])
  expect(first.normal[1]).toBeGreaterThan(.99)
  expect(Math.abs(first.gap)).toBeLessThan(.01)
  expect(first.point[1]).toBeCloseTo(0,2)
  expect(sim.snapshot().objects[1].position[1]).toBeCloseTo(.6,2)
  expect(sim.contacts().some(c=>c.from==='pad'||c.to==='pad')).toBe(false)
})

it('reads body parameters and independent axis restrictions from the level',()=>{
  const sim=start(fixture({physics:{type:'dynamic',translations:[false,true,true],rotations:[false,true,false],
    mass:3,friction:.27,restitution:.42,damping:.8}}))
  const {body,collider}=sim.items[0]
  expect(body.mass()).toBeCloseTo(3)
  expect(collider.friction()).toBeCloseTo(.27)
  expect(collider.restitution()).toBeCloseTo(.42)
  expect(body.angularDamping()).toBeCloseTo(.8)
  expect(body.linearDamping()).toBeCloseTo(.8)
  body.applyImpulse({x:3,y:0,z:3},true)
  body.applyTorqueImpulse({x:1,y:1,z:1},true)
  sim.step()
  const {velocity,angularVelocity}=sim.snapshot().objects[0]
  expect(velocity[0]).toBe(0)
  expect(velocity[2]).toBeGreaterThan(0)
  expect(angularVelocity[0]).toBe(0)
  expect(angularVelocity[2]).toBe(0)
  expect(angularVelocity[1]).toBeGreaterThan(0)
})

it('restores the pre-grab pose on cancellation and snaps the last input before the next step',()=>{
  const sim=start(fixture({prefab:'book@1',rotation:[0,179,0],behaviors:[
    {type:'drag',plane:'XZ',lift:1},{type:'snap',position:[2,2,0],rotation:[0,0,0],radius:.2,lock:true}
  ]}))
  const o=sim.items[0]
  expect(o.size).toEqual([1,.2,1.4])
  expect(sim.snapshot().objects[0].rotation[1]).toBeCloseTo(179)
  sim.grab(o)
  sim.move(o,[2,1,0])
  sim.step()
  expect(o.body.translation().y).toBeCloseTo(2)
  sim.release(o,true)
  sim.step()
  expect(o.locked).toBe(false)
  expect(sim.snapshot().objects[0].position).toEqual([0,1,0])
  sim.grab(o)
  sim.move(o,[1.85,1,0])
  sim.release(o)
  sim.step()
  expect(o.locked).toBe(true)
  expect(o.body.isFixed()).toBe(true)
  expect(sim.snapshot().objects[0].position).toEqual([2,2,0])
  expect(sim.snapshot().objects[0].rotation[1]).toBeCloseTo(0)
  expect(sim.grab(o)).toBe(false)
})

it('drops a lifted body under gravity if outside snap radius',()=>{
  const level=fixture({behaviors:[{type:'drag',plane:'XZ',lift:1},{type:'snap',position:[3,2,0],radius:.1,lock:true}]})
  level.scene.gravity[1]=-9.81
  const s=start(level),o=s.items[0]
  s.grab(o)
  s.step()
  s.release(o)
  s.step()
  expect(o.body.isDynamic()).toBe(true)
  expect(o.body.linvel().y).toBeLessThan(0)
  cycle(s,120)
  expect(o.body.translation().y).toBeCloseTo(.5,2)
})

it('resets escaped objects before sampling and never counts escape as elimination',()=>{
  const s=start(structuredClone(lab) as Level),o=s.items[1]
  s.grab(o)
  s.move(o,[5,0,0])
  s.step()
  expect(o.dragging).toBe(false)
  expect(o.alive).toBe(true)
  expect(o.resetting).toBe(true)
  expect(s.hold.elapsed).toBe(0)
  expect(s.snapshot().objects[1].position).toEqual(o.s.position)
  expect(s.snapshot().objects[1].escapePosition?.[0]).toBeCloseTo(5)
  s.step()
  expect(o.resetting).toBe(false)
  expect(s.snapshot().objects[1].escapePosition).toBeNull()
  expect(s.grab(o)).toBe(true)
})

it.each(['disabled','removed'])('cannot clear when a target is %s',mode=>{
  const s=start(structuredClone(lab) as Level),o=s.items[1]
  s.grab(o)
  s.move(o,[3,1,0])
  s.release(o)
  cycle(s,20)
  expect(s.hold.elapsed).toBe(20)
  if(mode==='removed') s.world.removeRigidBody(o.body)
  else o.body.setEnabled(false)
  cycle(s,31)
  expect(s.hold.elapsed).toBe(0)
  expect(s.hold.events).toBe(0)
})

it('advances deterministic kinematic motion and freezes an eliminated object after its first hit',()=>{
  const level=fixture({physics:{type:'kinematic'},tags:['moving'],behaviors:[
    {type:'wander',min:[-2,1,-2],max:[2,1,2],speed:2},{type:'click',action:'eliminate'}
  ]},{type:'eliminated',tag:'moving',op:'==',value:1})
  const a=start(level),b=start(level),c=start({...level,seed:43})
  const trajectory=(s:Sim)=>Array.from({length:90},()=>{
    s.step()
    return s.snapshot().objects[0].position
  })
  const path=trajectory(a)
  expect(trajectory(b)).toEqual(path)
  expect(trajectory(c)).not.toEqual(path)
  expect(path[0]).not.toEqual(path[60])
  expect(path.every(([x,y,z])=>Math.abs(x)<=2 && y===1 && Math.abs(z)<=2)).toBe(true)
  const o=a.items[0]
  expect(a.click(o)).toBe(true)
  expect(a.click(o)).toBe(false)
  a.step()
  expect(a.hold.events).toBe(1)
  expect(o.alive).toBe(false)
  expect(o.body.isEnabled()).toBe(false)
})

it('uses actual switch state, locks input on win and disposes idempotently',()=>{
  const sim=start(fixture({physics:{type:'fixed'},behaviors:[{type:'click',action:'toggle',initial:true}]},
    {type:'compare',target:'tool',property:'on',op:'==',value:false}))
  const o=sim.items[0]
  expect(o.on).toBe(true)
  sim.click(o)
  sim.click(o)
  sim.step()
  expect(sim.hold.events).toBe(0)
  sim.click(o)
  sim.step()
  expect(sim.hold.events).toBe(1)
  expect(sim.click(o)).toBe(false)
  expect(o.on).toBe(false)
  sim.dispose()
  sim.dispose()
  expect(sim.click(o)).toBe(false)
})

it('handles a release outside the world before physics consumes its last move',()=>{
  const s=start(structuredClone(lab) as Level),o=s.items[1]
  s.grab(o)
  s.move(o,[4.1,0,0])
  s.release(o)
  expect(s.grab(o)).toBe(false)
  s.step()
  expect(o.resetting).toBe(true)
  expect(s.snapshot().objects[1].escapePosition?.[0]).toBeCloseTo(4.1)
  expect(o.body.isDynamic()).toBe(true)
  expect(s.hold.elapsed).toBe(0)
})

it.each([[10,1],[10.1,0],[350,1],[349.9,0]])('compares raw Rapier yaw %s° against 10° tolerance',(yaw,events)=>{
  const sim=start(fixture({rotation:[0,yaw,0]},{type:'angle',target:'tool',axis:'y',value:0,tolerance:10}))
  sim.step()
  expect(sim.hold.events).toBe(events)
})

function compound():Level {
  const level=structuredClone(lab) as Level
  level.objects[1].physics.mass=4
  level.objects[1].physics.parts=[
    {shape:'box',size:[.5,.5,.5],offset:[.75,0,0]},
    {shape:'ball',size:[.5,.5,.5],offset:[-.75,0,0]}
  ]
  return level
}

it('keeps mass per object and records each part in contacts and raw observations',()=>{
  const s=start(compound()),o=s.items[1]
  expect(o.body.mass()).toBeCloseTo(4)
  expect(o.body.numColliders()).toBe(2)
  expect(o.collider).toBe(o.colliders[0])
  cycle(s,180)
  const {objects,contacts}=s.snapshot()
  expect(objects[1].mass).toBeCloseTo(4)
  expect(objects[1].colliders).toMatchObject([
    {index:0,shape:'box',size:[.5,.5,.5],offset:[.75,0,0]},
    {index:1,shape:'ball',size:[.5,.5,.5],offset:[-.75,0,0]}
  ])
  expect(new Set(contacts.filter(c=>c.from==='floor'&&c.to==='orb').map(c=>c.toPart))).toEqual(new Set([0,1]))
})

it('counts a compound object once when both parts overlap, and when only the secondary part overlaps',()=>{
  const s=start(compound()),o=s.items[1]
  cycle(s,120)
  expect(s.count).toBe(1)
  expect(s.snapshot().objects[1].zones).toEqual(['pad'])
  s.grab(o)
  s.move(o,[2,1,0])
  s.release(o)
  cycle(s,35)
  expect(s.snapshot().objects[1].colliders.map(c=>c.position?.[0])).toEqual([2.75,1.25])
  expect(s.count).toBe(1)
  expect(s.hold.elapsed).toBe(0)
  s.grab(o)
  s.move(o,[2.5,1,0])
  s.release(o)
  cycle(s,30)
  expect(s.count).toBe(0)
  expect(s.hold.events).toBe(1)
})

it('rotates child offsets with the body and blocks victory if a secondary collider is disabled',()=>{
  const level=compound()
  level.objects[1].rotation=[0,90,0]
  const s=start(level),o=s.items[1]
  cycle(s,120)
  const [a,b]=s.snapshot().objects[1].colliders
  expect(a.position?.[2]).toBeCloseTo(-.75)
  expect(b.position?.[2]).toBeCloseTo(.75)
  s.grab(o)
  s.move(o,[2,1,0])
  s.release(o)
  cycle(s,25)
  expect(s.hold.elapsed).toBe(25)
  o.colliders[1].setEnabled(false)
  cycle(s,10)
  expect(s.hold.events).toBe(0)
  expect(s.hold.elapsed).toBe(0)
  expect(s.snapshot().objects[1].colliders.map(c=>c.enabled)).toEqual([true,false])
})

it.each([false,true])('interrupts a 29-step hold for a grab and release between steps, cancel=%s',cancel=>{
  const s=start(structuredClone(lab) as Level),o=s.items[1]
  cycle(s,120)
  s.grab(o)
  s.move(o,[2.8,1,0])
  s.release(o)
  cycle(s,29)
  expect(s.hold.elapsed).toBe(29)
  expect(s.grab(o)).toBe(true)
  s.release(o,cancel)
  expect(s.hold.elapsed).toBe(0)
  cycle(s,29)
  expect(s.hold.events).toBe(0)
  s.step()
  expect(s.hold.events).toBe(1)
})

it('invalidates a continuous toggle hold on a transient change without advancing the physics clock',()=>{
  const s=start(fixture({physics:{type:'fixed'},behaviors:[{type:'click',action:'toggle',initial:true}]},
    {type:'hold',seconds:.5,child:{type:'compare',target:'tool',property:'on',op:'==',value:true}}))
  cycle(s,29)
  expect(s.hold.elapsed).toBe(29)
  s.click(s.items[0])
  s.click(s.items[0])
  expect(s.hold.elapsed).toBe(0)
  expect(s.tick).toBe(29)
  cycle(s,29)
  expect(s.hold.events).toBe(0)
  s.step()
  expect(s.hold.events).toBe(1)
})

if(import.meta.env.MODE==='observe') {
  it('preserves initial state and detects gaps in long-session telemetry by tick',()=>{
    const sim=start(fixture({behaviors:[{type:'drag',plane:'XZ'}]}))
    sim.grab(sim.items[0])
    sim.step()
    expect(sim.frames[1].inputs).toEqual([{type:'grab',id:'tool'}])
    sim.release(sim.items[0],true)
    cycle(sim,4200)
    expect(sim.frames).toHaveLength(3602)
    expect(sim.frames[0].tick).toBe(0)
    expect(sim.frames[1].tick).toBe(601)
    expect(sim.frames.at(-1)?.tick).toBe(4201)
  })
}
