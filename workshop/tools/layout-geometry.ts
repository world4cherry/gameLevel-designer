import {Box3,Euler,Matrix4,Quaternion,Vector3} from 'three'
import {createHash} from 'node:crypto'
import registry from '../contracts/registry.json'
import {validateArt} from '../contracts/art'
import {miniature,type Model} from '../player/miniatures'
import type {Level,Spec,XYZ} from '../engine/types'

export type LayoutSource={level:Level,data:ReadonlyMap<string,Buffer>,models:ReadonlyMap<string,Buffer>}
export type Bounds={min:XYZ,max:XYZ}
export const zero:XYZ=[0,0,0]
const one:XYZ=[1,1,1]
const vec=(v:XYZ)=>new Vector3(...v)
export const bounds=(box:Box3):Bounds=>({min:box.min.toArray(),max:box.max.toArray()})
const box=(b:Bounds)=>new Box3(vec(b.min),vec(b.max))
export const centered=(at:XYZ,size:XYZ)=>bounds(new Box3().setFromCenterAndSize(vec(at),vec(size)))
export const orientation=([x,y,z]:XYZ=zero)=>{
  const d=Math.PI/180
  return new Quaternion().setFromEuler(new Euler(x*d,y*d,z*d,'XYZ'))
}
const transform=(position:XYZ,q:Quaternion,scale:XYZ=one)=>new Matrix4().compose(vec(position),q,vec(scale))
const template=(o:Spec)=>registry.find(c=>c.id+'@'+c.version===o.prefab)!.geometry!

// Mirror engine/world.spawn. Offsets are body local, even for a rotated compound.
export function bodyGeometry(o:Spec,q=orientation(o.rotation)){
  const geometry=template(o)
  const size=o.size??geometry.size as XYZ
  const source=o.physics.parts?'physics.parts':o.physics.collider?'physics.collider':o.size?'size':'registry'
  const parts=o.physics.parts??[{shape:o.physics.collider?.shape??geometry.collider,
    size:o.physics.collider?.size??size,offset:zero}]
  const aggregate=new Box3()
  const colliders=parts.map(({shape,size,offset},index)=>{
    const center=vec(offset).applyQuaternion(q).add(vec(o.position))
    const r=size[0]/2
    const axis=new Vector3(0,1,0).applyQuaternion(q)
    const span=(a:number)=>size[1]*Math.abs(a)+2*r*Math.sqrt(Math.max(0,1-a*a))
    const world=shape==='box'?box(centered(zero,size)).applyMatrix4(transform(center.toArray(),q))
      :new Box3().setFromCenterAndSize(center,shape==='ball'?new Vector3(2*r,2*r,2*r):
        new Vector3(span(axis.x),span(axis.y),span(axis.z)))
    aggregate.union(world)
    return {index,shape,size,offset,center:center.toArray(),world:bounds(world)}
  })
  return {id:o.id,position:o.position,rotation:o.rotation??zero,orientation:q.toArray(),
    source,prefab:o.prefab,colliders,world:bounds(aggregate)}
}
export type Body=ReturnType<typeof bodyGeometry>

// Only read verified, static catalog GLBs. No URL resolution or image decoding.
// Transform every POSITION (including interleaved buffers), like setFromObject(model,true).
export type Primitive={path:string,matrix:Matrix4,points:Float32Array}
export function glbBounds(bytes:Buffer,sha:string,collect?:(primitive:Primitive)=>void){
  if(createHash('sha256').update(bytes).digest('hex')!==sha)throw Error('E_HASH /models/'+sha)
  const end=20+bytes.readUInt32LE(12),g=JSON.parse(bytes.toString('utf8',20,end))
  const fail=()=>{throw Error('E_MODEL /models/'+sha+' 需要目录内静态 float32 POSITION')}
  if(g.extensionsRequired?.length||g.buffers.length!==1||g.buffers[0].uri||bytes.readUInt32LE(end+4)!==0x004e4942)fail()
  const result=new Box3(),point=new Vector3()
  function visit(index:number,parent:Matrix4,path=''){
    path+='/nodes/'+index
    const n=g.nodes[index]
    if(n.skin!==undefined||n.extensions?.EXT_mesh_gpu_instancing)fail()
    const local=n.matrix?new Matrix4().fromArray(n.matrix):
      transform(n.translation??zero,new Quaternion().fromArray(n.rotation??[0,0,0,1]),n.scale??one)
    const matrix=parent.clone().multiply(local)
    for(const [j,p] of (g.meshes[n.mesh]?.primitives??[]).entries()){
      const a=g.accessors[p.attributes.POSITION],v=g.bufferViews[a.bufferView]
      if(p.targets||!v||a.sparse||a.componentType!==5126||a.type!=='VEC3'||v.buffer!==0)fail()
      const points=collect?new Float32Array(a.count*3):null
      let at=end+8+(v.byteOffset??0)+(a.byteOffset??0)
      for(let i=0;i<a.count;i++,at+=v.byteStride??12){
        point.set(bytes.readFloatLE(at),bytes.readFloatLE(at+4),bytes.readFloatLE(at+8))
        if(points)point.toArray(points,i*3)
        result.expandByPoint(point.applyMatrix4(matrix))
      }
      if(points)collect!({path:path+'/primitives/'+j,matrix,points})
    }
    for(const child of n.children??[])visit(child,matrix,path)
  }
  for(const index of g.scenes[g.scene??0].nodes)visit(index,new Matrix4())
  if(result.isEmpty()||!Number.isFinite(result.getSize(point).length())||!point.length())fail()
  return result
}

type Placement={asset:string,position:XYZ,bind?:string,extent:number,yaw:number,pivot:'center'|'base'|'top',stretch?:XYZ}
type Art={assets:{id:string,sha256:string}[],placements:Placement[],models?:Model[],palette:unknown}
type Visual={path:string,bind:string|null,local:Bounds,details:object}

export function visuals(doc:LayoutSource,tick:number,collect?:(sha:string,p:Primitive)=>void){
  const out:Visual[]=[]
  if(!doc.level.scene.art){
    doc.level.objects.forEach((o,i)=>{
      const size=o.size??template(o).size as XYZ
      out.push({path:'/objects/'+i,bind:o.id,local:centered(zero,size),
        details:{source:'prefab nominal size',size,color:o.color??null}})
    })
    return out
  }
  const art:Art=JSON.parse(doc.data.get('art.json')!.toString('utf8').replace(/^\uFEFF/,''))
  validateArt(art,doc.level)
  const cache=new Map<string,Box3>()
  art.placements.forEach((p,i)=>{
    const sha=art.assets.find(a=>a.id===p.asset)!.sha256
    if(!cache.has(sha))cache.set(sha,glbBounds(doc.models.get(sha+'.glb')!,sha,collect?p=>collect(sha,p):undefined))
    const raw=cache.get(sha)!,size=raw.getSize(new Vector3()),pivot=raw.getCenter(new Vector3())
    if(p.pivot==='base')pivot.y=raw.min.y
    if(p.pivot==='top')pivot.y=raw.max.y
    const scale=vec(p.stretch??one).multiplyScalar(p.extent/Math.max(...size.toArray())).toArray()
    const toLocal=transform(p.position,orientation([0,p.yaw,0]),scale).multiply(new Matrix4().makeTranslation(pivot.clone().negate()))
    out.push({path:'/placements/'+i,bind:p.bind??null,local:bounds(raw.clone().applyMatrix4(toLocal)),
      details:{...p,sha,raw:bounds(raw),pivotPoint:pivot.toArray(),scale,toLocal:toLocal.toArray()}})
  })
  art.models?.forEach((model,i)=>{
    const group=miniature(model)
    group.traverse(o=>{
      const f=o.userData.flutter
      if(f)o.rotation.z=f.start+f.amplitude*Math.sin(tick*.63)
    })
    out.push({path:'/models/'+i,bind:model.bind??null,local:bounds(new Box3().setFromObject(group,true)),
      details:{source:'miniature',tick,parts:model.parts}})
  })
  return out
}

export function worldVisuals(models:Visual[],bodies:Body[]){
  return models.map(model=>{
    const body=bodies.find(o=>o.id===model.bind)
    const matrix=body?transform(body.position,new Quaternion().fromArray(body.orientation)):new Matrix4()
    return {...model,toWorld:matrix.toArray(),world:bounds(box(model.local).applyMatrix4(matrix))}
  })
}

