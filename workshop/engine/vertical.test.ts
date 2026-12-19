import {afterEach,beforeAll,expect,it} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import {Vector3} from 'three'
import {simulate,type Level,type Sim,type Spec,type XYZ} from './world'
import lab from '../../production/levels/interaction/3/level.json'
import desk from '../../production/levels/L01/4/level.json'

beforeAll(async()=>{await R.init()})
let sim:Sim
afterEach(()=>sim?.dispose())
const wall=(id:string,position:XYZ,size:XYZ):Spec=>({id,position,size,prefab:'box@1',physics:{type:'fixed'}})
function setup(extra:Spec[]=[],start:XYZ=[0,.25,0],snap=false){
  const piece:Spec={id:'piece',position:start,prefab:'box@1',size:[.5,.5,.5],
    physics:{type:'dynamic',mass:1,lockRotation:false,pushable:true,damping:4,restitution:0},
    behaviors:[{type:'drag',plane:'XZ',gesture:'pushLift',liftMode:'vertical',
      carryHeight:2.235,releaseSpeed:.4,canPush:true,maxPushForce:24}]}
  if(snap)piece.behaviors!.push({type:'snap',position:[1,.25,0],rotation:[0,0,0],radius:.4,heightTolerance:1,lock:true})
  const level:Level={schemaVersion:1,id:'vertical',revision:1,seed:4,
    scene:{template:'studio@1',gravity:[0,-9.81,0]},
    objects:[piece,wall('base',[0,-.25,0],[8,.5,7]),...extra],zones:[],
    winCondition:{type:'at',target:'piece',position:[0,5,0],tolerance:.01},
    onWin:[{type:'showSuccess'}]}
  sim=simulate(level)
  expect(sim.grab(sim.items[0])).toBe(true)
  return sim.items[0]
}

it.each([0,45,90,135,180,225,270,315])('I37–41 world lift ignores camera at yaw %s',angle=>{
  const o=setup([wall('neighbor',[.51,.3,0],[.5,.6,.5])])
  const a=angle*Math.PI/180
  const axis=new Vector3(1.732*Math.sin(a),1,1.732*Math.cos(a))
  for(const y of [.3,.8,1.4,2.235,1.985,1.735]){
    sim.move(o,o.start,axis,y)
    sim.step()
    const p=o.body.translation()
    expect(p.y).toBeCloseTo(y,5)
    expect(Math.hypot(p.x,p.z)).toBeLessThan(.00001)
    expect(sim.carryBlocked(o)).toBe(false)
  }
  sim.release(o)
  expect(o.body.linvel()).toMatchObject({x:0,y:0,z:0})
  for(let i=0;i<120;i++)sim.step()
  const p=o.body.translation()
  expect(p.y).toBeCloseTo(.25,2)
  expect(Math.hypot(p.x,p.z)).toBeLessThan(.02)
})

it.each([[4,0],[-4,0],[0,3.5],[0,-3.5],[4,3.5],[-4,3.5],[4,-3.5],[-4,-3.5]])(
  'I42 edge %s,%s clamps XZ only and a deliberate escape resets',(x,z)=>{
    const o=setup()
    const ax=Math.sign(x),az=Math.sign(z)
    for(const d of [-.2,0,.02,.08]){
      const ray=new Vector3(ax*1.732,1,az*1.732)
      const p=sim.move(o,[x+d*ax,.25,z+d*az],ray)!
      sim.step()
      expect(o.body.translation().y).toBeCloseTo(2.235,4)
      expect(o.body.translation().x).toBeCloseTo(x+Math.min(d,0)*ax,4)
      expect(o.body.translation().z).toBeCloseTo(z+Math.min(d,0)*az,4)
      expect(p.x).toBeCloseTo(x+d*ax)
      expect(p.z).toBeCloseTo(z+d*az)
      expect(sim.carryBlocked(o)).toBe(d>0)
      expect(o.resetting).toBe(false)
    }
    sim.move(o,[x+.3*ax,.25,z+.3*az])
    sim.step()
    expect(o.resetting).toBe(true)
    expect(o.dragging).toBe(false)
    expect(o.body.translation()).toMatchObject({x:0,y:.25,z:0})
  })

it.each(['stop','lower','cancel','reverse','coalesce'])('I46–49 release after %s',mode=>{
  const o=setup([wall('barrier',[1,1.5,0],[.02,3,3])])
  sim.move(o,[.5,.25,0])
  sim.step()
  if(mode==='lower'){
    sim.move(o,[.5,.25,0],new Vector3(1,1,1),1.9)
    expect(sim.carryBlocked(o)).toBe(false)
  }else if(mode==='coalesce'){
    sim.move(o,[-.4,.25,0])
    sim.move(o,[.5,.25,0])
  }else{
    sim.move(o,[2,.25,0])
    expect(sim.carryBlocked(o)).toBe(true)
    if(mode==='reverse'){
      sim.step()
      const contact=o.body.translation()
      expect(contact.x).toBeCloseTo(.74,3)
      sim.move(o,[contact.x-.1,.25,0])
      expect(sim.carryBlocked(o)).toBe(false)
    }
  }
  sim.release(o,mode==='cancel')
  const p=o.body.translation()
  expect(p.x).toBeCloseTo(mode==='stop'?.74:mode==='reverse'?.64:.5,3)
  expect(p.y).toBeCloseTo(mode==='lower'?1.9:2.235,4)
  expect(o.body.linvel().x).toBeCloseTo(mode==='reverse'?-.4:0,4)
  expect(sim.carryBlocked(o)).toBe(false)
})

it.each(['near','far','high','still','obstructed'])('I45 preview and release agree for %s',mode=>{
  const blocked=mode==='obstructed'
  const o=setup(blocked?[wall('post',[.99,.53,0],[.04,.6,.1])]:[],[.75,.25,0],true)
  const x=mode==='still'?.75:mode==='far'?.55:.68
  sim.move(o,[x,.25,0],undefined,mode==='high'?1.26:1.25)
  sim.step()
  const before=sim.snapshot()
  expect(sim.canPlace(o)).toBe(mode==='near')
  expect(sim.canPlace(o)).toBe(mode==='near')
  expect(sim.snapshot().objects).toEqual(before.objects)
  sim.release(o)
  expect(o.locked).toBe(mode==='near')
  expect(sim.canPlace(o)).toBe(false)
})

it('I45 preview matches the pending pose on a float32 height boundary',()=>{
  const o=setup([],undefined,true)
  o.snap!.heightTolerance=.3
  // float32(.55) is just above .55, outside the nominal .25 + .30.
  sim.move(o,[1,.25,0],undefined,.55)
  sim.step()
  expect(sim.canPlace(o)).toBe(true)
  sim.release(o)
  expect(o.locked).toBe(true)
})

it('I47 repeated pointerup after a same-frame wheel adjustment cannot restore throw speed',()=>{
  const o=setup()
  sim.move(o,[1,.25,0])
  sim.move(o,[1,.25,0],undefined,1.4)
  sim.move(o,[1,.25,0],undefined,1.4)
  sim.release(o)
  expect(o.body.translation().x).toBeCloseTo(1)
  expect(o.body.linvel().x).toBe(0)
})

it.each([.65,1.1,1.985,2.11,2.235,3,4,6])('I38 centered drop from %s stays within 2 cm after landing',y=>{
  sim=simulate(lab as unknown as Level)
  const o=sim.items.find(i=>i.s.id==='cube-1')!
  const cycle=(steps:number)=>{for(let n=0;n<steps;n++)sim.step()}
  cycle(54)
  expect(sim.grab(o)).toBe(true)
  const start=o.body.translation()
  sim.move(o,o.start,undefined,2.235)
  cycle(20)
  sim.move(o,o.start,undefined,y)
  cycle(10)
  expect(o.body.translation().y).toBeCloseTo(y,4)
  sim.move(o,o.start,undefined,y)
  sim.release(o)
  expect(o.body.linvel()).toMatchObject({x:0,y:0,z:0})
  cycle(220)
  const end=o.body.translation()
  expect(end.y).toBeCloseTo(.43,3)
  expect(Math.hypot(end.x-start.x,end.z-start.z)).toBeLessThanOrEqual(.02)
  expect(o.body.isDynamic()).toBe(true)
})

it('I45 no-motion cutoff uses the same float32 pose for preview and release',()=>{
  const level=structuredClone(desk) as unknown as Level
  level.objects.find(i=>i.id==='book-red')!.position=[-2.5,.11,-2]
  sim=simulate(level)
  const o=sim.items.find(i=>i.s.id==='book-red')!
  expect(sim.grab(o)).toBe(true)
  sim.move(o,o.start,undefined,.65)
  sim.step()
  sim.move(o,[-2.5+.010000001,.11,-2],undefined,.65)
  sim.step()
  expect(o.body.translation().x-o.start[0]).toBeLessThan(.01)
  expect(sim.canPlace(o)).toBe(false)
  sim.release(o)
  expect(o.locked).toBe(false)
})
