import R from '@dimforge/rapier3d-compat'
import {Matrix4,OrthographicCamera,PerspectiveCamera,Vector3} from 'three'
import {beforeAll,expect,it} from 'vitest'
import {simulate,type Level,type XYZ} from '../engine/world'
import {verifyDelivery} from './production'
import {assistLayout} from './layout-assist'
import {bodyGeometry,type LayoutSource} from './layout-geometry'

beforeAll(async()=>{await R.init()})
const delivery=(key:string)=>verifyDelivery('../production/levels/'+key,{draft:true})
const source=delivery('lab/1')
it('recomputes the author report in the desk without changing the geometry or internal text',()=>{
  const internal=assistLayout(source)
  const shared=assistLayout(source,undefined,undefined,'author')
  expect(internal.limits.at(-1)).toContain('C03')
  expect(shared.limits.at(-1)).toBe('画面识别度、真机操作舒适度仍需人工复核')
  expect(shared).toEqual({...internal,limits:[...internal.limits.slice(0,-1),shared.limits.at(-1)]})
})

function fixture():LayoutSource{
  const level=structuredClone(source.level)
  const o=level.objects[1]
  o.prefab='box@1'
  o.size=[1,1,1]
  o.position=[0,.5,0]
  return {...source,level}
}
function camera(){
  return {projection:{left:10,top:20,width:300,height:600,matrix:new Matrix4().makeScale(.2,.1,.2).toArray()},
    viewport:{width:360,height:800},visible:{orb:false},ui:[{label:'按钮',control:true,left:148,top:305,width:42,height:29}]}
}
function run(level:Level){
  const sim=simulate(level)
  try{
    const frames=[sim.snapshot()]
    for(let k=1;k<=200;k++){
      sim.step()
      if(k>169)frames.push(sim.snapshot())
    }
    return {...camera(),frames,tick:sim.tick,dt:1/60,raw:{id:level.id,revision:level.revision},seed:level.seed}
  }finally{sim.dispose()}
}

it('maps rotated compound offsets, different box axes and a sideways cylinder like Rapier',()=>{
  const doc=fixture(),orb=doc.level.objects[1]
  orb.rotation=[0,0,90]
  orb.physics.parts=[{shape:'box',offset:[.25,.5,0],size:[2,.25,.7]},
    {shape:'cylinder',offset:[0,-1,0],size:[.3,1,.3]}]
  const before=JSON.stringify(doc.level)
  const r=assistLayout(doc,{constraints:[{type:'rest',id:'orb',ref:'floor'}]})
  const b=r.initial.bodies[1]
  expect(b.position[1]).toBeCloseTo(.75)
  expect(b.world.min[1]).toBeCloseTo(0)
  expect(b.colliders[0].world.min[0]).toBeCloseTo(-.625)
  expect(b.colliders[1].world.max[0]).toBeCloseTo(1.5)
  expect(b.colliders[1].world.min[1]).toBeCloseTo(.6)
  const sim=simulate(r.level)
  try{
    sim.snapshot().objects[1].colliders.forEach((part,i)=>part.position!.forEach((v,j)=>
      expect(v).toBeCloseTo(b.colliders[i].center[j],5)))
  }finally{sim.dispose()}
  expect(JSON.stringify(doc.level)).toBe(before)
  r.level.objects[1].position=orb.position
  expect(r.level).toEqual(doc.level)
})

it('resolves actual gallery vertices, top/base/center pivots, stretch, yaw and local-to-world matrices',()=>{
  const doc=delivery('gallery/1'),art=JSON.parse(doc.data.get('art.json')!.toString())
  art.placements[1].stretch=[1.2,.75,1]
  art.placements[2].pivot='center'
  doc.level.objects[1].rotation=[0,90,0]
  doc.data.set('art.json',Buffer.from(JSON.stringify(art)))
  const [table,bear,lamp]=assistLayout(doc).initial.models
  expect(table.world.max[1]).toBeCloseTo(0)
  expect(table.local.max[0]-table.local.min[0]).toBeCloseTo(8)
  expect(bear.world.min[1]).toBeCloseTo(1.425)
  expect(bear.world.max[0]).toBeCloseTo(bear.local.max[2])
  const m=bear.details as {pivotPoint:XYZ,toLocal:number[],scale:XYZ}
  const p=new Vector3(...m.pivotPoint).applyMatrix4(new Matrix4().fromArray(m.toLocal))
  expect(p.y).toBeCloseTo(-.575)
  expect(m.scale[0]/m.scale[1]).toBeCloseTo(1.6)
  expect(m.toLocal[2]).toBeCloseTo(-Math.sin(-12*Math.PI/180)*m.scale[0])
  expect((lamp.world.min[1]+lamp.world.max[1])/2).toBeCloseTo(art.placements[2].position[1])
  expect(()=>assistLayout({...doc,models:new Map([...doc.models.keys()].map(k=>[k,Buffer.from('changed')]))})).toThrow('E_HASH')
})
it('reads procedural model geometry, independent of collider size',()=>{
  const doc=delivery('L01/4')
  const m=assistLayout(doc).initial.models
  expect(m.some(model=>model.path.startsWith('/models/'))).toBe(true)
  expect(m.every(model=>model.world.max.every((v,i)=>v>model.world.min[i]))).toBe(true)
})

it('solves references before dependants and reports measured margins and signed gaps',()=>{
  const d=fixture()
  d.level.objects.push({id:'shelf',prefab:'box@1',position:[1,2,0],size:[3,.4,2],physics:{type:'fixed'}})
  const r=assistLayout(d,{constraints:[
    {type:'rest',id:'orb',ref:'shelf',part:0},{type:'align',id:'orb',axis:'x',ref:'shelf',edge:'max'},
    {type:'align',id:'orb',axis:'z',ref:'shelf',edge:'center'},{type:'ground',id:'shelf',height:0}
  ],contacts:[['orb','shelf']]})
  expect(r.order).toEqual(['shelf','orb'])
  expect(r.level.objects[1].position[0]).toBeCloseTo(2)
  expect(r.level.objects[1].position[1]).toBeCloseTo(.9)
  expect(r.initial.intentional).toHaveLength(1)
  expect(r.steps.every(s=>Math.abs(s.gaps[0])<1e-10)).toBe(true)
  const rel=assistLayout(d,{constraints:[{type:'relative',id:'orb',ref:'shelf',axis:'x',side:-1,gap:.2}]})
  expect(rel.level.objects[1].position[0]).toBeCloseTo(-1.2)
  expect(rel.steps[0].gaps[0]).toBeCloseTo(.2)
  expect(()=>assistLayout(d,{constraints:[{type:'rest',id:'orb',ref:'shelf'},
    {type:'relative',id:'orb',ref:'shelf',axis:'x',side:1,gap:.2}]})).toThrow(/E_SPACE.*orb.*shelf/)
})

it('spaces by outer faces, respects input order for unequal widths, rejects insufficient room',()=>{
  const d=fixture()
  d.level.objects.push({id:'thin',prefab:'box@1',position:[0,.5,0],size:[.5,1,1],physics:{type:'fixed'}},
    {id:'wide',prefab:'box@1',position:[0,.5,0],size:[2,1,1],physics:{type:'fixed'}})
  const c={type:'distribute',ids:['wide','orb','thin'],axis:'x',ref:'floor',padding:.25}
  const r=assistLayout(d,{constraints:[c]})
  expect(r.spacing[0].gaps).toEqual([2,2])
  expect(r.level.objects.map(o=>o.position[0])).toEqual([0,.75,3.5,-2.75])
  expect(()=>assistLayout(d,{constraints:[{...c,padding:3}]})).toThrow(/E_SPACE.*floor/)
})

it('treats a zone as a box interior only when all six margins fit, distinct from sensor intersection',()=>{
  const d=fixture()
  const c={type:'inside',id:'orb',zone:'pad',padding:.2,offset:[.5,0,0]}
  const r=assistLayout(d,{constraints:[c]})
  expect(r.level.objects[1].position).toEqual([.5,1,0])
  expect(r.initial.sensors.find(s=>s.id==='orb')).toMatchObject({candidate:true,contained:true,measured:null})
  expect(()=>assistLayout(d,{constraints:[{...c,offset:[.51,0,0]}]})).toThrow(/E_SPACE.*pad x/)
  d.level.objects[1].position[0]=1.65
  const state=assistLayout(d,undefined,run(d.level)).stable
  expect(state.status).toBe('observed')
  if(state.status==='observed')expect(state.sensors.find(s=>s.id==='orb')).toMatchObject({measured:true,contained:false})
})

it('locates cycles, conflicts, references and invalid settings without applying partial edits',()=>{
  const d=fixture(),before=structuredClone(d.level)
  const rest={type:'rest',id:'orb',ref:'floor'}
  const fails=(constraints:object[],error:RegExp)=>expect(()=>assistLayout(d,{constraints})).toThrow(error)
  fails([rest,{...rest,id:'floor',ref:'orb'}],/E_CYCLE.*orb -> floor -> orb/)
  fails([rest,{type:'ground',id:'orb',height:.25}],/E_CONFLICT.*orb y.*constraints\/0/)
  fails([{...rest,ref:'other'}],/E_REF.*0.*other/)
  fails([{...rest,part:1}],/E_REF.*0.*part/)
  fails([{...rest,mass:1}],/E_PLAN.*mass/)
  expect(d.level).toEqual(before)
  expect(()=>assistLayout(d,{constraints:[rest],tolerance:1})).toThrow(/E_PLAN.*tolerance/)
})

it('compares observed Rapier poses to Level data, preserves contacts and rejects missing or moving windows',()=>{
  const obs=run(source.level)
  const r=assistLayout(source,undefined,obs)
  expect(r.stable.status).toBe('observed')
  expect(r.issues.some(s=>s.phase==='initial'&&s.code==='floating')).toBe(true)
  expect(r.issues.some(s=>s.phase==='stable'&&s.code==='floating')).toBe(false)
  if(r.stable.status==='observed'){
    expect(r.stable.solverContacts?.length).toBeGreaterThan(0)
    expect(r.stable.displacement[1].delta[1]).toBeCloseTo(-2.4,2)
    expect(r.stable.bodies[1].worldCom?.[1]).toBeCloseTo(.6,2)
  }
  expect(assistLayout(source).stable.status).toBe('unknown')
  for(const change of [(s:typeof obs)=>s.frames.splice(8,1),(s:typeof obs)=>s.frames[5].objects[1].velocity[1]=.2,
    (s:typeof obs)=>s.frames[0].objects[1].position[0]=1,(s:typeof obs)=>s.frames[9].objects[0].colliders[0].size[1]=0,
    (s:typeof obs)=>s.seed++]){
    const copy=structuredClone(obs)
    change(copy)
    expect(assistLayout(source,undefined,copy).stable.status).toBe('unknown')
  }
})

it('projects CSS pixels with canvas offsets, flags clipping, occlusion and isolated touch risks',()=>{
  const d=fixture(),obs=run(d.level)
  const r=assistLayout(d,undefined,obs)
  expect(r.initial.models[1].screen).toMatchObject({left:145,top:290,width:30,height:30})
  expect(r.initial.bodies[1].colliders[0].screen).toEqual(r.initial.models[1].screen)
  expect(r.issues.map(i=>i.code)).toEqual(expect.arrayContaining(['small-target','small-control','ui-overlap','center-not-pickable']))
  obs.projection.left=400
  expect(assistLayout(d,undefined,obs).issues.some(i=>i.code==='out-of-view')).toBe(true)
  obs.projection.matrix.fill(0)
  expect(()=>assistLayout(d,undefined,obs)).toThrow('E_CAMERA')
})

it('does not report a background floor as a foreground blocker in oblique orthographic or perspective views',()=>{
  const obs=run(source.level)
  obs.visible.orb=true
  for(const cam of [new OrthographicCamera(-5,5,10,-10,.1,100),new PerspectiveCamera(45,.5,.1,100)]){
    cam.position.set(0,13,10)
    cam.lookAt(0,.6,0)
    cam.updateMatrixWorld()
    obs.projection.matrix=cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse).toArray()
    const result=assistLayout(source,undefined,obs)
    expect(result.stable.status).toBe('observed')
    expect(result.issues.map(i=>i.code)).not.toContain('possible-occlusion')
    expect(JSON.parse(JSON.stringify(result))).toEqual(JSON.parse(JSON.stringify(assistLayout(source,undefined,JSON.parse(JSON.stringify(obs))))))
  }
})

it('separates actual box overlap, support risk, intentional contacts and possible visual occlusion',()=>{
  const d=fixture()
  d.level.objects[0].size=[.5,.5,1]
  d.level.objects[1].position[0]=.4
  d.level.objects.push({id:'front',prefab:'box@1',position:[.4,.5,-2],size:[1,1,1],physics:{type:'fixed'}})
  const r=assistLayout(d,{constraints:[],contacts:[['orb','floor']]},{...camera(),frames:[]})
  expect(r.initial.intentional).toHaveLength(1)
  expect(r.issues.map(i=>i.code)).toEqual(expect.arrayContaining(['weak-support','possible-occlusion']))
  d.level.objects[1].position[1]=.3
  expect(assistLayout(d,{constraints:[],contacts:[['orb','floor']]}).issues)
    .toContainEqual(expect.objectContaining({code:'overlap',severity:'error'}))
  expect(bodyGeometry(d.level.objects[0]).world.min[1]).toBe(-.5)
})

