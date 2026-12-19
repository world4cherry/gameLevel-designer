import {afterEach,beforeAll,expect,it} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import {Vector3} from 'three'
import {simulate,dt,type Level,type Sim,type Spec} from './world'
import {PlayClock} from '../player/clock'

beforeAll(async()=>{await R.init()})
const runs:Sim[]=[]
afterEach(()=>{for(const sim of runs.splice(0))sim.dispose()})
function start(objects:Spec[],gravity=0){
  const level:Level={schemaVersion:1,id:'checks',revision:1,seed:4,objects,zones:[],
    scene:{template:'studio@1',gravity:[0,gravity,0]},
    winCondition:{type:'at',target:objects[0].id,position:[0,5,0],tolerance:.01},
    onWin:[{type:'showSuccess'}]}
  const sim=simulate(level)
  runs.push(sim)
  return sim
}
function cycle(sim:Sim,n:number){for(let i=0;i<n;i++)sim.step()}
function driver(canPush=true):Spec{
  return {id:'driver',position:[-2,1,0],prefab:'box@1',physics:{type:'kinematic'},
    behaviors:[{type:'drag',plane:'XZ',canPush,maxPushForce:12}]}
}
function load(mass=1,pushable=true):Spec{
  return {id:'load',position:[0,1,0],prefab:'box@1',physics:{type:'dynamic',mass,pushable,damping:0}}
}
it.each([1,4])('I11 budgets one impulse per step on mass %s despite duplicated input',mass=>{
  const s=start([driver(),load(mass)])
  const [p,b]=s.items
  s.grab(p)
  for(let n=0;n<5;n++)s.move(p,[1,1,0])
  s.step()
  expect(s.pushes).toHaveLength(1)
  expect(s.pushes[0].impulse[0]).toBeCloseTo(12*dt)
  expect(b.body.linvel().x).toBeCloseTo(12*dt/mass,4)
  s.step()
  expect(s.pushes).toHaveLength(0)
  expect(b.body.linvel().x).toBeCloseTo(12*dt/mass,4)
})
it('I09 I11 a fast push cannot shoot a very light prop through a thin barrier',()=>{
  const s=start([driver(),{...load(.0001),size:[.02,.02,.02]},
    {id:'barrier',position:[.18,1,0],prefab:'box@1',size:[.02,2,2],physics:{type:'fixed'}}])
  const [p,b]=s.items
  s.grab(p)
  s.move(p,[3,1,0])
  s.step()
  expect(b.body.linvel().x).toBeCloseTo(5,2)
  cycle(s,8)
  expect(b.body.translation().x).toBeLessThan(.18)
})
it.each(['source','target','fixed','axes','disabled','cancel'])('I12 suppresses force on %s',mode=>{
  const cargo=load(1,mode!=='target')
  if(mode==='axes') cargo.physics.translations=[false,true,true]
  if(mode==='fixed') cargo.physics.type='fixed'
  const s=start([driver(mode!=='source'),cargo])
  const [p,b]=s.items
  s.grab(p)
  s.move(p,[1,1,0])
  if(mode==='disabled') b.body.setEnabled(false)
  if(mode==='cancel') s.release(p,true)
  s.step()
  expect(s.pushes).toHaveLength(0)
  expect(b.body.translation().x).toBeCloseTo(0)
  expect(b.body.linvel().x).toBeCloseTo(0)
})
it('I13 only emits once per sweep pair until separation, then permits reentry',()=>{
  const s=start([driver(false),{...load(),physics:{type:'fixed'}}])
  const [p]=s.items
  s.grab(p)
  for(let i=0;i<60;i++){
    s.move(p,[1,1,0])
    s.step()
    if(i===0) expect(s.impacts[0]).toMatchObject({from:'driver',to:'load',kind:'sweep'})
    expect(s.impacts).toHaveLength(i===0?1:0)
  }
  s.move(p,[-2,1,0])
  s.step()
  expect(p.body.translation().x).toBeCloseTo(-2)
  s.move(p,[1,1,0])
  s.step()
  expect(s.impacts).toHaveLength(1)
})
it('I05 I13 glancing hits on a rotated wall slip along the plane without spurious pulses',()=>{
  const s=start([{...driver(false),size:[.5,.5,.5],rotation:[0,45,0]},
    {...load(),size:[.1,2,7],rotation:[0,45,0],physics:{type:'fixed'}}])
  const [p]=s.items
  s.grab(p)
  s.move(p,[.5,1,0])
  s.step()
  const {x,z}=p.body.translation()
  expect(z).toBeGreaterThan(.3)
  expect((z-x)/Math.SQRT2).toBeCloseTo(.3,2)
  expect(s.impacts[0].speed).toBeGreaterThan(0)
  for(let i=0;i<20;i++){
    s.move(p,[p.body.translation().x+.05,1,p.body.translation().z])
    s.step()
    expect(s.impacts).toHaveLength(0)
  }
  expect(p.body.translation().x).toBeGreaterThan(x+.42)
})
it('I13 an almost stationary touch is silent',()=>{
  const s=start([{...driver(false),position:[-1.0001,1,0]},{...load(),physics:{type:'fixed'}}])
  s.grab(s.items[0])
  s.move(s.items[0],[-.9999,1,0])
  s.step()
  expect(s.impacts).toHaveLength(0)
})
it('I13 small transient gaps while pushing do not retrigger the sweep sound',()=>{
  const s=start([driver(),load(.2)])
  const [p]=s.items
  s.grab(p)
  let sounds=0
  for(let i=0;i<6;i++){
    s.move(p,[-.975+.027*i,1,0])
    s.step()
    sounds+=s.impacts.length
  }
  expect(sounds).toBe(1)
})
it('I12 an already snapped dynamic body stays fixed and receives no active force',()=>{
  const cargo=load()
  cargo.behaviors=[{type:'drag',plane:'XZ'},{type:'snap',position:cargo.position,radius:.1,lock:true}]
  const s=start([driver(),cargo])
  const [p,b]=s.items
  s.grab(b)
  s.release(b)
  expect(b.locked).toBe(true)
  s.grab(p)
  s.move(p,[1,1,0])
  s.step()
  expect(s.pushes).toHaveLength(0)
  expect(b.body.translation().x).toBe(0)
})
it('I13 only emits one contact on a settling drop',()=>{
  const s=start([{...load(),position:[0,2,0],physics:{type:'dynamic',restitution:0}}],-9.81)
  const impacts=[]
  for(let i=0;i<180;i++){
    s.step()
    impacts.push(...s.impacts)
  }
  expect(impacts).toHaveLength(1)
  expect(impacts[0].kind).toBe('contact')
  expect(impacts[0].speed).toBeGreaterThan(3)
})
const cube=(id:string,x:number):Spec=>({id,position:[x,.5,0],prefab:'box@1',
  physics:{type:'dynamic',stackSurface:true,restitution:0},
  behaviors:[{type:'drag',plane:'XZ',liftMode:'adaptive',lift:.08}]})
it.each([[.86,.86,.86,.085],[1.35,.22,1.9,.28]])('I10 extracts a lower layer of width %s without lifting through its load', (w,h,d,lift)=>{
  const pair=[cube('bottom',0),cube('top',0)]
  pair.forEach((o,i)=>{
    o.position=[0,(i+.5)*h,.08]
    o.size=[w,h,d]
    if(w!==h)o.rotation=[0,i?-18:12,0]
    o.behaviors=[{type:'drag',plane:'XZ',liftMode:'adaptive',lift}]
    o.physics.damping=3
  })
  const s=start(pair,-9.81)
  const [bottom,top]=s.items
  const axis=new Vector3(0,1,10/12)
  cycle(s,60)
  s.grab(bottom)
  s.move(bottom,bottom.start,axis)
  s.step()
  expect(bottom.body.translation().z).toBeCloseTo(.08,3)
  for(let i=1;i<=60;i++){
    s.move(bottom,[-1.875*i/60,0,.08],axis)
    s.step()
    expect(bottom.collider.contactCollider(top.collider,0)?.distance??0).toBeGreaterThan(-.005)
  }
  expect(bottom.body.translation().x).toBeLessThan(-1.7)
})
it('I10 cancellation after the original slot became occupied releases at the safe current pose',()=>{
  const s=start([cube('bottom',0),{...cube('top',0),position:[0,1.5,0]}],-9.81)
  cycle(s,60)
  const [bottom,top]=s.items
  s.grab(bottom)
  s.move(bottom,[-2,0,0])
  cycle(s,60)
  expect(top.body.translation().y).toBeCloseTo(.5,2)
  s.release(bottom,true)
  expect(bottom.body.translation().x).toBeCloseTo(-2,2)
  expect(bottom.body.isDynamic()).toBe(true)
})
it.each([30,60,120])('I16 I18 builds three layers along an inclined grab ray at %s Hz',hz=>{
  const s=start([cube('base',0),cube('second',-2),cube('third',2)],-9.81)
  const clock=new PlayClock(0,dt,1)
  const axis=new Vector3(0,1,10/12)
  for(let i=1;i<=hz*5;i++){
    clock.advance(i*1000/hz,()=>{
      const layer=s.tick<120?1:2
      const n=s.tick-(layer-1)*120
      const o=s.items[layer]
      if(n===20)s.grab(o)
      if(n>=20&&n<=60){
        const t=(n-20)/40
        s.move(o,[o.start[0]*(1-t),0,-axis.z*(layer+.08)*t],axis)
      }
      if(n===61)s.release(o)
      s.step()
      return false
    })
  }
  expect(Math.abs(s.tick-300)).toBeLessThanOrEqual(1)
  for(const [i,o] of s.items.slice(0,3).entries()){
    expect(o.body.isDynamic()).toBe(true)
    expect(o.body.translation().y).toBeCloseTo(i+.5,1)
    expect(o.body.translation().z).toBeCloseTo(0,2)
  }
  expect(s.contacts().filter(c=>Math.abs(c.normal[1])>.9)).toHaveLength(12)
  s.items[0].body.setEnabled(false)
  cycle(s,120)
  expect(s.items[2].body.translation().y).toBeCloseTo(1.5,1)
})
