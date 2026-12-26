/** Runtime view of validated Level data. Field constraints live in contracts/Level.schema.json. */
export type XYZ = [number, number, number]
export type Axis = 'x' | 'y' | 'z'
type Axes = [boolean, boolean, boolean]
type Versioned = {version?: number}
export type Behavior = Versioned & (
  | {type:'drag', plane:'XZ', lift?:number, canPush?:boolean, maxPushForce?:number, liftMode?:'fixed'|'adaptive'|'vertical',
     gesture?:'pushLift', carryHeight?:number, releaseSpeed?:number, rail?:XYZ}
  | {type:'snap', position:XYZ, radius:number, heightTolerance?:number, aimHeight?:number, viaTop?:boolean, rotation?:XYZ, lock?:boolean}
  | {type:'click', action:'toggle'|'eliminate', initial?:boolean}
  | {type:'wander', min:XYZ, max:XYZ, speed:number, lastSpeed?:number}
)
export type Spec = {
  id:string, prefab:string, color?:string, size?:XYZ, position:XYZ, rotation?:XYZ,
  tags?:string[], behaviors?:Behavior[],
  physics:{
    type:'dynamic'|'kinematic'|'fixed', mass?:number, friction?:number,
    pushable?:boolean, stackSurface?:boolean, material?:'wood'|'paper'|'ceramic'|'metal'|'plastic'|'stone'|'rubber',
    restitution?:number, damping?:number, angularDamping?:number, lockRotation?:boolean,
    translations?:Axes, rotations?:Axes, collider?:{shape:'ball'|'box'|'cylinder', size:XYZ}
    parts?:{shape:'ball'|'box'|'cylinder',size:XYZ,offset:XYZ}[]
  }
}
export type Zone = {id:string, shape:'box', center:XYZ, size:XYZ}
export type Comparison = {
  op:'=='|'!='|'<'|'<='|'>'|'>='|'between'|'approx',
  value:number|boolean|[number, number], tolerance?:number
}
export type Condition = Versioned & (
  | {type:'predicate', id:string, version:number, target:string, params:Record<string,number|boolean>}
  | {type:'hold', seconds:number, child:Condition}
  | {type:'all'|'any', children:Condition[]}
  | {type:'not', child:Condition}
  | {type:'targetsValid', tag:string, requirePresent:true}
  | {type:'allReleased', tag:string}
  | {type:'stack', tag:string, floor:string}
  | {type:'row', tag:string, centerY:number, tolerance:number, angle:number, maxGap:number, assist?:number}
  | {type:'still', tag:string, linear?:number, angular?:number}
  | {type:'at', target:string, position:XYZ, tolerance:number}
  | {type:'angle', target:string, axis:Axis|'up', value:number, tolerance:number}
  | ({type:'compare', target:string, property:Axis|'speed'|'angularSpeed'|'on'|'alive'|'locked'|'dragging'} & Comparison)
  | ({type:'eliminated', tag:string} & Comparison)
  | ({type:'countInZone', tag:string, zone:string} & Comparison)
)
export type Motion = {
  target:string, to:XYZ, seconds:number,
  finish?:{axis:'x'|'y'|'z',direction:1|-1,line:number}
}
export type Framing = {
  profile:'parallel@1'|'mild@1'|'natural@1'
  min:XYZ
  max:XYZ
}
export type Level = {
  schemaVersion:number, id:string, revision:number, seed:number,
  scene:{template:string, gravity:XYZ, art?:string, title?:string, task?:string, camera?:'perspective'|'orthographic',framing?:Framing,
    orbit?:{center?:XYZ,minPitch?:number,maxPitch?:number,minZoom?:number,maxZoom?:number,yawLimit?:number}},
  objects:Spec[], zones:Zone[], winCondition:Condition,
  onWin:(Versioned & {type:'showSuccess', message?:string, motion?:Motion})[]
}
export type RuleObject = {
  id:string, position:XYZ, rotation:XYZ, velocity:XYZ, angularVelocity:XYZ,
  enabled:boolean, dragging:boolean, resetting:boolean, alive:boolean,
  on:boolean, locked:boolean, zones:string[]
  mass?:number|null,worldCom?:XYZ|null
  colliders?:{shape:string,size:XYZ,position:XYZ|null,orientation:number[]|null,enabled:boolean,present:boolean}[]
}
export type SupportContact = {from:string,to:string,fromPart:number,toPart:number,normal:XYZ,gap:number}
