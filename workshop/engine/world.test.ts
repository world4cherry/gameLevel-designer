import R from '@dimforge/rapier3d-compat'
import {Vector3} from 'three'
import {afterEach,beforeAll,expect,it} from 'vitest'
import {simulate,type Sim,type Level,type Spec,type XYZ} from './world'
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

it.each([false,true])('measures each tilted corner at the current pose, floor first=%s',floorFirst=>{
  const level=fixture({position:[0,.499,0],rotation:[0,0,.1]})
  level.scene.gravity[1]=-9.81
  if(floorFirst) level.objects.unshift({id:'floor',prefab:'box@1',position:[0,-.25,0],size:[8,.5,7],physics:{type:'fixed'}})
  const s=start(level),o=s.items.find(item=>item.s.id==='tool')!
  cycle(s,2)
  const contacts=s.contacts()
  expect(contacts).toHaveLength(4)
  const angle=.1*Math.PI/180
  const gap=(y:number,side:number)=>y-.5*Math.cos(angle)+side*.5*Math.sin(angle)
  for(const c of contacts){
    const side=Math.sign(c.point[0])
    expect(c.normal[1]).toBeCloseTo(floorFirst?1:-1,5)
    expect(c.gap).toBeCloseTo(gap(o.body.translation().y,side),6)
    expect(c.pairGap).toBeCloseTo(gap(o.body.translation().y,-1),6)
    expect(c.solverGap).toBeCloseTo(gap(.499,side),6)
  }
  expect(contacts.filter(c=>c.gap>0)).toHaveLength(2)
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

it('returns kinematic drags to the original plane on every missed drop',()=>{
  const sim=start(fixture({physics:{type:'kinematic'},behaviors:[{type:'drag',plane:'XZ',lift:.5}]}))
  const item=sim.items[0]
  for(const x of [1,0,2,-1,3]){
    sim.grab(item)
    sim.step()
    sim.move(item,[x,2,0])
    sim.step()
    sim.release(item)
    sim.step()
    expect(sim.snapshot().objects[0].position).toEqual([x,1,0])
  }
})

it.each([0,3.3])('lifts along the view ray and restores the same grabbed point at z=%s',z=>{
  const s=start(fixture({position:[0,1,z],physics:{type:'kinematic'},behaviors:[{type:'drag',plane:'XZ',lift:1}]}))
  const o=s.items[0]
  s.grab(o)
  const reached=s.move(o,[0,1,z],new Vector3(0,1,.8))
  s.step()
  const p=o.body.translation()
  expect(p.y).toBeCloseTo(z===0?2:1.25)
  expect(p.z-(p.y-1)*.8).toBeCloseTo(z)
  expect(reached?.z).toBeCloseTo(z)
  expect(o.resetting).toBe(false)
  s.release(o)
  s.step()
  expect(o.body.translation().z).toBeCloseTo(z)
  expect(o.body.translation().y).toBeCloseTo(1)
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

it('keeps extreme finite pointer coordinates out of the solver and resets before computing NOT',()=>{
  const s=start(fixture({behaviors:[{type:'drag',plane:'XZ'}]},
    {type:'not',child:{type:'at',target:'tool',position:[3,3,3],tolerance:.01}}))
  const o=s.items[0]
  s.grab(o)
  s.move(o,[Number.MAX_VALUE,0,0])
  s.step()
  expect(s.snapshot().objects[0]).toMatchObject({
    resetting:true,dragging:false,alive:true,position:[0,1,0],escapePosition:[Number.MAX_VALUE,1,0]
  })
  expect(s.hold.events).toBe(0)
  s.step()
  expect(s.hold.events).toBe(1)
  expect(s.grab(o)).toBe(false)
})

it('invalidates the running hold when a zone is disabled and starts fresh on recovery',()=>{
  const s=start(structuredClone(lab) as Level),o=s.items[1]
  const sensors:R.Collider[]=[]
  s.world.forEachCollider(c=>{if(c.isSensor()) sensors.push(c)})
  s.grab(o)
  s.move(o,[3,1,0])
  s.release(o)
  cycle(s,29)
  sensors[0].setEnabled(false)
  expect(s.step).toThrow(/pad/)
  expect(s.hold.elapsed).toBe(0)
  expect(s.hold.events).toBe(0)
  sensors[0].setEnabled(true)
  cycle(s,29)
  expect(s.hold.events).toBe(0)
  s.step()
  expect(s.hold.events).toBe(1)
})

it('cancels a drag if a live body is disabled and recovers its dynamic mode',()=>{
  const s=start(fixture({behaviors:[{type:'drag',plane:'XZ'}]})),o=s.items[0]
  s.grab(o)
  s.move(o,[2,1,0])
  s.step()
  o.body.setEnabled(false)
  s.step()
  expect(o.dragging).toBe(false)
  expect(s.hold.detail?.type).toBe('invalid')
  o.body.setEnabled(true)
  s.step()
  expect(o.body.isDynamic()).toBe(true)
  expect(o.body.translation().x).toBeCloseTo(0)
  expect(s.grab(o)).toBe(true)
})

it.each([[10,1],[10.1,0],[350,1],[349.9,0]])('compares raw Rapier yaw %s° against 10° tolerance',(yaw,events)=>{
  const sim=start(fixture({rotation:[0,yaw,0]},{type:'angle',target:'tool',axis:'y',value:0,tolerance:10}))
  sim.step()
  expect(sim.hold.events).toBe(events)
})

it.each<[XYZ,number,number]>([
  [[10,90,30],0,1],[[10.1,90,30],0,0],[[10,-90,30],0,1],[[10,89.99,30],0,1],[[359,0,0],1,1]
])('preserves the authored angle of an unchanged orientation %j',(rotation,value,events)=>{
  const sim=start(fixture({rotation},{type:'angle',target:'tool',axis:'x',value,tolerance:value===1?2:10}))
  sim.step()
  expect(sim.hold.events).toBe(events)
  expect(sim.snapshot().objects[0].rotation).toEqual(rotation)
})

it('reads a physically changed orientation instead of assuming the authored angle',()=>{
  const sim=start(fixture({rotation:[10,0,0],physics:{type:'dynamic',rotations:[true,false,false]}},
    {type:'angle',target:'tool',axis:'x',value:0,tolerance:10}))
  sim.items[0].body.applyTorqueImpulse({x:.2,y:0,z:0},true)
  sim.step()
  expect(sim.snapshot().objects[0].rotation[0]).toBeGreaterThan(10)
  expect(sim.hold.events).toBe(0)
})

const drag:Spec['behaviors']=[{type:'drag',plane:'XZ'}]
it.each([false,true])('slides past a face and rechecks the tangent against a second wall, corner=%s',corner=>{
  const level=fixture({position:[-2,1,0],size:[1,1,1],behaviors:drag})
  level.objects.push({id:'wall',prefab:'box@1',physics:{type:'fixed'},position:[0,1,0],size:[.1,2,7]})
  if(corner)level.objects.push({id:'end',prefab:'box@1',physics:{type:'fixed'},position:[-1,1,2],size:[5,2,.1]})
  const s=start(level),o=s.items[0]
  s.grab(o)
  s.move(o,[2,1,0])
  s.step()
  s.move(o,[2,1,3])
  s.step()
  expect(o.body.translation().x).toBeCloseTo(-.55,2)
  expect(o.body.translation().z).toBeCloseTo(corner?1.45:3,2)
  s.move(o,[-1,1,1])
  s.release(o)
  expect(o.body.translation().x).toBeCloseTo(-1)
})
it.each([[1.1,true],[1.1001,false]] as const)('checks the inclusive snap radius at %s', (x,locked)=>{
  const s=start(fixture({behaviors:[{type:'drag',plane:'XZ'},
    {type:'snap',position:[1,1,0],radius:.1,lock:true}]})),o=s.items[0]
  s.grab(o)
  s.move(o,[x,1,0])
  s.release(o)
  s.step()
  expect(o.locked).toBe(locked)
})

it('allows a lifted body to snap down onto a support at an exact non-integer anchor',()=>{
  const position:XYZ=[1.2,.5,0]
  const s=start(fixture({position:[0,.5,0],behaviors:[
    {type:'drag',plane:'XZ',lift:.5},{type:'snap',position,radius:.6,rotation:[0,90,0],lock:true}
  ]},{type:'at',target:'tool',position,tolerance:0})),o=s.items[0]
  s.grab(o)
  s.move(o,[1.2,.5,0])
  s.step()
  s.release(o)
  s.step()
  expect(o.locked).toBe(true)
  expect(s.hold.events).toBe(1)
})

it.each([90,0])('snaps a lifted book from %s degrees to a flat pose on its support',angle=>{
  const level=fixture({prefab:'book@1',position:[-1,.7,0],rotation:[angle,0,0],behaviors:[
    {type:'drag',plane:'XZ',lift:.5},{type:'snap',position:[1,.1,0],rotation:[0,0,0],radius:1.2,lock:true}
  ]})
  level.scene.gravity[1]=-9.81
  const s=start(level),o=s.items[0]
  s.grab(o)
  s.step()
  s.move(o,[1,.7,0])
  s.step()
  expect(o.body.translation().y).toBeCloseTo(1.2,5)
  s.release(o)
  cycle(s,60)
  expect(o.body.translation().y).toBeCloseTo(.1,5)
  expect(o.locked && o.body.isFixed()).toBe(true)
  expect(s.snapshot().objects[0].rotation).toEqual([0,0,0])
})

it.each([['book@1',.1,.2],['box@1',.5,.25]] as const)(
  'allows a terminal floor contact after lifting a settled %s',(prefab,y,lift)=>{
    const level=fixture({prefab,position:[-1,y,0],behaviors:[
      {type:'drag',plane:'XZ',lift},{type:'snap',position:[1,y,0],radius:.5,lock:true}
    ]})
    level.scene.gravity[1]=-9.81
    const s=start(level),o=s.items[0]
    cycle(s,120)
    s.grab(o)
    s.step()
    s.move(o,[1,y,0])
    s.step()
    expect(o.body.translation().y).toBeCloseTo(y+lift,3)
    s.release(o)
    s.step()
    expect(o.locked).toBe(true)
    expect(o.body.translation().y).toBeCloseTo(y,5)
  })

it.each([0,30,90])('straightens a resting book at %s degrees without requiring lift',yaw=>{
  const level=fixture({prefab:'book@1',position:[-1,.1,0],rotation:[0,yaw,0],behaviors:[
    {type:'drag',plane:'XZ'},{type:'snap',position:[1,.1,0],rotation:[0,0,0],radius:.25,lock:true}
  ]})
  level.scene.gravity[1]=-9.81
  const s=start(level),o=s.items[0]
  cycle(s,120)
  s.grab(o)
  s.step()
  s.move(o,[1,.1,0])
  s.step()
  expect(o.body.translation().x).toBeCloseTo(1)
  s.release(o)
  s.step()
  expect(o.locked).toBe(true)
  expect(s.snapshot().objects[0].rotation).toEqual([0,0,0])
})

it('rejects a rotation that deepens the resting overlap even when the anchor is clear',()=>{
  const level=fixture({prefab:'book@1',position:[-1,.1,0],behaviors:[
    {type:'drag',plane:'XZ'},{type:'snap',position:[1,.8,0],rotation:[90,0,0],radius:.8,lock:true}
  ]})
  level.scene.gravity[1]=-9.81
  const s=start(level),o=s.items[0]
  cycle(s,120)
  s.grab(o)
  s.move(o,[1,.1,0])
  s.step()
  s.release(o)
  s.step()
  expect(o.locked).toBe(false)
  expect(s.snapshot().objects[0].rotation).toEqual([0,0,0])
})

it.each([[-1.5,true],[-1,false],[0,false],[1,false]] as const)(
  'tests rotated child offsets at release, along the path and at the anchor, wall x=%s',(wallX,allowed)=>{
    const level=fixture({position:[-2,1,0],physics:{type:'dynamic',parts:[
      {shape:'box',size:[.2,.2,.2],offset:[0,0,0]},
      {shape:'ball',size:[.2,.2,.2],offset:[.7,0,0]}
    ]},behaviors:[{type:'drag',plane:'XZ'},{type:'snap',position:[1,1,0],rotation:[0,90,0],radius:2,lock:true}]})
    level.objects.push({id:'wall',prefab:'box@1',position:[wallX,1,-.7],size:[.02,.7,.15],physics:{type:'fixed'}})
    const s=start(level),o=s.items[0]
    s.grab(o)
    s.move(o,[-1,1,0])
    // The final move and release are coalesced. The rotation must start at -1, not -2.
    s.release(o)
    s.step()
    expect(o.locked).toBe(allowed)
    expect(o.body.translation().x).toBeCloseTo(allowed?1:-1)
    expect(s.snapshot().objects[0].rotation).toEqual([0,allowed?90:0,0])
  })

it.each(['dynamic','kinematic'] as const)('keeps locked translations on grab, snap and cancellation for %s bodies',type=>{
  const s=start(fixture({physics:{type,translations:[false,false,true]},behaviors:[
    {type:'drag',plane:'XZ',lift:1},{type:'snap',position:[.1,1.1,2],radius:.3,lock:true}
  ]}))
  const o=s.items[0]
  for(const cancel of [true,false]){
    expect(s.grab(o)).toBe(true)
    s.move(o,[1,3,2])
    s.step()
    expect(s.snapshot().objects[0].position).toEqual([0,1,2])
    s.release(o,cancel)
    cycle(s,3)
    expect(o.body.bodyType()).toBe(o.original)
    expect(o.locked).toBe(false)
    expect(s.snapshot().objects[0].position).toEqual([0,1,cancel?0:2])
    expect(s.snapshot().objects[0].velocity).toEqual([0,0,0])
  }
})

it.each(['fixed','dynamic','kinematic'] as const)('stops a compound drag at a thin %s blocker even between steps',type=>{
  const level=fixture({position:[-2,1,0],behaviors:drag,physics:{type:'dynamic',parts:[
    {shape:'box',size:[.5,.5,.5],offset:[0,0,0]},
    {shape:'ball',size:[.5,.5,.5],offset:[.5,0,0]}]}})
  level.objects.push({id:'block',prefab:'box@1',physics:{type},position:[0,1,0],size:[.02,2,2],behaviors:type==='fixed'?[]:drag})
  level.zones.push({id:'detector',shape:'box',center:[-1,1,0],size:[1,1,1]})
  const s=start(level),[o,block]=s.items
  for(const wait of [false,true]){
    expect(s.grab(o)).toBe(true)
    expect(s.grab(block)).toBe(false)
    s.move(o,[2,1,0])
    if(wait) s.step()
    s.release(o)
    s.step()
    const [a,b]=s.snapshot().objects
    expect(a.position[0]).toBeCloseTo(-.76,2)
    expect(a.zones).toEqual(['detector'])
    expect(b.position[0]).toBeCloseTo(0,4)
    expect(b.velocity[0]).toBeCloseTo(0,4)
  }
  s.grab(o)
  s.move(o,[-2,1,0])
  s.release(o)
  s.step()
  expect(o.body.translation().x).toBeCloseTo(-2)
})

it('does not snap through a wall or lock a rotated collider into an occupied space',()=>{
  for(const rotate of [false,true]){
    const level=fixture({position:[-1,1,0],size:[.5,.5,2],behaviors:[
      {type:'drag',plane:'XZ'},{type:'snap',position:[rotate?-.6:1,1,0],rotation:[0,90,0],radius:2,lock:true}
    ]})
    level.objects.push({id:'wall',prefab:'box@1',position:[0,1,0],size:[.1,2,2],physics:{type:'fixed'}})
    const s=start(level),o=s.items[0]
    s.grab(o)
    s.move(o,[-.6,1,0])
    s.release(o)
    s.step()
    expect(o.locked).toBe(false)
    expect(o.body.translation().x).toBeCloseTo(-.6)
  }
})

it('lifts over another object and settles in a real two-body stack',()=>{
  const level=fixture({position:[-2,.5,0],behaviors:[{type:'drag',plane:'XZ',lift:1.2}]})
  level.scene.gravity[1]=-9.81
  level.objects.push({id:'support',prefab:'box@1',physics:{type:'dynamic'},position:[0,.5,0],behaviors:drag})
  const s=start(level),[o,base]=s.items
  cycle(s,90)
  s.grab(o)
  s.step()
  s.move(o,[0,0,0])
  s.step()
  s.release(o)
  cycle(s,240)
  expect(o.body.isDynamic()).toBe(true)
  expect(o.body.translation().y).toBeCloseTo(1.5,2)
  expect(base.body.translation().y).toBeCloseTo(.5,2)
  const support=s.contacts().find(c=>c.from===o.s.id && c.to===base.s.id)
  expect(support?.normal[1]).toBeLessThan(-.99)
  expect(support?.gap).toBeCloseTo(o.body.translation().y-base.body.translation().y-1,5)
  expect(Number.isFinite(support?.solverGap)).toBe(true)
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
