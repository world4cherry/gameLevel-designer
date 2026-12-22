// Expected outcomes fixed before implementing the measurements. All geometry is synthetic.
// G01: a yawed flat book fits, the same box as a tall cabinet fails, absent reference reviews.
// G02: uniform imports fit, flattened parent fails, approved stretch exception records scope.
// G03/G04: horizontal axle with two equal diameters fits, small wheel / wrong axis fails.
// G05: .1567 minus .1000 is .0567. Fixed/kinematic/dynamic all checked. Slope and hanging controls.
// G06: handle anchors with hinge clearance fit, detached handle fails.
// G07: conforming proxy and declared simplification fit, oversize and wrong hit flagged.
// G08: clear endpoints still fail under a thin beam or in a turn. Intentional foreground excluded.
// G09: sample/geometry/support/player edits invalidate dependants only. Reject forged approval.
// Selection: fit within a common scale interval. Reject shape, budget, licence and clearance mismatch.

import {readFileSync} from 'node:fs'
import R from '@dimforge/rapier3d-compat'
import {Matrix4} from 'three'
import {simulate} from '../engine/world'
import {it,expect} from 'vitest'
import type {Spec,XYZ} from '../engine/types'
import type {Model} from '../player/miniatures'
import type {LayoutSource} from './layout-geometry'
import {visualQuality,fitMaterials,type VisualPlan} from './visual-quality'

type Part=Model['parts'][number]
const origin:XYZ=[0,0,0],unit:XYZ=[1,1,1]
const part=(size:XYZ=unit,at:XYZ=origin,shape:Part['shape']='box',rotation:XYZ=origin):Part=>
  ({size,at,shape,rotation,color:'#d0a880'})
const body=(id:string,size:XYZ=unit,position:XYZ=origin,rotation:XYZ=origin):Spec=>
  ({id,size,position,rotation,prefab:'box@1',physics:{type:'fixed'}})
function fixture(parts:Part[],spec:Spec=body('piece'),more:Spec[]=[],extra:Model[]=[]){
  const models=[{bind:spec.id,parts},...more.map(o=>({bind:o.id,parts:[part(o.size)]})),...extra]
  const art={schemaVersion:1,title:'模型',task:'观测',credit:'合成',assets:[],placements:[],models,navigation:[],
    palette:{sky:'#000000',base:'#000000',accent:'#000000'}}
  const doc:LayoutSource={level:{id:'study',schemaVersion:1,revision:1,seed:42,
    scene:{template:'studio',gravity:[0,-9,0],art:'art@1'},zones:[],objects:[spec,...more],
    winCondition:{type:'all',children:[]},onWin:[]},
    data:new Map([['art.json',Buffer.from(JSON.stringify(art))]]),models:new Map()}
  const plan:VisualPlan={schemaVersion:1,id:'study',revision:1,stage:'sample',
    samples:[{id:'form',version:1,category:'家具',reference:'尺寸图',unit:'m',axes:['x','y','z'],
      size:[...spec.size!],purpose:'比例与接地试验',fit:'procedural',tolerance:.01,proxyTolerance:.001}],
    instances:[{id:spec.id,sample:'form'}]}
  return {doc,plan,s:plan.samples[0],i:plan.instances[0],run:()=>visualQuality(doc,plan)}
}

it('G01 compares object axes, never the world AABB or a universal flatness threshold',()=>{
  const book:XYZ=[3,.1,1.6]
  const {s,i,run,doc}=fixture([part(book)],body('book',book,origin,[0,42,0]))
  s.category='书本'
  expect(run().issues.filter(c=>c.rule==='G01')).toEqual([])
  s.size=[1.6,.1,3];s.axes=['z','y','x']
  expect(run().issues.filter(c=>c.rule==='G01')).toEqual([])
  s.size=[1.6,1,3];s.category='长车'
  expect(run().issues).toContainEqual(expect.objectContaining({rule:'G01',id:i.id,status:'fail'}))
  const old=visualQuality(doc)
  expect(old.stage).toBe('graybox')
  expect(old.status).toBe('review')
  expect(old.issues.some(c=>c.code==='missing-sample')).toBe(true)
})

it('G02 reads the catalog mesh, import yaw, holder scale and versioned exception',()=>{
  const {doc,s,run}=fixture([part()])
  const root='../art-review/catalog/'
  const [asset,replacement]=JSON.parse(readFileSync(root+'assets.json','utf8')).assets
  const {id,bytes,sha256,license}=asset
  doc.models=new Map([[sha256+'.glb',readFileSync(root+'objects/'+sha256+'.glb')]])
  const art=JSON.parse(doc.data.get('art.json')!.toString())
  art.assets=[{id,bytes,sha256,license}];delete art.models;art.navigation=[{label:'试验',revision:1}]
  const p={asset:id,position:origin,bind:'piece',extent:2,yaw:90,pivot:'center',stretch:[1,1,1]}
  art.placements=[p]
  const measure=()=>{doc.data=new Map([['art.json',Buffer.from(JSON.stringify(art))]]);return run()}
  s.fit='uniform'
  const original=measure()
  expect(original.objects[0].size[2]/original.objects[0].size[0]).toBeCloseTo(asset.size[0]/asset.size[2],4)
  expect(original.issues.find(c=>c.code==='placement')).toBeUndefined()
  s.size=original.objects[0].natural
  p.yaw=37
  p.extent=1.3
  expect(measure().objects[0].specimenHash).toBe(original.objects[0].specimenHash)
  expect(measure().issues.filter(c=>c.rule==='G01')).toEqual([])
  p.stretch=[1,.3,1]
  expect(measure().objects[0].specimenHash).not.toBe(original.objects[0].specimenHash)
  expect(measure().issues.find(c=>c.code==='placement')?.status).toBe('fail')
  s.exceptions=[{kind:'stretch',reason:'弹性件',basis:'图纸',version:1}]
  expect(measure().issues.find(c=>c.code==='placement')).toBeUndefined()
  p.stretch=[1,1,1]
  p.asset=replacement.id
  art.assets=[{id:replacement.id,bytes:replacement.bytes,sha256:replacement.sha256,license:replacement.license}]
  const file=replacement.sha256+'.glb'
  doc.models=new Map([[file,readFileSync(root+'objects/'+file)]])
  expect(measure().objects[0].specimenHash).not.toBe(original.objects[0].specimenHash)
  s.version++
  expect(measure).toThrow('exception version')
})

it.each([2,4])('G03 G04 checks wheel dimensions separately from local axle direction on length %d',length=>{
  const wheel=(d:number,r=90)=>part([d,.12,d],[0,-.25,0],'cylinder',[0,0,r])
  const size:XYZ=[length,1,1]
  const check=(p:Part)=>{
    const {s,run}=fixture([part(size),p],body('car',size,origin,[0,78,20]))
    s.parts=[{index:1,label:'轮',diameter:.4,thickness:.12,along:'x',relativeTo:'y'}]
    return run().issues.filter(c=>c.rule==='G03'||c.rule==='G04')
  }
  expect(check(wheel(.4))).toEqual([])
  expect(check(wheel(.2)).map(c=>c.code)).toEqual(['diameter-x','diameter-z'])
  expect(check(wheel(.4,0)).map(c=>c.code)).toEqual(['local-y'])
})

it.each(['kinematic','dynamic','fixed'] as const)('G05 measures each %s foot independently of collider support',type=>{
  const spec=body('table',[1,1,1],[0,.6,0])
  spec.physics.type=type
  const feet=[-.4,.4].flatMap(x=>[-.4,.4].map(z=>part([.08,.6,.08],[x,-.2+.0567,z])))
  const {i,run}=fixture([part([1,.1,1],[0,.45,0]),...feet],spec,[body('ground',[5,.2,5])])
  i.contacts=feet.map((_,j)=>({part:j+1,support:'ground',surface:0,gap:0,tolerance:.002}))
  const checks=run().checks.filter(c=>c.code==='contact')
  expect(checks).toHaveLength(4)
  for(const c of checks){
    const evidence=c.evidence as {foot:XYZ,surface:XYZ,delta:number}
    expect(evidence.foot[1]).toBeCloseTo(.1567,6)
    expect(evidence.surface[1]).toBeCloseTo(.1,6)
    expect(evidence.delta).toBeCloseTo(.0567,6)
    expect(c.status).toBe(type==='dynamic'?'review':'fail')
  }
})

it('G05 accepts a tilted support and a suspended object, flags penetration',()=>{
  const slope:XYZ=[0,0,30]
  const spec=body('piece',unit,[-.3,Math.sqrt(.27),0],slope)
  const {s,i,run,plan}=fixture([part()],spec,[body('ramp',[4,.2,2],origin,slope)])
  plan.instances.push({id:'ramp',sample:'ramp'})
  plan.samples.push({...s,id:'ramp',category:'斜坡',size:[4,.2,2],exceptions:[{kind:'scenery',reason:'固定基座',basis:'场景图',version:1}]})
  i.contacts=[{part:0,support:'ramp',surface:0,gap:0,tolerance:.001}]
  expect(run().issues.filter(c=>c.rule==='G05')).toEqual([])
  spec.position=[-.2,.4,0]
  expect(run().issues.find(c=>c.code==='contact')?.status).toBe('fail')
  i.contacts=[]
  s.exceptions=[{kind:'suspended',reason:'挂灯',basis:'结构图',version:1}]
  expect(run().issues.filter(c=>c.rule==='G05')).toEqual([])
})

it('G06 checks transformed anchors including explicit clearance',()=>{
  const check=(x:number)=>{
    const {s,run}=fixture([part(),part([.1,.1,.1],[x,0,0],'torus',[0,0,90])])
    s.joints=[{a:0,b:1,anchorA:[.5,0,0],anchorB:[0,.05,0],gap:.01,tolerance:.002}]
    return run().issues.filter(c=>c.rule==='G06')
  }
  expect(check(.56)).toEqual([])
  expect(check(.6)[0].status).toBe('fail')
})

it('G06 scales procedural anchors once and keeps joint clearance in world metres',()=>{
  for(const scale of [.5,1,2]){
    const size:XYZ=[scale,scale,scale]
    const check=(gap:number)=>{
      const {s,i,run}=fixture([part(size),part(size,[scale+gap,0,0])],body('pair',size))
      i.scale=scale
      s.size=[2.01,1,1]
      s.joints=[{a:0,b:1,anchorA:[.5,0,0],anchorB:[-.5,0,0],gap:.01,tolerance:.001}]
      return run().issues.filter(c=>c.rule==='G06')
    }
    expect(check(.01)).toHaveLength(0)
    expect(check(.03).some(c=>c.status==='fail')).toBe(true)
  }
})

it('G08 keeps free movement and settlement-dependent exit evidence separate',()=>{
  const car=body('car',unit)
  car.physics.type='kinematic'
  car.behaviors=[{type:'drag',plane:'XZ'}]
  const {doc,i,run}=fixture([part()],car,[body('beam',[.1,.1,.1],[2,0,2])])
  doc.level.onWin=[{type:'showSuccess',motion:{target:'car',to:[4,0,2],seconds:1}}]
  const initial=run().checks.filter(c=>c.id==='car'&&c.rule==='G08')
  expect(initial.map(c=>c.code)).toEqual(['missing-path','exit-pose'])
  expect(initial.every(c=>c.status==='review')).toBe(true)
  i.path=[{position:[0,0,2]}]
  const exits=run().checks.filter(c=>c.id==='car'&&c.code==='sweep'&&(c.evidence as {source:string}).source==='exit')
  expect(exits).toContainEqual(expect.objectContaining({status:'review',
    evidence:expect.objectContaining({id:'beam',from:[0,0,2]})}))
  expect(exits.every(c=>c.status==='review')).toBe(true)
})

it('G07 compares signed proxy offsets, preserves declared simplifications and reports wrong picks',()=>{
  const {doc,plan,s,run}=fixture([part()])
  expect(run().issues.filter(c=>c.rule==='G07')).toEqual([])
  doc.level.objects[0].size=[1.1,1,.95]
  expect(run().issues.find(c=>c.code==='proxy')?.status).toBe('fail')
  s.proxyTolerance=.051
  s.exceptions=[{kind:'simplified',reason:'简化侧面',basis:'误差表',version:1}]
  const r=visualQuality(doc,plan,{hits:[{id:'piece',actual:'wall',tick:8}]})
  expect(r.issues.filter(c=>c.rule==='G07').map(c=>c.code)).toEqual(['pick'])
})

it('G08 finds a thin beam entirely between endpoints, excludes scenery and near misses',()=>{
  const box=body('car',unit,[-2,0,0]),beam=body('beam',[.001,.1,1],[.127,.45,0])
  box.physics.type='kinematic'
  const {i,run}=fixture([part()],box,[beam],[{parts:[part()]}])
  i.path=[{position:[2,0,0]}]
  const hit=run().issues.find(c=>c.code==='sweep')!
  expect(hit.status).toBe('fail')
  expect((hit.evidence as {first:number}).first).toBeCloseTo(.406625,5)
  beam.position=[.127,.55,0]
  expect(run().issues.filter(c=>c.rule==='G08')).toEqual([])
})

it('G08 detects an intermediate turn and leaves curved envelope overlaps for review',()=>{
  const long:XYZ=[4,.1,.1]
  const check=(shape:Part['shape'],at:XYZ)=>{
    const {i,run}=fixture([part(long,origin,shape)],body('bar',long),[body('wall',[.2,.2,.2],at)])
    i.path=[{position:origin,rotation:[0,90,0]}]
    return run().issues.filter(c=>c.code==='sweep'&&(c.evidence as {mode:string}).mode==='parts')
  }
  expect(check('box',[1,0,-1])[0].status).toBe('fail')
  expect(check('ball',[1,0,-1])[0].status).toBe('review')
  expect(check('box',[2,0,-2])).toEqual([])
})

it('G09 rejects author signatures and narrows invalidation to changed dependencies',()=>{
  const {doc,plan,s,i}=fixture([part()],body('lamp',unit,[0,1,0]),[body('stand'),body('other')])
  plan.stage='instance'
  i.contacts=[{part:0,support:'stand',surface:0,gap:0,tolerance:.001}]
  const original=visualQuality(doc,plan,{player:'one'})
  const previous=original.fingerprints
  expect(original.issues.some(c=>c.code==='unapproved')).toBe(true)
  expect(()=>visualQuality(doc,{...plan,approved:true})).toThrow('E_VISUAL')
  const changes=(player='one')=>visualQuality(doc,plan,{previous,player}).issues.filter(c=>c.code==='changed').map(c=>c.id)
  expect(changes()).toEqual([])
  s.version++
  expect(changes()).toEqual(['lamp'])
  s.version--
  doc.level.objects[1].position=[0,0,1]
  expect(changes()).toEqual(['lamp','stand'])
  expect(changes('two')).toEqual(['lamp','stand','other'])
})

it('fit uses a single scale and the rotated space, rejects licence, budget and proportion',()=>{
  const asset={id:'table',size:[2,1,1],tags:['家具'],roles:[],style:'wood',license:'CC0-1.0',
    sha256:'a'.repeat(64),bytes:20,triangles:2}
  const query={category:'家具',size:[4,2,2],space:[2,2,4],yaw:90,style:'wood',tolerance:.01,maxBytes:30}
  const {candidates,rejected}=fitMaterials([asset,{...asset,license:'unknown',bytes:31,size:[1,.1,1]}],query)
  expect(candidates[0].size).toEqual([4,2,2])
  expect(rejected[0].reasons).toEqual(expect.arrayContaining(['许可','预算','比例或 extent 范围']))
  expect(fitMaterials([asset],{...query,yaw:0}).candidates).toEqual([])
})

it('G03 measures track width in the reference frame despite a rotated parent',()=>{
  const {s,run}=fixture([part(),part([.2,.2,.2],[0,0,-.3]),part([.2,.2,.2],[0,0,.3])],
    body('cart',unit,origin,[8,45,0]))
  s.spacing=[{a:1,b:2,axis:'z',distance:.6,tolerance:.001}]
  expect(run().checks.find(c=>c.code==='spacing')?.status).toBe('measured')
  s.spacing[0].distance=.7
  expect(run().checks.find(c=>c.code==='spacing')?.status).toBe('fail')
})

it('G05 samples settled Rapier frames and keeps stale or absent observations unverified',async()=>{
  await R.init()
  const spec=body('piece',unit,[0,.85,0])
  spec.physics.type='dynamic'
  const {doc,plan,i}=fixture([part()],spec,[body('stand',[4,.2,4])])
  doc.level.winCondition={type:'at',target:'piece',position:[9,9,9],tolerance:.01}
  i.contacts=[{part:0,support:'stand',surface:0,gap:0,tolerance:.005}]
  const sim=simulate(doc.level)
  try{
    const frames=[sim.snapshot()]
    for(let tick=1;tick<=180;tick++){sim.step();if(tick>=150)frames.push(sim.snapshot())}
    const observation={frames,tick:sim.tick,dt:1/60,raw:{id:'study',revision:1},seed:doc.level.seed,
      projection:{left:0,top:0,width:390,height:844,matrix:new Matrix4().toArray()},viewport:{width:390,height:844}}
    const measured=()=>visualQuality(doc,plan,{observation})
    expect(measured().stableTick).toBe(180)
    expect(measured().issues.filter(c=>c.id==='piece'&&c.rule==='G05')).toEqual([])
    i.contacts[0].gap=.0567
    expect(measured().issues.find(c=>c.code==='contact')?.status).toBe('fail')
    observation.raw.revision++
    expect(measured().stableTick).toBeNull()
    expect(measured().issues.some(c=>c.code==='unstable')).toBe(true)
  }finally{sim.dispose()}
})

it('G05 G07 checks support proxy holes, excludes lifted waypoints and keeps visual contact independent',()=>{
  const floor=body('ledge',[4,.2,4])
  floor.physics.parts=[{shape:'box',size:[1,.2,4],offset:[-1.5,0,0]},{shape:'box',size:[1,.2,4],offset:[1.5,0,0]}]
  const {i,run}=fixture([part()],body('piece',unit,[0,.6,0]),[floor])
  i.contacts=[{part:0,support:'ledge',surface:0,gap:0,tolerance:.002}]
  i.path=[{position:[0,1,0],lifted:true},{position:[1.5,.6,0]}]
  const r=run()
  expect(r.checks.filter(c=>c.code==='contact').map(c=>c.status)).toEqual(['measured','measured'])
  expect(r.checks.filter(c=>c.code==='support-proxy').map(c=>c.status)).toEqual(['review','measured'])
})

it('G09 accepts only a matching external sample digest and changes only the altered instance',()=>{
  const {doc,plan,s}=fixture([part()],body('first'),[body('second',unit,[2,0,0])])
  plan.stage='instance'
  plan.instances.push({id:'second',sample:'form'})
  s.exceptions=[{kind:'suspended',version:1,basis:'支架图',reason:'两端固定'}]
  const original=visualQuality(doc,plan)
  const approved=[original.sampleHashes.form]
  expect(visualQuality(doc,plan,{approved}).status).toBe('measured')
  doc.level.objects[1].size=[2,1,1]
  const changed=visualQuality(doc,plan,{approved,previous:original.fingerprints})
  expect(changed.issues.map(c=>c.id)).toEqual(['second','second'])
  expect(changed.status).toBe('fail')
  s.reference='新版图纸'
  expect(visualQuality(doc,plan,{approved}).objects.every(o=>!o.approved)).toBe(true)
})

it('G08 allows a box to turn on a level floor, screens an invisible obstacle separately',()=>{
  const {doc,i,run}=fixture([part()],body('piece',unit,[0,.6,0]),[body('floor',[4,.2,4])])
  i.path=[{position:[0,.6,0],rotation:[0,90,0]}]
  expect(run().issues.filter(c=>c.rule==='G08')).toEqual([])
  doc.level.objects.push(body('invisible',[.2,.2,.2],[.68,.6,0]))
  const risks=run().issues.filter(c=>c.rule==='G08')
  expect(risks.map(c=>c.status)).toEqual(['review','fail'])
})

it('G09 specimen identity ignores id, pose and uniform size but binds the actual parts and their assembly',()=>{
  const original=fixture([part(),part([.2,.3,.4],[.45,.1,0],'cylinder',[0,90,0])])
  const sample=original.run().objects[0].specimenHash
  const scaled=(size:XYZ=[.6,.9,1.2],at:XYZ=[1.35,.3,0],shape:Part['shape']='cylinder',angle=90)=>{
    const {run}=fixture([part([3,3,3]),part(size,at,shape,[0,angle,0])],
      body('different',[3,3,3],[3,0,1],[1,2,3]))
    return run().objects[0].specimenHash
  }
  expect(scaled()).toBe(sample)
  expect(scaled([.6,.91,1.2])).not.toBe(sample)
  expect(scaled(undefined,[1.36,.3,0])).not.toBe(sample)
  expect(scaled(undefined,undefined,'cone')).not.toBe(sample)
  expect(scaled(undefined,undefined,undefined,91)).not.toBe(sample)
})

function railStudy(offset:XYZ,proxy:XYZ,turn:boolean){
  const spec=body('piece',[.1,.1,.1],[0,.15,0])
  spec.physics={type:'kinematic',parts:[{shape:'box',offset:proxy,size:[.1,.1,.1]}]}
  const study=fixture([part([.1,.1,.1],offset)],spec,[body('rail',[3,.2,.3])])
  study.i.contacts=[{part:0,support:'rail',surface:0,gap:0,tolerance:.002}]
  study.i.path=turn?[{position:[0,.15,0],rotation:[0,180,0]}]:[{position:[1,.15,0]}]
  return study
}

it('G05 reviews a turn that loses finite support between two supported endpoints',()=>{
  const {run}=railStudy([1,0,0],[1,0,0],true)
  const gaps=run().issues.filter(c=>c.rule==='G05'&&c.id==='piece')
  expect(gaps.some(c=>c.status==='review'&&(c.evidence as {inside:boolean}).inside===false)).toBe(true)
  expect(railStudy(origin,origin,true).run().issues.filter(c=>c.rule==='G05'&&c.id==='piece')).toEqual([])
})

it('G08 respects a declared foot tolerance only on its own support with a clear physical sweep',()=>{
  const {run,doc,i}=railStudy([0,-.0001,0],origin,false)
  expect(run().issues.filter(c=>c.rule==='G08')).toEqual([])
  doc.level.objects.push(body('barrier',[.05,.1,.1],[.5,.15,0]))
  expect(run().issues.some(c=>c.rule==='G08'&&c.status==='fail')).toBe(true)
  doc.level.objects.pop()
  i.contacts=[]
  expect(run().issues.some(c=>c.rule==='G08'&&c.status==='fail')).toBe(true)
  const blocked=railStudy([0,-.0001,0],[0,-.0001,0],false).run()
  expect(blocked.issues.some(c=>c.rule==='G08'&&c.status==='fail')).toBe(true)
  const deep=railStudy([0,-.003,0],origin,false).run()
  expect(deep.issues.some(c=>c.rule==='G08'&&c.status==='fail')).toBe(true)
})

it('fit separates partial matches, prioritizes the exact tag and minimizes the largest relative error',()=>{
  const asset={id:'mug',size:[2,1,1],tags:['cup'],roles:[],style:'cozy',license:'CC0-1.0',
    sha256:'a'.repeat(64),bytes:20,triangles:2}
  const rows=[{...asset,id:'cupcake',tags:[],size:[2,1.5,1]},asset]
  const query={category:' CUP ',size:[2,1.5,1],space:[4,4,4],tolerance:.4,maxBytes:50}
  const {candidates}=fitMaterials(rows,query)
  expect(candidates.map(c=>[c.id,c.partial])).toEqual([['mug',false],['cupcake',true]])
  expect(candidates[0].scale).toBeCloseTo(1.2)
  expect(candidates[0].error).toBeCloseTo(.2)
  expect(fitMaterials(rows,{...query,exact:true}).rejected).toEqual([{id:'cupcake',reasons:['类别']}])
  expect(fitMaterials(rows,{...query,space:[2.2,4,4]}).candidates[0].scale).toBeCloseTo(1.1)
})

it('G04 checks the signed world direction through both rotations, independent of measurement basis',()=>{
  const {i,run}=fixture([part(unit,origin,'box',[0,90,0])],body('sign',unit,origin,[0,90,0]))
  i.basisRotation=[90,0,0]
  i.facing={local:[0,0,1],world:[0,0,-1],angle:1,part:0}
  const check=()=>run().checks.find(c=>c.rule==='G04')
  expect(check()?.status).toBe('measured')
  i.facing.world=[0,0,1]
  expect(check()).toMatchObject({status:'fail',evidence:{actual:180}})
  i.facing.part=1
  expect(check()?.status).toBe('review')
  i.facing.world=origin
  expect(run).toThrow('E_VISUAL facing')
})

it('G07 does not credit a matching support beneath a second raised proxy',()=>{
  const ledge=body('ledge',[4,.2,4])
  ledge.physics.parts=[{shape:'box',size:ledge.size!,offset:origin},{shape:'box',size:[2,.1,2],offset:[0,.15,0]}]
  const {i,run}=fixture([part()],body('piece',unit,[0,.6,0]),[ledge])
  i.contacts=[{part:0,support:'ledge',surface:0,gap:0,tolerance:.001}]
  const check=()=>run().checks.find(c=>c.code==='support-proxy')
  expect(check()).toMatchObject({status:'review',evidence:{first:{path:'/physics/1'}}})
  ledge.physics.parts.pop()
  expect(check()?.status).toBe('measured')
})

it('G07 finds protrusions despite identical envelopes, and measures distance to the closest compound part',()=>{
  const o=body('block')
  const {run}=fixture([part()],o)
  for(const shape of ['ball','cylinder'] as const){
    o.physics.collider={shape,size:unit}
    const r=run()
    expect(r.issues.some(c=>c.code==='proxy')).toBe(false)
    const c=r.issues.find(c=>c.code==='vertex-distance')!
    expect(c.status).toBe('review')
    expect((c.evidence as {worst:number}).worst).toBeCloseTo((Math.sqrt(shape==='ball'?3:2)-1)/2)
  }
  delete o.physics.collider
  o.physics.parts=[{shape:'box',size:[.5,1,1],offset:[-.25,0,0]},{shape:'box',size:[.5,1,1],offset:[.25,0,0]}]
  expect(run().checks.find(c=>c.code==='vertex-distance')).toMatchObject({status:'measured',evidence:{worst:0}})
})

function insertion(){
  const peg=body('peg',[.2,.8,.2],[-2,.4,0])
  peg.physics.type='dynamic'
  const drag={type:'drag',plane:'XZ',gesture:'pushLift',canPush:true,liftMode:'vertical',carryHeight:2} as const
  const snap={type:'snap',position:[2,.5,0] as XYZ,radius:.5,heightTolerance:1.6,aimHeight:1,viaTop:true} as const
  peg.behaviors=[{...drag},snap]
  const slot=body('slot',[1,1,1],[2,.5,0])
  slot.physics.parts=[
    {shape:'box',size:[1,.1,1],offset:[0,-.45,0]},
    {shape:'box',size:[.1,1,1],offset:[-.45,0,0]},
    {shape:'box',size:[.1,1,1],offset:[.45,0,0]}
  ]
  const other=body('other',[.2,.8,.2],[0,.4,3])
  other.physics.type='dynamic'
  const target:XYZ=[0,.5,0]
  other.behaviors=[{type:'drag',plane:'XZ'},{type:'snap',position:target,radius:.5}]
  const study=fixture([part(peg.size)],peg,[slot,other])
  const art=JSON.parse(study.doc.data.get('art.json')!.toString())
  art.models[1].parts=slot.physics.parts.map(p=>part(p.size,p.offset))
  study.doc.data=new Map([['art.json',Buffer.from(JSON.stringify(art))]])
  const risks=()=>study.run().issues.filter(c=>c.id==='peg'&&c.rule==='G08')
  return {...study,slot,peg,risks,target}
}

it('G08 checks the real opening independently of the aggregate envelope and preserves required paths',()=>{
  const {risks,slot,i}=insertion()
  expect(risks().map(c=>c.code)).toEqual(['missing-path'])
  delete slot.physics.parts
  expect(risks()).toContainEqual(expect.objectContaining({status:'review',
    evidence:expect.objectContaining({mode:'proxies',source:'carry-snap',id:'slot',exact:true})}))
  i.path=[{position:[-2,2,0]},{position:[2,2,0]},{position:[2,.5,0]}]
  expect(risks()).toContainEqual(expect.objectContaining({status:'fail',
    evidence:expect.objectContaining({mode:'proxies',source:'path',id:'slot'})}))
})

it('G08 G09 tests the previously seated neighbor, lift adjustment and invalidation',()=>{
  const {risks,peg,target,doc,plan,run}=insertion()
  const drag=peg.behaviors!.find(b=>b.type==='drag')!
  const {fingerprints:previous}=run()
  target[1]=1.3
  expect(visualQuality(doc,plan,{previous}).issues.some(c=>c.id==='peg'&&c.code==='changed')).toBe(true)
  expect(risks()).toContainEqual(expect.objectContaining({status:'review',
    evidence:expect.objectContaining({source:'carry-snap',id:'other',snapped:true,segment:1})}))
  drag.carryHeight=2.3
  expect(risks().map(c=>c.code)).toEqual(['missing-path','snap-height'])
  drag.carryHeight=.5
  expect(risks().find(c=>c.code==='snap-height')?.status).toBe('review')
})
