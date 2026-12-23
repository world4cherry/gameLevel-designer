import R from '@dimforge/rapier3d-compat'
import {Box3, Euler, MathUtils, Matrix4, Quaternion, Vector3} from 'three'
import {interactions} from './interaction'
import {RuleEngine,type Detail} from '../capabilities/rules'
import {upright} from '../capabilities/row'
import registry from '../contracts/registry.json'
import {carryWithinBounds,liftWithinBounds,outside,recoveryPoint} from './bounds'
import type {Level, RuleObject, Spec, XYZ} from './types'
export type {Level, Spec, XYZ, Zone} from './types'

export const dt = 1/60
const xyz = ({x,y,z}:R.Vector):XYZ => [x,y,z]
const vector = ([x,y,z]:XYZ) => ({x,y,z})
const zero = {x:0,y:0,z:0}
const origin:XYZ = [0,0,0]
const snapContactTolerance = .00001 // metres, independent of the sweep length
const prefabs = new Map(registry.filter(c=>c.geometry).map(c=>[c.id+'@'+c.version,c.geometry!]))

function quaternion([x,y,z]:XYZ = origin) {
  const d = MathUtils.degToRad
  return new Quaternion().setFromEuler(new Euler(d(x),d(y),d(z),'XYZ'))
}

function degrees(q:R.Rotation, reference:XYZ, initial:R.Rotation):XYZ {
  // At XYZ gimbal lock infinitely many Euler triples describe the same pose. Preserve the
  // authored triple while the actual quaternion is unchanged up to float32 normalization.
  if(Math.hypot(q.x-initial.x,q.y-initial.y,q.z-initial.z,q.w-initial.w) <= 2**-23) return [...reference]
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
  const free=s.behaviors?.some(b=>b.type==='drag'&&b.gesture==='pushLift')
  const desc = p.type==='fixed' ? R.RigidBodyDesc.fixed()
    : p.type==='dynamic' ? R.RigidBodyDesc.dynamic() : R.RigidBodyDesc.kinematicPositionBased()
  if(p.pushable) desc.setCcdEnabled(true)
  desc.setTranslation(...s.position).setRotation(quaternion(s.rotation))
    .setLinearDamping(p.damping??1).setAngularDamping(p.angularDamping??p.damping??1)
  if(p.translations) desc.enabledTranslations(...p.translations)
  if(p.rotations) desc.enabledRotations(...p.rotations)
  else if(p.lockRotation??!free) desc.lockRotations()
  const body = world.createRigidBody(desc)
  const parts = p.parts ?? [{shape:p.collider?.shape ?? geometry.collider,size:p.collider?.size ?? size,offset:origin}]
  // Preserve legacy equal shares. New compounds assume uniform density, so
  // a tiny handle doesn't displace the centre of mass as much as the mug.
  const weights=parts.map(({shape,size:[w,h,d]})=>!free?1:shape==='ball'?Math.PI*w**3/6:
    shape==='cylinder'?Math.PI*w*w*h/4:w*h*d)
  const total=weights.reduce((a,b)=>a+b,0)
  const colliders = parts.map(({shape,size:[w,h,d],offset},i)=>{
    const part = shape==='ball' ? R.ColliderDesc.ball(w/2) : shape==='cylinder'
      ? R.ColliderDesc.cylinder(h/2,w/2) : R.ColliderDesc.cuboid(w/2,h/2,d/2)
    return world.createCollider(part.setTranslation(...offset).setMass((p.mass??1)*weights[i]/total)
      .setFriction(p.friction??.6).setRestitution(p.restitution??.2),body)
  })
  const drag = s.behaviors?.find(b=>b.type==='drag')
  // A flat face landing simultaneously on four corners can leave a small
  // artificial horizontal velocity. Resolve those contacts more accurately
  // without damping real slides or locking rotation.
  if(drag?.liftMode==='vertical' && parts.length===1 && parts[0].shape==='box')
    body.setAdditionalSolverIterations(2)
  const snap = s.behaviors?.find(b=>b.type==='snap')
  const click = s.behaviors?.find(b=>b.type==='click')
  const wander = s.behaviors?.find(b=>b.type==='wander')
  return {
    s, body, collider:colliders[0], colliders, parts, radius, size, drag, snap, click, wander,
    dragging:false, resetting:false, escaped:null as XYZ|null, escapePosition:null as XYZ|null,
    locked:false, alive:true, on:click?.initial??false,
    original:body.bodyType(), start:s.position, destination:s.position, liftAxis:new Vector3(0,1,0),
    reference:s.rotation??origin, referenceQ:body.rotation(), waypoint:null as XYZ|null
  }
}
type Item = ReturnType<typeof spawn>
const valid = (o:Item) => o.body.isValid() && o.body.isEnabled() && o.colliders.every(c=>c.isValid() && c.isEnabled())
const stop = (o:Item) => {
  o.body.setLinvel(zero,true)
  o.body.setAngvel(zero,true)
}

// Conservative world extents are used only to anticipate a permitted support.
// Movement and settling still use the actual, possibly compound, colliders.
function extents(o:Item) {
  const box=new Box3()
  for(const c of o.colliders) {
    const half=c.shapeType()===R.ShapeType.Cylinder
      ? new Vector3(c.radius(),c.halfHeight(),c.radius()) : c.halfExtents()
    const center=new Vector3().copy(c.translation())
    if(!half){
      const r=c.radius()
      box.expandByPoint(center.clone().addScalar(r)).expandByPoint(center.addScalar(-r))
    }else{
      const size=new Vector3().copy(half).multiplyScalar(2)
      const pose=new Matrix4().makeRotationFromQuaternion(new Quaternion().copy(c.rotation())).setPosition(center)
      box.union(new Box3().setFromCenterAndSize(new Vector3(),size).applyMatrix4(pose))
    }
  }
  return box
}

function assistedLift(o:Item,base:XYZ,axis:Vector3,surfaces:Item[],clearance:number) {
  const center=new Vector3().copy(o.body.translation())
  const local=extents(o).translate(center.negate())
  let lift=clearance
  for(const other of surfaces) {
    if(other===o || !other.alive || other.resetting || !valid(other)) continue
    const box=extents(other)
    const rise=box.max.y-base[1]-local.min.y+clearance
    if(rise<=lift) continue
    // Include the sight-line displacement between the input plane and shelf.
    // Approach before contact so the next swept segment can clear the edge.
    const range=local.clone().translate(new Vector3(...base))
    range.union(range.clone().translate(axis.clone().multiplyScalar(rise))).expandByScalar(.18)
    if(range.intersectsBox(box)) lift=rise
  }
  return lift
}

// One deterministic trajectory per object. Targets are drawn only at fixed-step boundaries.
function wanderStep(o:Item, random:()=>number,last:boolean) {
  if(!o.wander || !o.alive || !valid(o)) return
  const {min,max} = o.wander
  const speed=last?o.wander.lastSpeed??o.wander.speed:o.wander.speed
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
    const cylinder=c.shapeType()===R.ShapeType.Cylinder
    const size:XYZ = h ? [2*h.x,2*h.y,2*h.z] : [diameter,cylinder?2*c.halfHeight():diameter,diameter]
    return {index,present:true,enabled:o.body.isEnabled() && c.isEnabled(),
      shape:h?'box':cylinder?'cylinder':'ball',size,offset:xyz(c.translationWrtParent()!),
      position:xyz(c.translation()),orientation:[rot.x,rot.y,rot.z,rot.w]}
  })
  // Sensor membership is per body. Any one part suffices, but two parts still count as one.
  const zones = enabled ? sensors.filter(s=>o.colliders.some(c=>
    s.collider.intersectsShape(c.shape,c.translation(),c.rotation()))).map(s=>s.zone.id) : []
  return {
    id:o.s.id, position, velocity, angularVelocity, rotation:degrees(q,o.reference,o.referenceQ), orientation,
    present, enabled, dragging:o.dragging, resetting:o.resetting, alive:o.alive, locked:o.locked, on:o.on,
    mass:bodyPresent ? o.body.mass() : null, worldCom:bodyPresent?xyz(o.body.worldCom()):null, escapePosition:o.escapePosition,
    zones, size:o.size, radius:colliders[0].shape==='ball' ? colliders[0].size[0]/2 : 0,
    collider:colliders[0],colliders
  } satisfies RuleObject & Record<string,unknown>
}

type Contact = {
  from:string,to:string,fromPart:number,toPart:number,normal:XYZ,point:XYZ,
  gap:number,pairGap:number,solverGap:number
}

function worldPoint(c:R.Collider) {
  const p = c.translation(), q = c.rotation()
  return (local:R.Vector) => new Vector3().copy(local).applyQuaternion(q).add(p)
}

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
        const current = a.collider.contactCollider(b.collider,Infinity)
        if(!current) continue
        const onA = worldPoint(a.collider), onB = worldPoint(b.collider)
        world.contactPair(a.collider,b.collider,(m,flipped)=>{
          const direction = new Vector3().copy(m.normal()).normalize()
          if(flipped) direction.negate()
          const normal = xyz(direction)
          // Rapier retains pre-solve gaps and may reorder the solver contacts. Transform
          // the manifold witnesses to the current pose and match by midpoint, not index.
          const points = []
          for(let j=0;j<m.numContacts();j++) {
            const first = m.localContactPoint1(j), second = m.localContactPoint2(j)
            if(!first || !second) continue
            const from = onA(flipped ? second : first), to = onB(flipped ? first : second)
            const gap = to.clone().sub(from).dot(direction)
            points.push({mid:from.lerp(to,.5),gap})
          }
          for(let k=0;k<m.numSolverContacts();k++) {
            const point = m.solverContactPoint(k)
            if(!point || !points.length) continue
            let closest = 0
            for(let i=1;i<points.length;i++) {
              if(points[i].mid.distanceToSquared(point)<points[closest].mid.distanceToSquared(point)) closest = i
            }
            const [{gap}] = points.splice(closest,1)
            contacts.push({from:a.item.s.id,to:b.item.s.id,fromPart:a.index,toPart:b.index,
              normal,point:xyz(point),gap,pairGap:current.distance,solverGap:m.solverContactDist(k)})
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
  const eliminable=items.filter(o=>o.click?.action==='eliminate')
  const sensors = level.zones.map(zone=>{
    const [w,h,d] = zone.size
    const shape = R.ColliderDesc.cuboid(w/2,h/2,d/2).setTranslation(...zone.center).setSensor(true)
    return {zone,collider:world.createCollider(shape.setActiveCollisionTypes(R.ActiveCollisionTypes.ALL))}
  })
  const contacts = contactReader(world,items)
  const interaction=interactions(items,dt)
  let pushing:ReturnType<typeof interaction.pointDriver>|undefined
  const carryVelocity=new Vector3()
  let lastMotion=-Infinity
  let blockedLift:{requested:number,reachable:number}|undefined
  let blockedPlanar=false
  const surfaces=items.filter(o=>o.s.physics.stackSurface)
  const rule = level.winCondition
  const rows=rule.type==='hold'&&rule.child.type==='all'
    ? rule.child.children.filter(c=>c.type==='row').filter(c=>c.assist) : []
  // Historical count / inZone witness only. Player feedback uses the entire rule tree.
  const query = rule.type==='hold' && rule.child.type==='all'
    ? rule.child.children.find(c=>c.type==='countInZone') : undefined
  const targets = query ? items.filter(o=>o.s.tags?.includes(query.tag)) : []
  const targetIds = new Set(targets.map(o=>o.s.id))
  const hold = new RuleEngine(level)
  let feedback:{objects:RuleObject[],detail:Detail}|undefined
  const railMoves:{item:Item,from:XYZ}[]=[]
  let tick=0, disposed=false, held:Item|undefined
  let seed = level.seed>>>0
  const random = () => {
    seed = (Math.imul(1664525,seed)+1013904223)>>>0
    return seed/4294967296
  }
  const observe = import.meta.env.MODE==='observe'
  type Switches=Record<string,boolean>
  const switches=()=>Object.fromEntries(items.filter(o=>o.click?.action==='toggle').map(o=>[o.s.id,o.on]))
  const inputs:{type:string,id:string,before?:Switches,after?:Switches}[]=[]
  const record = (type:string,o:Item) => {if(observe) inputs.push({type,id:o.s.id})}
  const canInteract = (o:Item) => !disposed && !hold.events && !held && items.includes(o) && o.alive &&
    !o.locked && !o.resetting && !o.escaped && valid(o) && !outside(xyz(o.body.translation()))

  // Kinematic bodies bypass collision response. Sweep every physical part against actual
  // solids, including before the first step when the world broad phase isn't populated yet.
  function sweep(o:Item,to:XYZ,slide=true):XYZ {
    const from = xyz(o.body.translation())
    const delta = to.map((v,i)=>v-from[i]) as XYZ
    const length = Math.hypot(...delta)
    if(!length || outside(to)) return to
    world.propagateModifiedBodyPositionsToColliders()
    const velocity = vector(delta)
    let fraction = 1
    let wall:Vector3|undefined
    let blocker:Item|undefined
    for(const other of items) if(other!==o && other.alive && valid(other)) {
      for(const a of o.colliders) for(const b of other.colliders) {
        const hit = a.castCollider(velocity,b,zero,0,fraction,false)
        if(hit && hit.time_of_impact < fraction) {
          // A resting body can be a few micrometers inside its support. Permit sliding
          // along that contact or separating from it, but never motion into it.
          const normal = a.contactCollider(b,.001)?.normal1
          if(normal && new Vector3().copy(normal).dot(velocity)<=length*1e-6) continue
          // Preserve the current clearance on a resting face. Spending even a
          // tiny part of it can turn a long tangent into a second shallow hit.
          fraction = normal ? 0 : Math.max(0,hit.time_of_impact-.0001/length)
          wall = normal ? new Vector3().copy(normal) : new Vector3().copy(hit.normal2).applyQuaternion(b.rotation()).negate()
          blocker=other
        }
      }
    }
    if(fraction===1) return to
    const stop = from.map((v,i)=>v+delta[i]*fraction) as XYZ
    if(!wall || !blocker) return stop
    interaction.block({a:o,b:blocker,normal:wall.clone(),speed:Math.max(0,wall.dot(velocity)/dt)})
    if(!slide) return stop
    // Project the remaining planar motion along the barrier. Sweep the revised
    // segment from the actual pose again so a second blocker still stops it.
    wall.y=0
    if(o.s.physics.translations?.[0]===false) wall.x=0
    if(o.s.physics.translations?.[2]===false) wall.z=0
    if(wall.lengthSq()<1e-8) {
      // Lifting the lower item in a stack can hit the underside of its load.
      // Keep the reachable height and subtract the *whole* rejected lift ray,
      // including camera compensation. Sweep the remaining horizontal move.
      const flat=new Vector3(...to).addScaledVector(o.liftAxis,stop[1]-to[1]).toArray()
      return outside(flat) ? stop : sweep(o,flat,false)
    }
    const planar=new Vector3(delta[0],0,delta[2])
    if(o.drag?.gesture==='pushLift'){
      // A blocked rise is not sideways travel. Never feed the rejected
      // camera offset back into the tangent or it will recoil in some views.
      planar.addScaledVector(o.liftAxis,-delta[1]).setY(0)
    }
    const tangent=planar.projectOnPlane(wall.normalize())
    if(tangent.lengthSq()<1e-12) return stop
    const next=new Vector3(...stop).addScaledVector(tangent,1-fraction).toArray()
    return outside(next) ? stop : sweep(o,next,false)
  }
  // A linear shape cast does not cover the arc traced by a pencil's tip.
  // Bound the travel of every point during a turn by radius * angle. If the
  // midpoint clearance covers both halves, the entire interval is safe.
  function turnClear(o:Item,a:R.Collider,b:R.Collider,at:XYZ,goal:R.Rotation){
    const local=new Vector3().copy(a.translationWrtParent()!)
    const radius=local.length()+Math.hypot(...o.parts[o.colliders.indexOf(a)].size)/2
    const start=new Quaternion().copy(o.body.rotation()).normalize()
    const end=new Quaternion().copy(goal).normalize()
    const arc=radius*start.angleTo(end)
    if(arc<snapContactTolerance)return true
    const turn=end.clone().multiply(start.clone().invert())
    const axis=new Vector3(turn.x,turn.y,turn.z).normalize()
    function clear(lo:number,hi:number,span:number):boolean{
      const mid=(lo+hi)/2
      const q=start.clone().slerp(end,mid)
      const pos=local.clone().applyQuaternion(q).add(vector(at))
      const contact=b.contactShape(a.shape,pos,q,span/2)
      if(!contact)return true
      // Turning about the normal of a resting face leaves its gap unchanged.
      const tangent=axis.clone().cross(contact.normal1).length()
      if(contact.distance>=tangent*span/2-snapContactTolerance)return true
      if(contact.distance < -snapContactTolerance || span<snapContactTolerance)return false
      return clear(lo,mid,span/2) && clear(mid,hi,span/2)
    }
    return clear(0,1,arc)
  }
  function canSnap(o:Item,at:XYZ,snap:NonNullable<Item['snap']>) {
    const target = snap.position
    if(outside(at) || outside(target)) return false
    // A preview reads a solver (float32) pose, while release can still use
    // its pending JS pose. Keep exact tolerance boundaries equivalent.
    if(o.drag?.liftMode==='vertical')at=[Math.fround(at[0]),Math.fround(at[1]),Math.fround(at[2])]
    const roundoff = (snap.heightTolerance===undefined?Number.EPSILON:2**-23)*
      Math.max(1,...target.map(Math.abs),...at.map(Math.abs))
    const horizontal=Math.hypot(at[0]-target[0],at[2]-target[2])
    if(snap.heightTolerance!==undefined){
      if(horizontal>snap.radius+roundoff || Math.abs(at[1]-target[1])>snap.heightTolerance+roundoff)return false
    }else if(Math.hypot(...at.map((v,i)=>v-target[i]))>snap.radius+roundoff) return false
    // A long press and release in place shouldn't pull a nearby object
    // sideways just because its origin already lay inside the snap radius.
    if(o.drag?.liftMode==='vertical' && horizontal>.01 &&
        Math.hypot(at[0]-o.start[0],at[2]-o.start[2])<.01)return false
    if(target.some((v,i)=>o.s.physics.translations?.[i]===false && Math.fround(v)!==o.start[i])) return false
    if(snap.viaTop){
      if(at[1]<=target[1])return false
      const above:XYZ=[target[0],at[1],target[2]]
      return clearSegment(o,at,above,snap,true)&&clearSegment(o,above,target,snap,false)
    }
    return clearSegment(o,at,target,snap,true)
  }
  function clearSegment(o:Item,at:XYZ,target:XYZ,snap:NonNullable<Item['snap']>,turn:boolean){
    // Snap rotates at the last input position, then translates in the new orientation.
    // That position may differ from the body pose if release arrived before world.step().
    world.propagateModifiedBodyPositionsToColliders()
    const previous = o.body.rotation()
    const q = snap.rotation ? quaternion(snap.rotation) : previous
    const delta = new Vector3().fromArray(target).sub(vector(at))
    const length = delta.length()
    for(const a of o.colliders) {
      const offset = new Vector3().copy(a.translationWrtParent()!).applyQuaternion(q)
      const start = offset.clone().add(vector(at))
      const end = offset.add(vector(target))
      for(const other of items) if(other!==o && other.alive && valid(other)) {
        for(const b of other.colliders) {
          const final = b.contactShape(a.shape,end,q,0)
          if(final && final.distance < -snapContactTolerance) return false
          if(turn && snap.rotation && o.drag?.gesture==='pushLift' && !turnClear(o,a,b,at,q))return false
          if(!length) continue
          const initial = b.contactShape(a.shape,start,q,0)
          if(turn && snap.rotation && initial && initial.distance < -snapContactTolerance) {
            // A settled body may already penetrate its support slightly. Rotation must
            // not deepen that penetration, and the snap must move out of the support.
            const before = new Vector3().copy(a.translationWrtParent()!).applyQuaternion(previous).add(vector(at))
            const prior = b.contactShape(a.shape,before,previous,0)
            if(!prior || initial.distance < prior.distance-snapContactTolerance || delta.dot(initial.normal2)>=0) return false
          }
          // Convex parts already resting on a surface can slide along it or lift away.
          if(initial && delta.dot(initial.normal2)<=length*1e-6) continue
          const hit = b.castShape(zero,a.shape,start,q,delta,0,1,false)
          // Rapier can place a flush terminal contact a fraction of a micrometre early.
          if(hit && (1-hit.time_of_impact)*length>snapContactTolerance) return false
        }
      }
    }
    return true
  }
  function canPlace(o:Item) {
    return !disposed && held===o && !pushing && valid(o) && !!o.snap &&
      canSnap(o,xyz(o.body.translation()),o.snap)
  }
  function carryBlocked(o:Item) {
    return !disposed && held===o && !pushing && (blockedPlanar || !!blockedLift)
  }
  function grab(o:Item) {
    if(!canInteract(o) || !o.drag) return false
    feedback=undefined
    hold.interrupt()
    held = o
    o.dragging = true
    o.start = xyz(o.body.translation())
    o.body.setBodyType(R.RigidBodyType.KinematicPositionBased,true)
    carryVelocity.set(0,0,0)
    lastMotion=-Infinity
    blockedLift=undefined
    blockedPlanar=false
    if(o.drag.gesture==='pushLift'){
      stop(o)
      o.destination=o.start
      o.body.setNextKinematicRotation(o.body.rotation())
      move(o,o.start,undefined,o.start[1])
    }else move(o,o.start)
    record('grab',o)
    return true
  }
  function beginPush(o:Item,point:Vector3){
    if(!canInteract(o)||o.drag?.gesture!=='pushLift'||!o.drag.canPush||!o.body.isDynamic()||
       !point.toArray().every(Number.isFinite))return false
    feedback=undefined
    hold.interrupt()
    held=o
    o.start=xyz(o.body.translation())
    o.dragging=true
    interaction.block()
    pushing=interaction.pointDriver(o,point)
    record('push',o)
    return true
  }
  function push(o:Item,point:Vector3){
    if(disposed||held!==o||!pushing||!point.toArray().every(Number.isFinite))return
    pushing.target.copy(point)
  }
  function move(o:Item,pos:XYZ,liftAxis?:Vector3,height?:number) {
    if(disposed || hold.events || held!==o || pushing || !valid(o) || !pos.every(Number.isFinite) ||
       (height!==undefined&&!Number.isFinite(height)) || (liftAxis&&!liftAxis.toArray().every(Number.isFinite))) return
    const axes = o.s.physics.translations
    const [x,y,z] = o.start
    const base:XYZ=[axes?.[0]===false ? x : pos[0],y,axes?.[2]===false ? z : pos[2]]
    if(o.drag?.rail){
      const [lo,hi]=o.drag.rail
      const axis=axes?.[0]?0:2
      base[axis]=MathUtils.clamp(base[axis],lo,hi)
    }
    const vertical=o.drag?.liftMode==='vertical'
    const axis=vertical ? o.liftAxis.set(0,1,0)
      : o.liftAxis.set(axes?.[0]===false?0:liftAxis?.x??0,1,axes?.[2]===false?0:liftAxis?.z??0)
    interaction.block()
    const clearance=o.drag?.lift??0
    const carry=o.drag?.gesture==='pushLift'
    const requested=height??Math.max(y,o.drag?.carryHeight??y)
    // Once a lift is physically blocked, extracting sideways must not retry
    // the same failed lift. Changing the height explicitly unlocks it again.
    if(requested!==blockedLift?.requested)blockedLift=undefined
    const rise=carry ? (blockedLift?.reachable??requested)-y
      : o.drag?.liftMode==='adaptive'&&!outside(base) ? assistedLift(o,base,axis,surfaces,clearance) : clearance
    // A point over a tall stack may project beyond the table on the pickup
    // plane. Judge the actual pose, still limiting the lift at a near edge.
    let lift=axes?.[1]===false ? 0 : carry ? rise : liftWithinBounds(base,axis.toArray(),rise)
    if(carry && !vertical && axes?.[1]!==false){
      // At the new pointer position, isolate the motion caused by changing
      // height. Clip that segment in either direction, even if its projection
      // on the original pickup plane lies off-table. Real escapes still reset.
      const oldRise=o.destination[1]-y
      const previous=new Vector3(...base).addScaledVector(axis,oldRise).toArray()
      const start=outside(previous)?base:previous
      if(!outside(start)){
        const change=rise-(start[1]-y)
        const sign=Math.sign(change)
        const distance=liftWithinBounds(start,axis.clone().multiplyScalar(sign).toArray(),Math.abs(change))
        lift=start[1]-y+sign*(distance<Math.abs(change)?Math.max(0,distance-1e-6):distance)
      }
    }
    const target=new Vector3(...base).addScaledVector(axis,lift).toArray()
    const bounded=vertical?carryWithinBounds(target):target
    const prior=o.destination
    o.destination = sweep(o,bounded,!o.drag?.rail)
    if(carry&&!outside(o.destination)){
      if(Math.abs(target[1]-o.destination[1])>1e-5)blockedLift={requested,reachable:o.destination[1]}
      const travel=new Vector3(...o.destination).sub(o.body.translation())
      travel.addScaledVector(axis,-travel.y).setY(0)
      const changedHeight=Math.abs(o.destination[1]-prior[1])>1e-5
      const changedPlanar=Math.hypot(prior[0]-o.destination[0],prior[2]-o.destination[2])>1e-5
      if(Math.hypot(target[0]-o.destination[0],target[2]-o.destination[2])>1e-5)blockedPlanar=true
      else if(changedPlanar)blockedPlanar=false
      // Wheel input, wall contact, and an edge stop cannot reuse a recent
      // throw. Coalesce repeated same-frame samples against the actual pose.
      if(vertical && (blockedPlanar||blockedLift||changedHeight&&!changedPlanar||
          changedPlanar&&travel.lengthSq()<=1e-9)){
        carryVelocity.set(0,0,0)
      }else if(travel.lengthSq()>1e-9 && (!vertical||changedPlanar)){
        carryVelocity.copy(travel).multiplyScalar(1/dt).clampLength(0,o.drag?.releaseSpeed??0)
        lastMotion=tick
      }
    }
    // Keep extreme pointer coordinates out of the solver while retaining the escape for recovery.
    o.body.setNextKinematicTranslation(outside(o.destination) ? o.body.translation() : vector(o.destination))
    // Don't accrue pointer lag in the edge band. Otherwise a succession of
    // small moves could never cross it to trigger an intentional escape.
    if(vertical)return new Vector3(o.destination[0]+target[0]-bounded[0],y,o.destination[2]+target[2]-bounded[2])
    // Report the reachable point on the input plane, including partial lifts.
    return new Vector3(...o.destination).addScaledVector(axis,y-o.destination[1])
  }
  // Straighten at the current height, optionally matching a nearby neighbour's
  // depth. Never lock or assign a slot. Gravity handles the actual landing.
  function rowAssist(o:Item,at:XYZ):Item['snap']{
    const row=rows.find(r=>o.s.tags?.includes(r.tag))
    if(!row || at[1]<row.centerY+.05 || outside(at))return
    const near=row.assist!
    let best=Infinity
    const position:XYZ=[...at]
    for(const other of items){
      if(other===o||!other.s.tags?.includes(row.tag)||!other.alive||!valid(other))continue
      const p=other.body.translation()
      const gap=Math.abs(at[0]-p.x)-(o.size[0]+other.size[0])/2
      if(Math.abs(p.y-row.centerY)>.04 || Math.abs(p.z-at[2])>near ||
         gap<-.15 || gap>row.maxGap || !upright(degrees(other.body.rotation(),other.reference,other.referenceQ),row.angle))continue
      const distance=Math.hypot(p.x-at[0],p.z-at[2])
      if(distance<best){
        best=distance
        position[2]=p.z
        position[0]=at[0]+Math.sign(at[0]-p.x)*Math.max(0,.045-gap)
      }
    }
    return {type:'snap',radius:near+.25,position,rotation:[0,0,0]}
  }
  function setRailPosition(o:Item,at:XYZ){
    o.destination=at
    o.body.setTranslation(vector(at),true)
    o.body.setNextKinematicTranslation(vector(at))
    stop(o)
    world.propagateModifiedBodyPositionsToColliders()
    // Pointer release and undo can both arrive before the next fixed step.
    // Refresh the HUD from sensor membership without advancing the hold.
    inZone=count(sample())
  }
  function undoRail(){
    const last=railMoves.at(-1)
    if(!last||!canInteract(last.item))return false
    const {item,from}=last
    if(sweep(item,from,false)!==from)return false
    feedback=undefined
    hold.interrupt()
    railMoves.pop()
    setRailPosition(item,from)
    record('undo',item)
    return true
  }
  function release(o:Item,cancel=false) {
    if(disposed || held!==o) return
    feedback=undefined
    held = undefined
    o.dragging = false
    if(!valid(o)) cancel = true
    if(cancel) interaction.block()
    record(cancel?'cancel':'release',o)
    if(pushing){
      // A driven object never left dynamics. Keep the solver's actual linear
      // and angular velocities, including on cancellation or loss of capture.
      pushing=undefined
      return
    }
    if(!o.body.isValid()) return
    if(o.drag?.rail){
      // Round the reachable pose, never the pointer behind a blocking car.
      const axis=o.s.physics.translations?.[0]?0:2
      const [lo,hi,pitch]=o.drag.rail
      const at:XYZ=[...o.start]
      if(!cancel){
        at[axis]=MathUtils.clamp(lo+pitch*Math.round((o.destination[axis]-lo)/pitch),lo,hi)
        if(sweep(o,at,false)!==at)at[axis]=o.start[axis]
        if(Math.abs(at[axis]-o.start[axis])>pitch/2)railMoves.push({item:o,from:o.start})
      }
      setRailPosition(o,at)
      return
    }
    // A release can arrive before the next animation frame. Use the last input even then.
    let at = cancel ? o.start : o.destination
    if(cancel && o.drag?.liftMode==='vertical'){
      // A viewport change invalidates pending input, not the last safe pose.
      at=xyz(o.body.translation())
    }else if(cancel && o.original===R.RigidBodyType.Dynamic && valid(o)){
      // An upper layer may have fallen into the start pose while its support
      // was being dragged. Don't teleport back through the newly settled body.
      const here=xyz(o.body.translation())
      const shift=new Vector3(...o.start).sub(vector(here))
      if(shift.lengthSq()>.000001){
        world.propagateModifiedBodyPositionsToColliders()
        for(const a of o.colliders){
          const start=new Vector3().copy(a.translation()).add(shift)
          if(items.some(b=>b!==o && b.alive && valid(b) && b.colliders.some(c=>
              (c.contactShape(a.shape,start,a.rotation(),0)?.distance??0)<-.002))) at=here
        }
      }
    }
    const snap = o.snap??(!cancel?rowAssist(o,at):undefined)
    if(!cancel && snap && canSnap(o,at,snap)) {
      at = snap.position
      if(snap.rotation) {
        o.reference = snap.rotation
        o.body.setRotation(quaternion(snap.rotation),true)
        o.referenceQ = o.body.rotation()
      }
      o.locked = snap.lock??false
      record('snap',o)
    } else if(!cancel && o.drag?.lift && o.original===R.RigidBodyType.KinematicPositionBased && !outside(at)){
      // Kinematic bodies cannot fall back under gravity. Never accumulate lift on repeated drops.
      const landing=new Vector3(...at).addScaledVector(o.liftAxis,o.start[1]-at[1]).toArray()
      at=canSnap(o,at,{type:'snap',position:landing,radius:o.drag.lift*o.liftAxis.length()+1e-5}) ? landing : o.start
    }
    o.body.setBodyType(o.locked ? R.RigidBodyType.Fixed : o.original,true)
    // Remember an escape even if gravity would pull the object back in on the next step.
    o.escaped = outside(at) ? at : null
    // Keep the last safe pose until resetOutside has checked the spawn. A
    // single step at an occupied spawn could launch an unrelated object.
    if(!o.escaped || o.drag?.gesture!=='pushLift')o.body.setTranslation(vector(o.escaped ? o.s.position : at),true)
    stop(o)
    if(!cancel&&!o.locked&&!o.escaped&&o.drag?.gesture==='pushLift'&&tick-lastMotion<=4&&carryVelocity.lengthSq())
      o.body.setLinvel(carryVelocity,true)
  }
  function click(o:Item) {
    if(!canInteract(o) || !o.click) return false
    feedback=undefined
    const before=observe&&o.click.action==='toggle'?switches():undefined
    if(o.click.action==='eliminate') {
      o.alive = false
      o.body.setEnabled(false)
    } else o.on = !o.on
    if(before)inputs.push({type:'toggle',id:o.s.id,before,after:switches()})
    else record(o.click.action,o)
    hold.recheck(sample(),contacts())
    return true
  }
  function resetOutside(o:Item) {
    o.resetting = false
    o.escapePosition = null
    if(!o.alive || !valid(o) || o.original===R.RigidBodyType.Fixed) return
    const position = o.escaped ?? (held===o&&!pushing ? o.destination : xyz(o.body.translation()))
    if(!outside(position)) return
    o.escapePosition = position
    if(held===o) release(o,true)
    o.escaped = null
    o.resetting = true
    o.locked = false
    o.waypoint = null
    o.reference = o.s.rotation??origin
    o.body.setBodyType(o.original,true)
    const rotation=quaternion(o.reference)
    let home=o.s.position
    if(o.drag?.gesture==='pushLift'){
      world.propagateModifiedBodyPositionsToColliders()
      const others=items.filter(b=>b!==o&&b.alive&&valid(b)).flatMap(b=>b.colliders)
      const shapes=o.colliders.map(c=>({shape:c.shape,offset:new Vector3().copy(c.translationWrtParent()!).applyQuaternion(rotation)}))
      home=recoveryPoint(home,p=>shapes.every(({shape,offset})=>{
        const at=new Vector3(...p).add(offset)
        return others.every(c=>(c.contactShape(shape,at,rotation,0)?.distance??0)>=-snapContactTolerance)
      }))
    }
    o.body.setTranslation(vector(home),true)
    o.body.setRotation(rotation,true)
    o.referenceQ = o.body.rotation()
    stop(o)
    record('reset',o)
  }

  const sample = () => {
    try {
      // A reset can move a body after world.step(). Synchronize children before testing sensors.
      world.propagateModifiedBodyPositionsToColliders()
      for(const {zone,collider} of sensors) {
        if(!collider.isValid() || !collider.isEnabled() || !collider.isSensor()) throw Error('检测区失效 '+zone.id)
      }
      return items.map(o=>readObject(o,sensors))
    } catch(error) {
      hold.interrupt()
      throw error
    }
  }
  const count = (objects:RuleObject[]) => query ?
    objects.filter(o=>targetIds.has(o.id)&&o.zones.includes(query.zone)).length : 0
  function snapshot(events=0,objects=sample(),pairs=contacts()) {
    // Capture physical witnesses independently of the rule tree and HUD counts.
    const measured=objects.map((o,i)=>{
      const item=items[i]
      const colliders=o.colliders.map((part,j)=>{
        const c=item.colliders[j]
        const q=part.present?c.rotationWrtParent():null
        return {...part,sensor:part.present?c.isSensor():null,localOrientation:q?[q.x,q.y,q.z,q.w]:null}
      })
      return {...o,colliders,sleeping:item.body.isValid()?item.body.isSleeping():null,
        zoneParts:sensors.map(({collider})=>item.colliders.map(c=>
          o.enabled&&collider.intersectsShape(c.shape,c.translation(),c.rotation())))}
    })
    return {tick,events,time:performance.now(),inZone:count(objects),elapsed:hold.elapsed,objects:measured,
      ...(import.meta.env.MODE==='observe'&&import.meta.env.CT_INTERNAL===true?{randomState:seed,units:tick*50}:{}),
      contacts:pairs,contactCount:pairs.length,inputs:inputs.slice(),actionCount:inputs.length,
      impacts:interaction.impacts,pushes:interaction.pushes,
      sensors:sensors.map(({zone,collider})=>{
        const q=collider.rotation(),h=collider.halfExtents()
        if(!h)throw Error('检测区形状无效 '+zone.id)
        return {id:zone.id,center:xyz(collider.translation()),size:[2*h.x,2*h.y,2*h.z],
          orientation:[q.x,q.y,q.z,q.w],enabled:collider.isEnabled(),sensor:collider.isSensor()}
      })}
  }
  let inZone = count(sample())
  function readFeedback(){
    // Reuse the exact step witnesses unless input changed the visible pose or state.
    if(!feedback){
      const objects=sample()
      for(const [i,item] of items.entries())if(item.escaped)objects[i].resetting=true
      feedback={objects,detail:hold.preview(objects,hold.needsContacts?contacts():undefined)}
    }
    return feedback
  }
  const frames = observe ? [snapshot()] : []
  function step() {
    if(disposed || hold.events) return
    if(held && !valid(held)) release(held,true)
    const last=eliminable.length>1&&eliminable.reduce((n,o)=>n+Number(o.alive),0)===1
    for(const o of items) wanderStep(o,random,last)
    interaction.prepare(pushing)
    world.step()
    tick++
    for(const o of items) resetOutside(o)
    const objects = sample()
    inZone = count(objects)
    const pairs=contacts()
    interaction.finish(pairs)
    const event = hold.step(objects,pairs)
    feedback={objects,detail:hold.detail!}
    if(observe) {
      frames.push(snapshot(event,objects,pairs))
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
  return {world,items,frames,step,grab,move,beginPush,push,release,canPlace,carryBlocked,click,hold,targets,contacts,snapshot,dispose,
    ...(observe?{pendingActionCount:()=>inputs.length}:{}),
    get impacts(){return interaction.impacts},get pushes(){return interaction.pushes},
    undoRail,readFeedback,get moves(){return railMoves.length},
    get count(){return inZone},get tick(){return tick}}
}
export type Sim = ReturnType<typeof simulate>
