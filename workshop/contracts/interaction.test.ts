import {expect,it} from 'vitest'
import {validate} from './validate'
import registry from './registry.json'
import {freeTower,tower} from '../capabilities/stack.fixture'

it('I36–52 registers vertical carrying and rejects conflicting lift and invalid snap heights',()=>{
  for(const id of ['drag','snap'])validate('Capability',registry.find(c=>c.id===id))
  const l=freeTower(),drag=l.objects[1].behaviors![0]
  Object.assign(drag,{liftMode:'vertical'})
  validate('Level',l)
  Object.assign(drag,{lift:.1})
  expect(()=>validate('Level',l)).toThrow('/lift E_CONFLICT')
  const old=tower()
  Object.assign(old.objects[1].behaviors![0],{liftMode:'vertical'})
  expect(()=>validate('Level',old)).toThrow('/liftMode E_DEPENDENCY')
  const snap={type:'snap' as const,position:[0,.5,0] as [number,number,number],radius:.2,heightTolerance:0}
  l.objects.push({id:'extra',prefab:'box@1',position:[3,.5,1],physics:{type:'dynamic'},
    behaviors:[{type:'drag',plane:'XZ'},snap]})
  if(drag.type==='drag')delete drag.lift
  validate('Level',l)
  snap.heightTolerance=-1
  expect(()=>validate('Level',l)).toThrow('/heightTolerance E_MINIMUM')
  Object.assign(snap,{heightTolerance:1,aimHeight:.9})
  expect(()=>validate('Level',l)).toThrow('/aimHeight E_DEPENDENCY')
  Object.assign(l.objects.at(-1)!.behaviors![0],{gesture:'pushLift',liftMode:'vertical',canPush:true,carryHeight:1.1})
  validate('Level',l)
})

it('registers orbit, impacts, per-object physics and guarded stack without injecting defaults',()=>{
  const level=tower()
  const original=structuredClone(level)
  validate('Level',level)
  expect(level).toEqual(original)
  for(const id of ['orbit','impact','stack']) validate('Capability',registry.find(c=>c.id===id))
  expect(registry.filter(c=>c.category==='object').every(c=>c.parameters.stackSurface && c.parameters.pushable && c.parameters.material)).toBe(true)
})

it.each<[string,(l:any)=>void,string]>([
  ['unknown orbit property',l=>l.scene.orbit.speed=4,'/scene/orbit/speed E_ADDITIONALPROPERTIES'],
  ['pitch limit',l=>l.scene.orbit.minPitch=0,'/scene/orbit/minPitch E_MINIMUM'],
  ['pitch order',l=>l.scene.orbit.minPitch=86,'/scene/orbit/minPitch E_RANGE'],
  ['zoom order',l=>l.scene.orbit.maxZoom=.5,'/scene/orbit/minZoom E_RANGE'],
  ['unknown material',l=>l.objects[2].physics.material='fake','/objects/2/physics/material E_ENUM'],
  ['pushable fixed',l=>l.objects[0].physics.pushable=true,'/objects/0/physics/pushable E_DEPENDENCY'],
  ['push limit',l=>l.objects[1].behaviors[0].maxPushForce=501,'/objects/1/behaviors/0/maxPushForce E_MAXIMUM'],
  ['force without pushing',l=>l.objects[1].behaviors[0].canPush=false,'/objects/1/behaviors/0/maxPushForce E_DEPENDENCY'],
  ['unknown mode',l=>l.objects[1].behaviors[0].liftMode='fly','/objects/1/behaviors/0/liftMode E_ENUM'],
  ['locked vertical',l=>l.objects[1].physics.translations=[true,false,true],'/objects/1/behaviors/0/liftMode E_CONFLICT'],
  ['unsupported floor',l=>l.winCondition.child.children[0].floor='a','/floor E_DEPENDENCY'],
  ['unknown floor',l=>l.winCondition.child.children[0].floor='missing','/floor E_REF'],
  ['floating',l=>l.scene.gravity[1]=0,'/scene/gravity/1 E_DEPENDENCY'],
  ['missing guard',l=>l.winCondition.child.children.pop(),'/children/0 E_DEPENDENCY'],
  ['wrong shape',l=>l.objects[2].prefab='ball@1','/objects/2/physics E_DEPENDENCY'],
  ['unequal height',l=>l.objects[2].size=[1,1.1,1],'/objects/2/physics E_CONFLICT'],
  ['angled floor',l=>l.objects[0].rotation=[20,0,0],'/objects/0/rotation E_RANGE'],
  ['stack lock',l=>l.objects[1].behaviors.push({type:'snap',position:[0,0,0],radius:.1,lock:true}),'/objects/1/physics E_CONFLICT']
])('rejects %s at stable path',(_,alter,error)=>{
  const level=tower()
  alter(level)
  expect(()=>validate('Level',level)).toThrow(error)
})

it('I25 accepts free axes, separate damping and Y cylinders without changing prior defaults',()=>{
  const l=freeTower()
  l.objects[1].physics.lockRotation=false
  l.objects[2].physics.rotations=[true,true,true]
  l.objects[2].physics.angularDamping=0
  l.objects.push(
    {id:'log',prefab:'box@1',position:[2,.2,0],rotation:[0,0,90],
      physics:{type:'dynamic',collider:{shape:'cylinder',size:[.4,2,.4]}}},
    {id:'cup',prefab:'box@1',position:[-2,.5,0],
      physics:{type:'dynamic',parts:[{shape:'cylinder',size:[.6,1,.6],offset:[0,0,0]}]}}
  )
  const drag=l.objects[1].behaviors![0]
  if(drag.type!=='drag') throw Error('expected drag')
  for(const [carryHeight,releaseSpeed] of [[.05,0],[6,5]]){
    Object.assign(drag,{carryHeight,releaseSpeed})
    const original=structuredClone(l)
    validate('Level',l)
    expect(l).toEqual(original)
  }
  expect(registry.find(c=>c.id==='drag')?.parameters.releaseSpeed?.default).toBe(0)
  expect(registry.filter(c=>c.category==='object').every(c=>c.parameters.angularDamping)).toBe(true)
})

it.each<[string,(o:any)=>void,string]>([
  ['locked body',o=>o.physics.lockRotation=true,'/physics/lockRotation E_CONFLICT'],
  ['partial rotation',o=>o.physics.rotations=[false,true,true],'/physics/rotations E_CONFLICT'],
  ['vertical lock',o=>o.physics.translations=[true,false,true],'/physics/translations E_CONFLICT'],
  ['kinematic',o=>{delete o.physics.pushable;o.physics.type='kinematic'},'/physics/type E_DEPENDENCY'],
  ['negative damping',o=>o.physics.angularDamping=-1,'/physics/angularDamping E_MINIMUM'],
  ['bad cylinder',o=>o.physics.collider={shape:'cylinder',size:[1,1,2]},'/physics/collider/size E_RANGE'],
  ['bad part',o=>o.physics.parts=[{shape:'cylinder',size:[.2,1,.3],offset:[0,0,0]}],'/physics/parts/0/size E_RANGE'],
  ['auto lift',o=>o.behaviors[0].liftMode='adaptive','/behaviors/0/liftMode E_CONFLICT'],
  ['no pushing',o=>delete o.behaviors[0].canPush,'/behaviors/0/canPush E_DEPENDENCY'],
  ['no height',o=>delete o.behaviors[0].carryHeight,'/behaviors/0/carryHeight E_REQUIRED'],
  ['height too low',o=>o.behaviors[0].carryHeight=.049,'/behaviors/0/carryHeight E_MINIMUM'],
  ['height too high',o=>o.behaviors[0].carryHeight=6.01,'/behaviors/0/carryHeight E_MAXIMUM'],
  ['negative release limit',o=>o.behaviors[0].releaseSpeed=-.1,'/behaviors/0/releaseSpeed E_MINIMUM'],
  ['excessive release limit',o=>o.behaviors[0].releaseSpeed=5.01,'/behaviors/0/releaseSpeed E_MAXIMUM'],
  ['unknown gesture',o=>o.behaviors[0].gesture='new','/behaviors/0/gesture E_CONST'],
  ['height on legacy drag',o=>delete o.behaviors[0].gesture,'/behaviors/0/carryHeight E_DEPENDENCY'],
  ['locked member of free tower',o=>delete o.behaviors,'/physics E_CONFLICT']
])('I25 rejects %s',(_,alter,path)=>{
  const l=freeTower()
  alter(l.objects[1])
  expect(()=>validate('Level',l)).toThrow('/objects/1'+path)
})
