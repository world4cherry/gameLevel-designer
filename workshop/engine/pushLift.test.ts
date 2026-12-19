import {afterEach,beforeAll,expect,it} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import {Quaternion,Vector3} from 'three'
import {simulate,dt,type Level,type Sim,type Spec,type XYZ} from './world'
import lab from '../../production/levels/interaction/2/level.json'

beforeAll(async()=>{await R.init()})
const runs:Sim[]=[]
afterEach(()=>{for(const sim of runs.splice(0))sim.dispose()})
function start(objects:Spec[],gravity=-9.81){
  const level:Level={schemaVersion:1,id:'checks',revision:1,seed:4,objects,zones:[],
    scene:{template:'studio@1',gravity:[0,gravity,0]},
    winCondition:{type:'at',target:objects[0].id,position:[0,5,0],tolerance:.01},
    onWin:[{type:'showSuccess'}]}
  const sim=simulate(level)
  runs.push(sim)
  return sim
}
function cycle(sim:Sim,n:number){for(let i=0;i<n;i++)sim.step()}
function cube(id:string,position:XYZ):Spec{
  return {id,position,prefab:'box@1',size:[.86,.86,.86],
    physics:{type:'dynamic',mass:1,pushable:true,damping:3,restitution:.015,stackSurface:true},
    behaviors:[{type:'drag',plane:'XZ',gesture:'pushLift',carryHeight:2.235,releaseSpeed:.3,
      canPush:true,maxPushForce:24}]}
}
const wall=(position:XYZ,size:XYZ):Spec=>({id:'wall',position,size,prefab:'box@1',physics:{type:'fixed'}})
const vec=(v:R.Vector)=>new Vector3().copy(v)

it.each([.1,.3,1])('I25 I26 equal cubes dropped with %s overlap',overlap=>{
  const s=start([cube('upper',[.86*(1-overlap),1.65,0]),cube('lower',[0,.43,0])])
  const [o]=s.items
  cycle(s,180)
  expect(o.body.translation().y).toBeCloseTo(overlap===1?1.29:.43,2)
  const rotation=new Quaternion().copy(o.body.rotation()).angleTo(new Quaternion())
  if(overlap===1)expect(rotation).toBeLessThan(.01)
  else expect(rotation).toBeGreaterThan(1)
})

it.each([0,.35])('I28 I33 horizontal drive at offset %s applies one bounded point impulse per step',z=>{
  const s=start([cube('box',[0,1,0])],0)
  const [o]=s.items
  expect(s.beginPush(o,new Vector3(-.43,1,z))).toBe(true)
  expect(o.dragging&&o.body.isDynamic()).toBe(true)
  for(let i=0;i<20;i++)s.push(o,new Vector3(3,2,z))
  s.step()
  expect(s.pushes).toHaveLength(1)
  expect(s.pushes[0].impulse).toEqual([24*dt,0,0])
  expect(o.body.linvel().x).toBeGreaterThan(.35)
  if(z===0)expect(o.body.angvel().y).toBeCloseTo(0)
  else expect(o.body.angvel().y).toBeGreaterThan(.9)
  const v=o.body.linvel(),w=o.body.angvel()
  s.release(o)
  expect(o.body.linvel()).toEqual(v)
  expect(o.body.angvel()).toEqual(w)
  s.step()
  expect(s.pushes).toHaveLength(0)
})

it('I29 withdraws immediately after a long blocked push, slides sideways, then cancels without impulse',()=>{
  const s=start([cube('box',[0,1,0]),wall([.8,1,0],[.2,2,4])],0)
  const [o]=s.items
  s.beginPush(o,new Vector3(-.43,1,0))
  s.push(o,new Vector3(2,1,0))
  cycle(s,60)
  expect(o.body.translation().x).toBeCloseTo(.27,2)
  s.push(o,new Vector3(2,1,.12))
  cycle(s,5)
  expect(o.body.translation().z).toBeGreaterThan(.01)
  s.push(o,new Vector3(1.9,1,.12))
  cycle(s,6)
  expect(o.body.translation().x).toBeLessThan(.25)
  const speed=o.body.linvel()
  s.release(o,true)
  expect(o.body.linvel()).toEqual(speed)
  s.step()
  expect(s.pushes).toHaveLength(0)
})

it('I30 blocked lift slides out from under a load without repeatedly auto-climbing',()=>{
  const s=start([cube('box',[0,.43,0]),wall([0,1,0],[.86,.28,.86])],0)
  const [o]=s.items
  s.grab(o)
  const axis=new Vector3(0,1,1.2)
  for(let i=0;i<60;i++){
    s.move(o,[i*.02,.43,0],axis)
    s.step()
    expect(o.body.translation().y).toBeCloseTo(.43,3)
    expect(o.body.translation().z).toBeCloseTo(0,3)
  }
  expect(o.body.translation().x).toBeGreaterThan(1.15)
  s.move(o,[1.18,.43,0],axis,1)
  s.step()
  expect(o.body.translation().y).toBeCloseTo(1)
})

it.each([0,.45,1.732])('I25 I30 I32 carries a fixed pose along a sight line of slope %s',slope=>{
  const s=start([cube('box',[0,.43,0])])
  const [o]=s.items
  o.body.setAngvel({x:1,y:1,z:1},true)
  s.grab(o)
  for(let i=1;i<=15;i++){
    const y=.43+(2.235-.43)*i/15
    s.move(o,[0,.43,-i*.08],new Vector3(0,1,slope),y)
    s.step()
    expect(o.body.translation().y).toBeCloseTo(y)
    expect(o.body.translation().z).toBeCloseTo(-i*.08+slope*(y-.43))
    expect(o.body.rotation().w).toBeCloseTo(1)
  }
  s.release(o)
  expect(o.body.isDynamic()).toBe(true)
  o.body.setAngvel({x:1,y:1,z:1},true)
  s.step()
  const {x,y,z}=o.body.angvel()
  expect(Math.min(x,y,z)).toBeGreaterThan(.9)
})

it.each([true,false])('I30 the swept snap arc checks an intermediate obstacle (blocked %s)',blocked=>{
  const pen=cube('pen',[0,1,0])
  pen.size=[2,.1,.1]
  pen.behaviors!.push({type:'snap',radius:.25,position:[0,1,0],rotation:[0,180,0],lock:true})
  const s=start([pen,wall([0,1,blocked?.8:1.3],[.05,.1,.05])])
  const [o]=s.items
  s.grab(o)
  s.release(o)
  expect(o.locked).toBe(!blocked)
  expect(o.body.isFixed()).toBe(!blocked)
  expect(vec(o.body.linvel()).length()).toBe(0)
})

it.each([-1,1])('I30 I32 adjusting height at edge %s clips only the lift ray, not intentional escapes',side=>{
  const s=simulate(lab as unknown as Level)
  runs.push(s)
  cycle(s,30)
  const o=s.items.find(item=>item.s.id==='cube-1')!
  const axis=new Vector3(0,1,10/12)
  expect(s.grab(o)).toBe(true)
  s.move(o,o.start,axis,2.235)
  s.step()
  const base:XYZ=[0,.43,side*3.41-(2.235-o.start[1])*axis.z]
  s.move(o,base,axis,2.235)
  s.step()
  expect(o.body.translation().z).toBeCloseTo(side*3.41)
  for(let i=0;i<2;i++){
    s.move(o,base,axis,2.235+side*.24)
    s.step()
    expect(o.body.translation().z).toBeCloseTo(side*3.5,4)
    expect(o.resetting).toBe(false)
    expect(o.dragging).toBe(true)
  }
  s.move(o,base,axis,2.235)
  s.step()
  expect(o.body.translation().z).toBeCloseTo(side*3.41)
  s.move(o,[5,.43,base[2]],axis,2.235)
  s.step()
  expect(o.resetting).toBe(true)
  expect(o.dragging).toBe(false)
})

it.each(['fast','pause','cancel'])('I33 bounded hand velocity on release after %s',mode=>{
  const s=start([cube('box',[0,.43,0])])
  const [o]=s.items
  s.grab(o)
  s.move(o,[2,.43,0])
  cycle(s,mode==='pause'?10:1)
  s.release(o,mode==='cancel')
  expect(vec(o.body.linvel()).length()).toBeCloseTo(mode==='fast'?.3:0)
  s.step()
  expect(o.body.linvel().y).toBeLessThan(0)
})

// Approximate the screenshot in table coordinates. Positive X runs to screen
// left. The blue cube is driven into the throat between the cup and yellow cube.
it.each([0,-.44,-1.732])('I29 I31 I32 drives blue into the cup and yellow cube at slope %s',slope=>{
  const object=(id:string,position:XYZ):Spec=>({...lab.objects.find(o=>o.id===id) as unknown as Spec,position})
  const s=start([object('cube-1',[-.4,.43,-.118]),object('cube-2',[1.53,.43,.08]),
    object('mug',[1.1,.47,-1.3]),object('book-red',[2.85,.11,.6])])
  cycle(s,30)
  const [o]=s.items
  const hit=vec(o.body.translation()).addScaledVector(new Vector3(slope*.34,1,slope),.43/Math.max(1,-slope))
  s.beginPush(o,hit)
  let back=0,maxGap=-Infinity
  const hitIds=new Set<string>()
  for(let i=1;i<=195;i++){
    const x=o.body.translation().x
    if(i<=105)s.push(o,hit.clone().addScaledVector(new Vector3(.015,0,-.0027),i))
    s.step()
    expect(o.body.isDynamic()).toBe(true)
    for(const push of s.pushes)expect(push.impulse[1]).toBe(0)
    for(const pair of s.contacts())if(pair.from===o.s.id||pair.to===o.s.id){
      hitIds.add(pair.from)
      hitIds.add(pair.to)
    }
    back+=Math.max(0,x-o.body.translation().x)
    // A rolling cube legitimately raises its centre. Check the actual lowest
    // corner against the table so rotation is not mistaken for assistance.
    const q=new Quaternion().copy(o.body.rotation()).invert()
    const n=new Vector3(0,1,0).applyQuaternion(q)
    const bottom=o.body.translation().y-.43*(Math.abs(n.x)+Math.abs(n.y)+Math.abs(n.z))
    maxGap=Math.max(maxGap,bottom)
  }
  expect(hitIds.has('cube-2')&&hitIds.has('mug')).toBe(true)
  expect(back).toBeLessThan(.015)
  expect(maxGap).toBeLessThan(.01)
  expect(vec(o.body.linvel()).length()).toBeLessThan(.04)
  s.release(o)
  cycle(s,90)
  expect(vec(o.body.linvel()).length()).toBeLessThan(.01)
})
