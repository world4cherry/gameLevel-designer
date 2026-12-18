import R from '@dimforge/rapier3d-compat'
import {Euler, MathUtils, Quaternion} from 'three'
import {RuleEngine} from '../capabilities/rules'
import registry from '../contracts/registry.json'
import {outside} from './bounds'
import type {Level, RuleObject, Spec, XYZ} from './types'
export type {Level, Spec, XYZ, Zone} from './types'

export const dt = 1/60
const xyz = ({x,y,z}:R.Vector):XYZ => [x,y,z]
const vector = ([x,y,z]:XYZ) => ({x,y,z})
const zero = {x:0,y:0,z:0}
const origin:XYZ = [0,0,0]
const prefabs = new Map(registry.filter(c=>c.geometry).map(c=>[c.id+'@'+c.version,c.geometry!]))

function quaternion([x,y,z]:XYZ = origin) {
  const d = MathUtils.degToRad
  return new Quaternion().setFromEuler(new Euler(d(x),d(y),d(z),'XYZ'))
}

function degrees(q:R.Rotation, reference:XYZ):XYZ {
  // Rapier returns float32 quaternions. Renormalize before extracting Euler angles, especially at ±90°.
  const angles = new Euler().setFromQuaternion(new Quaternion(q.x,q.y,q.z,q.w).normalize(),'XYZ')
  const d = MathUtils.radToDeg
  const direct:XYZ = [d(angles.x), d(angles.y), d(angles.z)]
  // Euler XYZ is not unique. Preserve authored rotations such as [0,179,0].
  const alternate:XYZ = [direct[0]+180, 180-direct[1], direct[2]+180]
  const distance = (v:XYZ) => v.reduce((sum,x,i) => sum + (x-reference[i]-360*Math.round((x-reference[i])/360))**2,0)
  return distance(direct) <= distance(alternate) ? direct : alternate
}

function spawn(world:R.World, s:Spec) {
  const p = s.physics
  const geometry = prefabs.get(s.prefab)
  if(!geometry) throw Error('未知物体模板 '+s.prefab)
  const size:XYZ = s.size ?? [...geometry.size] as XYZ
  const radius = geometry.collider==='ball' ? size[0]/2 : 0
  const desc = p.type==='fixed' ? R.RigidBodyDesc.fixed()
    : p.type==='dynamic' ? R.RigidBodyDesc.dynamic() : R.RigidBodyDesc.kinematicPositionBased()
  desc.setTranslation(...s.position).setRotation(quaternion(s.rotation))
    .setLinearDamping(p.damping??1).setAngularDamping(p.damping??1)
  if(p.translations) desc.enabledTranslations(...p.translations)
  if(p.rotations) desc.enabledRotations(...p.rotations)
  else if(p.lockRotation??true) desc.lockRotations()
  const body = world.createRigidBody(desc)
  const parts = p.parts ?? [{shape:p.collider?.shape ?? geometry.collider,size:p.collider?.size ?? size,offset:origin}]
  // Mass is specified per object. Split it evenly between parts on the same rigid body.
  const colliders = parts.map(({shape,size:[w,h,d],offset})=>{
    const part = shape==='ball' ? R.ColliderDesc.ball(w/2) : R.ColliderDesc.cuboid(w/2,h/2,d/2)
    return world.createCollider(part.setTranslation(...offset).setMass((p.mass??1)/parts.length)
      .setFriction(p.friction??.6).setRestitution(p.restitution??.2),body)
  })
  const drag = s.behaviors?.find(b=>b.type==='drag')
  const snap = s.behaviors?.find(b=>b.type==='snap')
  const click = s.behaviors?.find(b=>b.type==='click')
  const wander = s.behaviors?.find(b=>b.type==='wander')
  return {
    s, body, collider:colliders[0], colliders, parts, radius, size, drag, snap, click, wander,
    dragging:false, resetting:false, escaped:null as XYZ|null, escapePosition:null as XYZ|null,
    locked:false, alive:true, on:click?.initial??false,
    original:body.bodyType(), start:s.position, destination:s.position,
    reference:s.rotation??origin, waypoint:null as XYZ|null
  }
}
type Item = ReturnType<typeof spawn>
const valid = (o:Item) => o.body.isValid() && o.body.isEnabled() && o.colliders.every(c=>c.isValid() && c.isEnabled())
const stop = (o:Item) => {
  o.body.setLinvel(zero,true)
  o.body.setAngvel(zero,true)
}

// One deterministic trajectory per object. Targets are drawn only at fixed-step boundaries.
function wanderStep(o:Item, random:()=>number) {
  if(!o.wander || !o.alive || !valid(o)) return
  const {min,max,speed} = o.wander
  const p = xyz(o.body.translation())
  if(!o.waypoint) o.waypoint = min.map((lo,i)=>lo+random()*(max[i]-lo)) as XYZ
  const delta = o.waypoint.map((v,i)=>o.s.physics.translations?.[i]===false ? 0 : v-p[i])
  const distance = Math.hypot(...delta)
  const ratio = distance===0 ? 1 : Math.min(1,speed*dt/distance)
  const next = p.map((v,i)=>v+delta[i]*ratio) as XYZ
  o.body.setNextKinematicTranslation(vector(next))
  if(ratio===1) o.waypoint = null
}

function readObject(o:Item, sensors:{zone:Level['zones'][number],collider:R.Collider}[]) {
  const present = o.body.isValid() && o.colliders.every(c=>c.isValid())
  const enabled = present && valid(o)
  const bodyPresent = o.body.isValid()
  const q = bodyPresent ? o.body.rotation() : quaternion(o.reference)
  const position = bodyPresent ? xyz(o.body.translation()) : o.s.position
  const velocity = bodyPresent ? xyz(o.body.linvel()) : origin
  const angularVelocity = bodyPresent ? xyz(o.body.angvel()) : origin
  const orientation = [q.x,q.y,q.z,q.w]
  if(![...position,...velocity,...angularVelocity,...orientation].every(Number.isFinite)) {
    throw Error('物理状态异常 '+o.s.id)
  }
  const colliders = o.colliders.map((c,index)=>{
    const part = o.parts[index]
    if(!bodyPresent || !c.isValid()) return {...part,index,present:false,enabled:false,position:null,orientation:null}
    const rot = c.rotation()
    const h = c.halfExtents()
    const diameter = h ? 0 : 2*c.radius()
    const size:XYZ = h ? [2*h.x,2*h.y,2*h.z] : [diameter,diameter,diameter]
    return {index,present:true,enabled:o.body.isEnabled() && c.isEnabled(),
      shape:h?'box':'ball',size,offset:xyz(c.translationWrtParent()!),
      position:xyz(c.translation()),orientation:[rot.x,rot.y,rot.z,rot.w]}
  })
  // Sensor membership is per body. Any one part suffices, but two parts still count as one.
  const zones = enabled ? sensors.filter(s=>o.colliders.some(c=>
    s.collider.intersectsShape(c.shape,c.translation(),c.rotation()))).map(s=>s.zone.id) : []
  return {
    id:o.s.id, position, velocity, angularVelocity, rotation:degrees(q,o.reference), orientation,
    present, enabled, dragging:o.dragging, resetting:o.resetting, alive:o.alive, locked:o.locked, on:o.on,
    mass:bodyPresent ? o.body.mass() : null, escapePosition:o.escapePosition,
    zones, size:o.size, radius:colliders[0].shape==='ball' ? colliders[0].size[0]/2 : 0,
    collider:colliders[0],colliders
  } satisfies RuleObject & Record<string,unknown>
}

type Contact = {from:string,to:string,fromPart:number,toPart:number,normal:XYZ,point:XYZ,gap:number}

function contactReader(world:R.World, items:Item[]) {
  const parts = items.flatMap(item=>item.colliders.map((collider,index)=>({item,collider,index})))
  const owner = new Map(parts.map(part=>[part.collider.handle,part]))
  return () => {
    const contacts:Contact[] = []
    for(const a of parts) {
      if(!valid(a.item) || a.item.resetting) continue
      const others:typeof parts = []
      world.contactPairsWith(a.collider, c => {
        const b = owner.get(c.handle)
        if(b && c.handle>a.collider.handle && !b.item.resetting) others.push(b)
      })
      for(const b of others) if(valid(b.item)) {
        world.contactPair(a.collider,b.collider,(m,flipped)=>{
          const normal = xyz(m.normal())
          if(flipped) for(let j=0;j<3;j++) normal[j]*=-1
          for(let k=0;k<m.numSolverContacts();k++) {
            const point = m.solverContactPoint(k)
            if(point) contacts.push({from:a.item.s.id,to:b.item.s.id,fromPart:a.index,toPart:b.index,
              normal,point:xyz(point),gap:m.solverContactDist(k)})
          }
        })
      }
    }
    return contacts
  }
}

export function simulate(level:Level) {
  const world = new R.World(vector(level.scene.gravity))
  try { return session(world,level) }
  catch(e) { world.free(); throw e }
}

function session(world:R.World,level:Level) {
  world.timestep = dt
  const specs = [...level.objects]
  if(!specs.some(s=>s.physics.type==='fixed')) {
    specs.push({id:'$base',position:[0,-.25,0],size:[8,.5,7],physics:{type:'fixed'},prefab:'box@1'})
  }
  const items = specs.map(s=>spawn(world,s))
  const sensors = level.zones.map(zone=>{
    const [w,h,d] = zone.size
    const shape = R.ColliderDesc.cuboid(w/2,h/2,d/2).setTranslation(...zone.center).setSensor(true)
    return {zone,collider:world.createCollider(shape.setActiveCollisionTypes(R.ActiveCollisionTypes.ALL))}
  })
  const contacts = contactReader(world,items)
  const rule = level.winCondition
  const query = rule.type==='hold' && rule.child.type==='all'
    ? rule.child.children.find(c=>c.type==='countInZone') : undefined
  const targets = query ? items.filter(o=>o.s.tags?.includes(query.tag)) : []
  const targetIds = new Set(targets.map(o=>o.s.id))
  const hold = new RuleEngine(level)
  let tick=0, disposed=false, held:Item|undefined
  let seed = level.seed>>>0
  const random = () => {
    seed = (Math.imul(1664525,seed)+1013904223)>>>0
    return seed/4294967296
  }
  const observe = import.meta.env.MODE==='observe'
  const inputs:{type:string,id:string}[]=[]
  const record = (type:string,o:Item) => {if(observe) inputs.push({type,id:o.s.id})}
  const canInteract = (o:Item) => !disposed && !hold.events && !held && items.includes(o) && o.alive &&
    !o.locked && !o.resetting && !o.escaped && valid(o) && !outside(xyz(o.body.translation()))

  function grab(o:Item) {
    if(!canInteract(o) || !o.drag) return false
    hold.interrupt()
    held = o
    o.dragging = true
    o.start = xyz(o.body.translation())
    o.body.setBodyType(R.RigidBodyType.KinematicPositionBased,true)
    move(o,o.start)
    record('grab',o)
    return true
  }
  function move(o:Item,pos:XYZ) {
    if(disposed || hold.events || held!==o || !valid(o) || !pos.every(Number.isFinite)) return
    const axes = o.s.physics.translations
    const [x,y,z] = o.start
    o.destination = [axes?.[0]===false ? x : pos[0], y+(axes?.[1]===false ? 0 : o.drag?.lift??0), axes?.[2]===false ? z : pos[2]]
    o.body.setNextKinematicTranslation(vector(o.destination))
  }
  function release(o:Item,cancel=false) {
    if(disposed || held!==o) return
    held = undefined
    o.dragging = false
    record(cancel?'cancel':'release',o)
    if(!valid(o)) return
    // A release can arrive before the next animation frame. Use the last input even then.
    let at = cancel ? o.start : o.destination
    const snap = o.snap
    if(!cancel && snap && !outside(at) && !outside(snap.position) && Math.hypot(...at.map((v,i)=>v-snap.position[i]))<=snap.radius) {
      at = snap.position
      if(snap.rotation) {
        o.reference = snap.rotation
        o.body.setRotation(quaternion(snap.rotation),true)
      }
      o.locked = snap.lock??false
      record('snap',o)
    }
    o.body.setBodyType(o.locked ? R.RigidBodyType.Fixed : o.original,true)
    // Remember an escape even if gravity would pull the object back in on the next step.
    o.escaped = outside(at) ? at : null
    o.body.setTranslation(vector(o.escaped ? o.s.position : at),true)
    stop(o)
  }
  function click(o:Item) {
    if(!canInteract(o) || !o.click) return false
    if(o.click.action==='eliminate') {
      o.alive = false
      o.body.setEnabled(false)
    } else o.on = !o.on
    record(o.click.action,o)
    hold.recheck(sample())
    return true
  }
  function resetOutside(o:Item) {
    o.resetting = false
    o.escapePosition = null
    if(!o.alive || !valid(o) || o.original===R.RigidBodyType.Fixed) return
    const position = o.escaped ?? xyz(o.body.translation())
    if(!outside(position)) return
    o.escapePosition = position
    if(held===o) release(o,true)
    o.escaped = null
    o.resetting = true
    o.locked = false
    o.waypoint = null
    o.reference = o.s.rotation??origin
    o.body.setBodyType(o.original,true)
    o.body.setTranslation(vector(o.s.position),true)
    o.body.setRotation(quaternion(o.reference),true)
    stop(o)
    record('reset',o)
  }

  const sample = () => {
    // A reset can move a body after world.step(). Synchronize all child transforms before testing sensors.
    world.propagateModifiedBodyPositionsToColliders()
    return items.map(o=>readObject(o,sensors))
  }
  const count = (objects:RuleObject[]) => query ?
    objects.filter(o=>targetIds.has(o.id)&&o.zones.includes(query.zone)).length : 0
  function snapshot(events=0,objects=sample()) {
    return {tick,events,inZone:count(objects),elapsed:hold.elapsed,objects,contacts:contacts(),inputs:inputs.slice()}
  }
  let inZone = count(sample())
  const frames = observe ? [snapshot()] : []
  function step() {
    if(disposed || hold.events) return
    for(const o of items) wanderStep(o,random)
    world.step()
    tick++
    for(const o of items) resetOutside(o)
    const objects = sample()
    inZone = count(objects)
    const event = hold.step(objects)
    if(observe) {
      frames.push(snapshot(event,objects))
      inputs.length = 0
      // Keep the initial geometry plus at least 60 seconds. Consumers use tick to detect gaps.
      if(frames.length>4201) frames.splice(1,600)
    }
  }
  function dispose() {
    if(disposed) return
    disposed = true
    held = undefined
    inputs.length = frames.length = 0
    world.free()
  }
  return {world,items,frames,step,grab,move,release,click,hold,targets,contacts,snapshot,dispose,
    get count(){return inZone},get tick(){return tick}}
}
export type Sim = ReturnType<typeof simulate>
