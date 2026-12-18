/** Runtime view of validated Level data. Field constraints live in contracts/Level.schema.json. */
export type XYZ = [number, number, number]
export type Axis = 'x' | 'y' | 'z'
type Axes = [boolean, boolean, boolean]
type Versioned = {version?: number}
export type Behavior = Versioned & (
  | {type:'drag', plane:'XZ', lift?:number}
  | {type:'snap', position:XYZ, radius:number, rotation?:XYZ, lock?:boolean}
  | {type:'click', action:'toggle'|'eliminate', initial?:boolean}
  | {type:'wander', min:XYZ, max:XYZ, speed:number}
)
export type Spec = {
  id:string, prefab:string, color?:string, size?:XYZ, position:XYZ, rotation?:XYZ,
  tags?:string[], behaviors?:Behavior[],
  physics:{
    type:'dynamic'|'kinematic'|'fixed', mass?:number, friction?:number,
    restitution?:number, damping?:number, lockRotation?:boolean,
    translations?:Axes, rotations?:Axes, collider?:{shape:'ball'|'box', size:XYZ}
    parts?:{shape:'ball'|'box',size:XYZ,offset:XYZ}[]
  }
}
export type Zone = {id:string, shape:'box', center:XYZ, size:XYZ}
export type Comparison = {
  op:'=='|'!='|'<'|'<='|'>'|'>='|'between'|'approx',
  value:number|boolean|[number, number], tolerance?:number
}
export type Condition = Versioned & (
  | {type:'hold', seconds:number, child:Condition}
  | {type:'all'|'any', children:Condition[]}
  | {type:'not', child:Condition}
  | {type:'targetsValid', tag:string, requirePresent:true}
  | {type:'allReleased', tag:string}
  | {type:'still', tag:string, linear?:number, angular?:number}
  | {type:'at', target:string, position:XYZ, tolerance:number}
  | {type:'angle', target:string, axis:Axis, value:number, tolerance:number}
  | ({type:'compare', target:string, property:Axis|'speed'|'angularSpeed'|'on'|'alive'|'locked'|'dragging'} & Comparison)
  | ({type:'eliminated', tag:string} & Comparison)
  | ({type:'countInZone', tag:string, zone:string} & Comparison)
)
export type Motion = {
  target:string, to:XYZ, seconds:number,
  finish?:{axis:'x'|'y'|'z',direction:1|-1,line:number}
}
export type Level = {
  schemaVersion:number, id:string, revision:number, seed:number,
  scene:{template:string, gravity:XYZ, art?:string, title?:string, task?:string, camera?:'perspective'|'orthographic'},
  objects:Spec[], zones:Zone[], winCondition:Condition,
  onWin:(Versioned & {type:'showSuccess', message?:string, motion?:Motion})[]
}
export type RuleObject = {
  id:string, position:XYZ, rotation:XYZ, velocity:XYZ, angularVelocity:XYZ,
  enabled:boolean, dragging:boolean, resetting:boolean, alive:boolean,
  on:boolean, locked:boolean, zones:string[]
}
