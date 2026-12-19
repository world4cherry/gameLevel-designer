import {afterEach,beforeAll,expect,it,vi} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import * as T from 'three'
import {simulate,type Sim,type Spec,type XYZ} from '../engine/world'
import {bindView,disposeTrees} from './stage'
import {predictLanding} from './landing'

beforeAll(async()=>{await R.init()})
const cleanup:(()=>void)[]=[]
afterEach(()=>{
  cleanup.splice(0).forEach(f=>f())
  vi.unstubAllGlobals()
})

function setup(changes:Partial<Spec>,position:XYZ,size:XYZ,rotation:XYZ=[0,0,0]){
  const sim=simulate({schemaVersion:1,revision:1,id:'projection',seed:1,
    scene:{template:'studio@1',gravity:[0,0,0]},
    objects:[
      {id:'item',prefab:'box@1',position:[0,2,0],size:[1,1,1],physics:{type:'dynamic'},
        behaviors:[{type:'drag',plane:'XZ',gesture:'pushLift',canPush:true,liftMode:'vertical',carryHeight:3}],...changes},
      {id:'step',prefab:'box@1',position,size,rotation,physics:{type:'fixed'}},
      {id:'base',prefab:'box@1',position:[0,-.25,0],size:[8,.5,7],physics:{type:'fixed'}}
    ],zones:[{id:'detector',shape:'box',center:[0,1.45,0],size:[3,.1,3]}],
    winCondition:{type:'at',target:'item',position:[3,3,3],tolerance:.01},onWin:[{type:'showSuccess'}]})
  cleanup.push(()=>sim.dispose())
  sim.step()
  const owners=new Map<number,string>()
  for(const o of sim.items)for(const c of o.colliders)owners.set(c.handle,o.s.id)
  return {sim,landing:()=>predictLanding(sim,sim.items[0],owners)!}
}

it('I43/I44 detects a high surface under one end of a rotated horizontal pencil, ignoring sensors',()=>{
  const {landing,sim}=setup({size:[.2,2,.2],rotation:[0,0,90],
    physics:{type:'dynamic',collider:{shape:'cylinder',size:[.2,2,.2]}}},[.9,.4,0],[.25,.8,.5])
  const before=sim.items[0].body.translation()
  const hit=landing()
  expect(hit.id).toBe('step')
  expect(hit.contact[0]).toBeGreaterThan(.75)
  expect(hit.y).toBeCloseTo(.8,3)
  expect(hit.gap).toBeCloseTo(1.1,3)
  expect(hit.unstable).toBe(true)
  expect(Math.max(...hit.footprints[0].map(p=>p[0]))).toBeCloseTo(1)
  expect(Math.max(...hit.footprints[0].map(p=>p[2]))).toBeCloseTo(.1)
  expect(sim.items[0].body.translation()).toEqual(before)
  expect(sim.tick).toBe(1)
})

it('I44 predicts an offset handle touching before the cup base',()=>{
  const {landing}=setup({rotation:[0,90,0],physics:{type:'dynamic',parts:[
    {shape:'cylinder',size:[1,1,1],offset:[0,0,0]},
    {shape:'box',size:[.12,.4,.12],offset:[.84,0,0]}]}},[0,.5,-.84],[.3,1,.3])
  const hit=landing()
  expect(hit.id).toBe('step')
  expect(hit.part).toBe(1)
  expect(hit.y).toBeCloseTo(1,3)
  expect(hit.gap).toBeCloseTo(.8,3)
  expect(hit.footprints).toHaveLength(2)
  expect(hit.unstable).toBe(true)
})

it.each([0,45,90])('I43 uses the support orientation, yaw %d',yaw=>{
  const {landing}=setup({},[.52,.5,0],[1,1,1],[0,yaw,0])
  expect(landing().unstable).toBe(yaw!==45)
})

function view(sim:Sim,perspective:boolean){
  vi.stubGlobal('innerWidth',1280)
  vi.stubGlobal('innerHeight',720)
  const camera=perspective?new T.PerspectiveCamera(42,1.5,.1,100):new T.OrthographicCamera(-4.5,4.5,3,-3,.1,100)
  camera.position.set(6,10,8)
  camera.lookAt(0,1,0)
  camera.updateMatrixWorld()
  const scene=new T.Scene()
  const bodies=sim.items.map(o=>new T.Mesh(new T.BoxGeometry(...o.size),new T.MeshStandardMaterial()))
  scene.add(...bodies)
  cleanup.push(()=>disposeTrees([scene]))
  const rect={left:237,top:90,width:720,height:480}
  const gl={domElement:{getBoundingClientRect:()=>rect},render:()=>scene.updateMatrixWorld(),info:{memory:{}}}
  const stage={camera,scene,gl,scale:()=>80} as unknown as Parameters<typeof bindView>[0]
  const ui=bindView(stage,sim,bodies,bodies)
  ui.render()
  const project=(p:T.Vector3)=>{
    const v=p.clone().project(camera)
    return [237+(v.x+1)*360,90+(1-v.y)*240]
  }
  return {ui,project}
}

it.each([true,false])('I52 offset canvas keeps pointer and actual surface grip distinct, perspective=%s',perspective=>{
  const {sim}=setup({},[0,.5,0],[2,1,2])
  const {ui,project}=view(sim,perspective)
  const o=sim.items[0]
  const point=new T.Vector3(.2,2.5,.1)
  const [clientX,clientY]=project(point)
  const cursor={clientX,clientY}
  const hit=new T.Vector3()
  expect(ui.pick(cursor,hit)).toBe(o)
  expect(hit.distanceTo(point)).toBeLessThan(1e-6)
  ui.setAnchor(o,hit)
  expect(sim.grab(o)).toBe(true)
  sim.move(o,[0,2,0],new T.Vector3(0,1,0),3)
  sim.step()
  ui.render(undefined,0,o,cursor)
  const guide=ui.guide!
  expect(guide.pointer).toEqual([clientX,clientY])
  expect(guide.state).toBe('clear')
  expect(guide.grip[1]).toBeLessThan(guide.pointer[1]-10)
  const after=project(new T.Vector3(.2,3.5,.1))
  expect(guide.grip[0]).toBeCloseTo(after[0],5)
  expect(guide.grip[1]).toBeCloseTo(after[1],5)
  expect(guide.landing?.id).toBe('step')
  if(import.meta.env.MODE==='observe'){
    const sample=ui.observe!()
    expect(sample.grab?.screen).toEqual(guide.grip)
    expect(sample.projection).toMatchObject({left:237,top:90,width:720,height:480})
  }
  ui.setAnchor()
  expect(ui.guide).toBeNull()
})

it.each([true,false])('I45 previews the actual snap path and blocked movement, blocked=%s',blocked=>{
  const {sim}=setup({behaviors:[
    {type:'drag',plane:'XZ',gesture:'pushLift',canPush:true,liftMode:'vertical',carryHeight:2},
    {type:'snap',position:[2,.5,0],radius:.2,heightTolerance:2,lock:true}
  ]},[1,1.2,0],blocked?[.25,2.4,1]:[.25,.2,1])
  const {ui}=view(sim,false)
  const o=sim.items[0]
  ui.setAnchor(o,new T.Vector3(0,2.5,0))
  sim.grab(o)
  sim.move(o,[2,2,0],undefined,2)
  sim.step()
  ui.render(undefined,0,o,{clientX:500,clientY:300})
  expect(ui.guide?.state).toBe(blocked?'blocked':'snap')
  expect(o.locked).toBe(false)
  sim.release(o)
  expect(o.locked).toBe(!blocked)
})
