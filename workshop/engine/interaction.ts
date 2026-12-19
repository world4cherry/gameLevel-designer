import {Quaternion,Vector3} from 'three'
import type R from '@dimforge/rapier3d-compat'
import type {Behavior,Spec,XYZ} from './types'

type Solid = {
  s:Spec, body:R.RigidBody, colliders:R.Collider[], locked:boolean, resetting:boolean, alive:boolean,
  drag:Extract<Behavior,{type:'drag'}>|undefined
}
type Contact = {from:string,to:string,normal:XYZ,gap:number}
export type Impact = {from:string,to:string,speed:number,kind:'sweep'|'contact'}
type Push = {from:string,to:string,impulse:XYZ}
type Block = {a:Solid,b:Solid,speed:number,normal:Vector3}

const live=(o:Solid)=>o.alive&&!o.resetting&&o.body.isValid()&&o.body.isEnabled()&&
  o.colliders.every(c=>c.isValid()&&c.isEnabled())
const key=(a:string,b:string)=>a<b?a+'\0'+b:b+'\0'+a

// A horizontal point constraint. The pickup point moves with the rotating body,
// and the pointer supplies only a target, never a new pose or an upward force.
export function pointDriver(o:Solid,hit:Vector3) {
  const body=o.body
  const local=hit.clone().sub(body.translation()).applyQuaternion(new Quaternion().copy(body.rotation()).invert())
  const target=hit.clone()
  const last=hit.clone(),lag=new Vector3()
  function drive(dt:number,contacts:Contact[]){
    const point=local.clone().applyQuaternion(body.rotation()).add(body.translation())
    const movement=target.clone().sub(last).setY(0)
    if(movement.lengthSq()>1e-10){
      // On withdrawal or a sideways turn, discard only the travel rejected
      // by a wall. Reversing must not first pay back the full cursor overshoot.
      lag.setLength(Math.max(0,lag.length()-.35*movement.length()))
      for(const {from,to,gap,normal} of contacts){
        if(gap>.003 || (from!==o.s.id&&to!==o.s.id))continue
        const n=new Vector3(...normal).setY(0)
        if(n.lengthSq()<.5)continue
        n.normalize()
        if(to===o.s.id)n.negate()
        if(n.dot(movement)>.01*movement.length())continue
        const rejected=last.clone().sub(point).sub(lag).dot(n)
        if(rejected>0)lag.addScaledVector(n,rejected)
      }
      last.copy(target)
    }
    const error=target.clone().sub(lag).sub(point).setY(0)
    const speed=new Vector3().copy(body.velocityAtPoint(point)).setY(0)
    const delta=error.multiplyScalar(22).clampLength(0,4).sub(speed)
    const axes=o.s.physics.translations
    if(axes?.[0]===false)delta.x=0
    if(axes?.[2]===false)delta.z=0
    if(delta.lengthSq()<1e-8)return
    // A small object can spin very rapidly when driven at a corner. Include
    // angular inertia in the mass seen by the hand along the impulse direction.
    const cross=point.clone().sub(body.worldCom()).cross(delta.clone().normalize())
    const {x,y,z}=cross,m=body.effectiveWorldInvInertia()
    const rotational=x*x*m.m11+y*y*m.m22+z*z*m.m33+2*(x*y*m.m12+x*z*m.m13+y*z*m.m23)
    const impulse=delta.multiplyScalar(.62/(body.invMass()+Math.max(0,rotational)))
      .clampLength(0,(o.drag?.maxPushForce??15)*dt)
    body.applyImpulseAtPoint(impulse,point,true)
    return {from:'$pointer',to:o.s.id,point:point.toArray(),impulse:impulse.toArray()}
  }
  return {target,drive}
}

/** Coalesce input samples before spending a single fixed-step force budget.
 * Neither number of pointer events nor number of collider parts multiplies force. */
export function interactions(items:Solid[],dt:number) {
  const byId=new Map(items.map(o=>[o.s.id,o]))
  const touching=new Map<string,{a:Solid,b:Solid,away:number}>()
  const before=new Map<string,R.Vector>()
  let blocked:Block|undefined
  let previous:Contact[]=[]
  let impacts:Impact[]=[]
  let pushes:Push[]=[]

  function prepare(driver?:ReturnType<typeof pointDriver>) {
    impacts=[]
    pushes=[]
    before.clear()
    if(driver){
      const push=driver.drive(dt,previous)
      if(push)pushes.push(push)
    }
    for(const o of items) if(live(o)) before.set(o.s.id,o.body.linvel())
    if(!blocked) return
    const {a,b,normal,speed}=blocked
    // Carry sweeps are safety checks, not requests to shove the obstacle.
    if(a.drag?.gesture==='pushLift' || !a.drag?.canPush || !b.s.physics.pushable || b.locked || !live(a) || !live(b) || !b.body.isDynamic()) return
    const axes=b.s.physics.translations
    const direction=new Vector3(axes?.[0]===false?0:normal.x,0,axes?.[2]===false?0:normal.z)
    if(direction.lengthSq()<1e-8) return
    // Limit the momentum change and desired speed (m/s). A coalesced pointer
    // event must not launch a very light prop across the entire play area.
    direction.normalize()
    const headroom=Math.min(speed,5)-direction.dot(b.body.linvel())
    if(headroom<=0) return
    const impulse=direction.multiplyScalar(Math.min((a.drag.maxPushForce??15)*dt,headroom*b.body.mass()))
    b.body.applyImpulse(impulse,true)
    pushes.push({from:a.s.id,to:b.s.id,impulse:impulse.toArray()})
  }
  function emit(a:Solid,b:Solid,speed:number,kind:Impact['kind']) {
    const from=a.s.id,to=b.s.id,id=key(from,to)
    const held=touching.get(id)
    if(held){held.away=0;return}
    if(speed<.12 || !live(a) || !live(b)) return
    touching.set(id,{a,b,away:0})
    impacts.push({from,to,speed,kind})
  }
  function finish(contacts:Contact[]) {
    previous=contacts
    if(blocked) {
      emit(blocked.a,blocked.b,blocked.speed,'sweep')
      blocked=undefined
    }
    for(const {from,to,normal,gap} of contacts){
      const va=before.get(from),vb=before.get(to)
      if(!va||!vb||gap>.002) continue
      const speed=new Vector3().subVectors(va,vb).dot(new Vector3(...normal))
      emit(byId.get(from)!,byId.get(to)!,speed,'contact')
    }
    // Keep one pair across sweep/solver transitions. A lightly pushed body can
    // drift several cm between input samples. Re-arm on clear separation or
    // 100 ms continuously outside the contact band.
    for(const [id,pair] of touching){
      const {a,b}=pair
      const near=(gap:number)=>a.colliders.some(c=>b.colliders.some(d=>c.contactCollider(d,gap)))
      if(!live(a)||!live(b)||!near(.15)) touching.delete(id)
      else if(near(.003)) pair.away=0
      else if(++pair.away*dt>=.1) touching.delete(id)
    }
  }
  return {prepare,finish,pointDriver,block:(next?:Block)=>{blocked=next},
    get impacts():readonly Impact[]{return impacts},get pushes():readonly Push[]{return pushes}}
}
