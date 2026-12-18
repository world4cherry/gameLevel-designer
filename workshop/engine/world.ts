import R from '@dimforge/rapier3d-compat'
import {Clearance} from '../capabilities/clearance'
export const dt=1/60
export type XYZ=[number,number,number]
const xyz=({x,y,z}:R.Vector):XYZ=>[x,y,z]
export type Spec={id:string,prefab:string,color?:string,size:XYZ,position:XYZ,tags?:string[],behaviors?:{type:string}[],physics:{type:string,mass?:number,friction?:number,restitution?:number,damping?:number,lockRotation?:boolean}}
export type Zone={id:string,center:XYZ,size:XYZ}
export type Level={id:string,revision:number,scene:{gravity:XYZ},objects:Spec[],zones:Zone[],winCondition:{seconds:number,child:{children:{type:string,tag:string,zone:string}[]}}}
export function simulate(level:Level){
 const [x,y,z]=level.scene.gravity
 const world=new R.World({x,y,z});world.timestep=dt
 const specs=[...level.objects]
 if(!specs.some(s=>s.physics.type==='fixed')) specs.push({id:'$base',position:[0,-.25,0],size:[8,.5,7],physics:{type:'fixed'},prefab:'box@1'})
 const items=specs.map(s=>{
  const p=s.physics,size=s.size??[1,1,1],radius=s.prefab==='box@1'?0:size[0]/2
  const desc=p.type==='fixed'?R.RigidBodyDesc.fixed():p.type==='dynamic'?R.RigidBodyDesc.dynamic():R.RigidBodyDesc.kinematicPositionBased()
  desc.setTranslation(...s.position).setLinearDamping(p.damping??1)
  if(p.lockRotation??true) desc.lockRotations()
  const body=world.createRigidBody(desc)
  const shape=radius?R.ColliderDesc.ball(radius):R.ColliderDesc.cuboid(size[0]/2,size[1]/2,size[2]/2)
  const collider=world.createCollider(shape.setMass(p.mass??1).setFriction(p.friction??.6).setRestitution(p.restitution??.2),body)
  return {s,body,collider,radius,size,dragging:false,resetting:false,original:body.bodyType()}
 })
 const sensors=level.zones.map(zone=>{
  const [w,h,d]=zone.size
  return {zone,collider:world.createCollider(R.ColliderDesc.cuboid(w/2,h/2,d/2).setTranslation(...zone.center).setSensor(true).setActiveCollisionTypes(R.ActiveCollisionTypes.ALL))}
 })
 const rule=level.winCondition,query=rule.child.children.find(c=>c.type==='countInZone')!
 const sensor=sensors.find(s=>s.zone.id===query.zone)!.collider
 const targets=items.filter(o=>o.s.tags?.includes(query.tag))
 const hold=new Clearance(Math.ceil(rule.seconds/dt))
 let tick=0,inZone=0
 function release(o:typeof items[number]){
  if(!o.dragging)return
  o.dragging=false;o.body.setBodyType(o.original,true);o.body.setLinvel({x:0,y:0,z:0},true);o.body.setAngvel({x:0,y:0,z:0},true)
 }
 function snapshot(events:number){return {tick,events,inZone,elapsed:hold.elapsed,objects:items.map(o=>({id:o.s.id,position:xyz(o.body.translation()),velocity:xyz(o.body.linvel()),radius:o.radius,enabled:o.body.isEnabled()&&o.collider.isEnabled(),dragging:o.dragging,resetting:o.resetting}))}}
 const frames=import.meta.env.MODE==='observe'?[snapshot(0)]:[]
 function step(){
  world.step();tick++
  for(const o of items){
   o.resetting=false
   const [x,y,z]=xyz(o.body.translation())
   if(![x,y,z,...xyz(o.body.linvel())].every(Number.isFinite))throw Error('物理状态异常')
   if(o.original!==R.RigidBodyType.Fixed && (Math.abs(x)>4||Math.abs(z)>3.5||y< -3||y>10)){
    o.resetting=true;release(o);const [x,y,z]=o.s.position;o.body.setTranslation({x,y,z},true);o.body.setLinvel({x:0,y:0,z:0},true);o.body.setAngvel({x:0,y:0,z:0},true)
   }
  }
  // Direct shape intersection uses current transforms, not last tick's broad phase.
  inZone=targets.filter(o=>sensor.intersectsShape(o.collider.shape,o.body.translation(),o.body.rotation())).length
  const valid=targets.length>0&&targets.every(o=>!o.resetting&&o.body.isValid()&&o.body.isEnabled()&&o.collider.isValid()&&o.collider.isEnabled())
  const event=hold.step(valid,targets.every(o=>!o.dragging),inZone)
  if(import.meta.env.MODE==='observe')frames.push(snapshot(event))
 }
 return {world,items,frames,step,release,hold,targets,get count(){return inZone}}
}
export type Sim=ReturnType<typeof simulate>
