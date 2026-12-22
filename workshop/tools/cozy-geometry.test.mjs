// Check the delivered meshes, including yaw and pivot. Transforming the raw
// bounding box instead of each vertex overestimates the rotated mug handle.
import {globSync,readFileSync} from 'node:fs'
import {it,expect} from 'vitest'
import {Box3,Matrix4,Vector3} from 'three'
import {bodyGeometry,visuals} from './layout-geometry.ts'
import {visualQuality} from './visual-quality.ts'

const read=file=>JSON.parse(readFileSync(file))
const layouts=globSync('../production/levels/*/*/layout.json').sort()
const zero=[0,0,0]

it('Cozy carry poses screen both orders of insertion at current and previously obstructed heights',()=>{
  const dir='../production/levels/L01/6/'
  const level=read(dir+'level.json'),{assets}=read(dir+'art.json')
  const data=new Map([['art.json',readFileSync(dir+'art.json')]])
  const models=new Map(assets.map(({sha256})=>[sha256+'.glb',readFileSync('../production/models/'+sha256+'.glb')]))
  const horizontal=()=>visualQuality({level,data,models}).issues.filter(c=>
    c.code==='sweep'&&c.evidence.source==='carry-snap'&&c.evidence.segment===1&&c.evidence.snapped)
  expect(horizontal()).toEqual([])
  // Simulate the previous height in memory only. The actual gestures still
  // need replay because this straight line is one possible approach.
  for(const o of level.objects)if(o.behaviors?.some(b=>b.type==='snap'&&b.viaTop))
    o.behaviors.find(b=>b.type==='drag').carryHeight=2.22
  const risks=horizontal()
  for(const [id,other] of [['pen-gold','pen-plum'],['pen-plum','pen-gold']])
    for(const mode of ['parts','proxies'])
      expect(risks).toContainEqual(expect.objectContaining({id,status:'review',evidence:expect.objectContaining({id:other,mode})}))
})

it.each(layouts)('Cozy mesh and physical envelope of %s',file=>{
  const dir=file.slice(0,-'layout.json'.length)
  const level=read(dir+'level.json'),layout=read(file)
  const data=new Map([['art.json',readFileSync(dir+'art.json')]])
  const {assets,...art}=read(dir+'art.json')
  expect(art).toEqual(layout)
  const models=new Map(assets.map(({sha256})=>[sha256+'.glb',readFileSync('../production/models/'+sha256+'.glb')]))
  const meshes=new Map()
  const views=visuals({level,data,models},0,(sha,p)=>{
    if(!meshes.has(sha))meshes.set(sha,[])
    meshes.get(sha).push(p)
  })
  const point=new Vector3()
  for(const {details,bind} of views){
    if(!details.sha)continue
    const {asset,sha,scale,toLocal}=details
    // Flat construction pieces, goal markers and fitted book covers have
    // intentional authored proportions. Figurines must keep their native ratio.
    if(/\/(locomotive|cute-bee|baby-bottle|mug|teddy-bear|potted-cactus|marble|apple|burger)@/.test(asset))
      expect(Math.max(...scale)/Math.min(...scale),asset).toBeCloseTo(1,5)
    if(!bind)continue
    const spec=level.objects.find(o=>o.id===bind)
    const {world,colliders}=bodyGeometry({...spec,position:zero,rotation:zero})
    const actual=new Box3()
    for(const {points,matrix} of meshes.get(sha)){
      const pose=new Matrix4().fromArray(toLocal).multiply(matrix)
      for(let i=0;i<points.length;i+=3)actual.expandByPoint(point.fromArray(points,i).applyMatrix4(pose))
    }
    for(const edge of ['min','max'])actual[edge].toArray().forEach((v,i)=>{
      expect(Math.abs(v-world[edge][i]),bind+' '+edge+' '+i).toBeLessThan(.05)
    })
    if(asset.includes('/block-'))expect(colliders[0].shape).toBe('box')
    if(asset.includes('/marble@'))expect(colliders[0].shape).toBe('ball')
    if(asset.includes('/baby-bottle@')){
      expect(colliders[0].shape).toBe('cylinder')
      expect(Math.abs(spec.rotation[2])).toBe(90)
    }
    if(level.id==='L01'&&bind.startsWith('pen-')){
      const snap=spec.behaviors.find(b=>b.type==='snap')
      const target=level.winCondition.child.children.find(c=>c.type==='at'&&c.target===bind)
      expect(snap.position).toEqual(target.position)
      const cup=level.objects.find(o=>o.id.startsWith('cup-')&&o.position[0]===snap.position[0])
      // Legacy pots are decoration. Their inner seat is at .10903 m and
      // positions are authored to whole cm, rounding upwards for clearance.
      const seat=cup?bodyGeometry(cup).colliders.find(c=>c.offset[0]===0&&c.offset[2]===0).world.max[1]:.10903
      const expected=cup?seat:Math.ceil(seat*100)/100
      expect(snap.position[1]+actual.min.y).toBeCloseTo(expected,3)
    }
  }
})
