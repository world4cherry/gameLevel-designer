import {Box3,Matrix4,Mesh,Quaternion,Vector3} from 'three'
import type {Spec,XYZ} from '../engine/types'
import {miniature,type Model} from '../player/miniatures'
import {bodyGeometry,orientation,visuals,zero,type LayoutSource,type Primitive} from './layout-geometry'

export const vec=(p:XYZ)=>new Vector3(...p)
export const unit=[new Vector3(1,0,0),new Vector3(0,1,0),new Vector3(0,0,1)]
export const pose=(position:XYZ=zero,q=new Quaternion())=>new Matrix4().compose(vec(position),q,new Vector3(1,1,1))
export const dimensions=(b:Box3)=>b.getSize(new Vector3()).toArray()
const boxCorners=(b:Box3)=>{
  const a=[]
  for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])a.push(x,y,z)
  return new Float32Array(a)
}
export type Piece=Primitive&{shape:string,solid:boolean,animated?:boolean,source:Box3}
export type Item={
  id:string,path:string,spec?:Spec,details:object,parts:Piece[],proxies:Piece[],
  nominal:boolean,placement?:{scale:XYZ,yaw:number,sha:string}
}
type ModelPart=Model['parts'][number]
function piece(p:Primitive,shape:string,solid:boolean,animated=false):Piece{
  return {...p,shape,solid,animated,source:new Box3().setFromArray(p.points)}
}
function partGeometry(p:ModelPart,path:string,tick:number){
  // Use exactly the player's tessellation, before baking the pose into its merged batch.
  const model=miniature({parts:[{...p,at:zero,rotation:zero,flutter:0}]})
  const mesh=model.children[0] as Mesh
  const points=mesh.geometry.getAttribute('position').array as Float32Array
  mesh.geometry.dispose()
  for(const m of [mesh.material].flat())m.dispose()
  const [x,y,z]=p.rotation??zero
  const q=orientation([x,y,z+(p.flutter??0)*Math.sin(tick*.63)])
  return piece({path,points,matrix:pose(p.at,q)},p.shape,p.shape==='box'&&!p.radius,!!p.flutter)
}
function proxies(o:Spec):Piece[]{
  return bodyGeometry({...o,position:zero,rotation:zero}).colliders.map(c=>{
    const {min,max}=c.world
    return piece({path:'/physics/'+c.index,matrix:pose(),points:boxCorners(new Box3(vec(min),vec(max)))},c.shape,c.shape==='box')
  })
}

export function geometry(doc:LayoutSource,tick=0){
  const imports=new Map<string,Primitive[]>(),items=new Map<string,Item>()
  const models=visuals(doc,tick,(sha,p)=>{
    if(!imports.has(sha))imports.set(sha,[])
    imports.get(sha)!.push(p)
  })
  for(const m of models){
    const {path,bind,details}=m,id=bind??path
    const spec=doc.level.objects.find(o=>o.id===bind)
    const base={id,path,spec,details,proxies:spec?proxies(spec):[]}
    if('sha' in details){
      const d=details as {sha:string,scale:XYZ,yaw:number,toLocal:number[]}
      const parent=new Matrix4().fromArray(d.toLocal)
      const parts=imports.get(d.sha)!.map(p=>piece({...p,path:path+p.path,matrix:parent.clone().multiply(p.matrix)},'mesh',false))
      items.set(id,{...base,parts,nominal:false,placement:{scale:d.scale,yaw:d.yaw,sha:d.sha}})
    }else if('parts' in details){
      const parts=(details.parts as ModelPart[]).map((p,i)=>partGeometry(p,path+'/parts/'+i,tick))
      items.set(id,{...base,parts,nominal:false})
    }else{
      const points=boxCorners(new Box3(vec(m.local.min),vec(m.local.max)))
      items.set(id,{...base,parts:[piece({path,points,matrix:pose()},'prefab',false)],nominal:true})
    }
  }
  // Invisible physics still constrains a sweep, but does not require a visual sample.
  for(const spec of doc.level.objects)if(!items.has(spec.id)){
    items.set(spec.id,{id:spec.id,path:'/objects/'+spec.id,spec,details:{},proxies:proxies(spec),parts:[],nominal:false})
  }
  return items
}

export function envelope(parts:Piece[],transform=pose()){
  const box=new Box3(),p=new Vector3()
  for(const part of parts){
    const matrix=transform.clone().multiply(part.matrix)
    for(let i=0;i<part.points.length;i+=3)box.expandByPoint(p.fromArray(part.points,i).applyMatrix4(matrix))
  }
  return box
}

// Physical primitives are axis-aligned in body space. Compare vertices
// against their union, not against the empty corners of its bounding box.
export function proxyCoverage({parts,proxies}:Item){
  const shapes=proxies.map(({source,shape,path})=>({
    source,shape,path,center:source.getCenter(new Vector3()),half:source.getSize(new Vector3()).multiplyScalar(.5)
  }))
  const p=new Vector3()
  let total=0,worst=0,example
  for(const part of parts){
    for(let j=0;j<part.points.length;j+=3){
      p.fromArray(part.points,j).applyMatrix4(part.matrix)
      let nearest=Infinity,path=''
      for(const shape of shapes){
        const {center,half}=shape
        const d=shape.shape==='box'?shape.source.distanceToPoint(p):
          shape.shape==='ball'?Math.max(0,p.distanceTo(center)-half.x):
          Math.hypot(Math.max(0,Math.hypot(p.x-center.x,p.z-center.z)-half.x),
            Math.max(0,Math.abs(p.y-center.y)-half.y))
        if(d<nearest){nearest=d;path=shape.path}
        if(!nearest)break
      }
      total++
      if(nearest>worst){
        worst=nearest
        example={point:p.toArray(),part:part.path,index:j/3,proxy:path}
      }
    }
  }
  return {total,worst,example}
}
export function directions(m:Matrix4){
  return unit.map(v=>v.clone().transformDirection(m))
}
export function magnitudes(m:Matrix4){
  return unit.map((_,i)=>new Vector3().setFromMatrixColumn(m,i).length())
}

// Project each vertex along the support normal. An edge or patch may contain
// several lowest vertices. Only accept a witness above the finite top face.
export function contact(foot:Piece,world:Matrix4,surface:Piece,supportWorld:Matrix4){
  const plane=supportWorld.clone().multiply(surface.matrix)
  const normal=directions(plane)[1]
  const top=surface.source.getCenter(new Vector3()).setY(surface.source.max.y).applyMatrix4(plane)
  const inverse=plane.clone().invert()
  const matrix=world.clone().multiply(foot.matrix)
  const v=new Vector3(),center=new Vector3(),probe=new Vector3()
  const above=(v:Vector3)=>{
    const {x,z}=probe.copy(v).applyMatrix4(inverse),{min,max}=surface.source
    return x>=min.x-1e-6&&x<=max.x+1e-6&&z>=min.z-1e-6&&z<=max.z+1e-6
  }
  let low=Infinity,count=0
  const witness=new Vector3()
  let found=false
  for(let i=0;i<foot.points.length;i+=3){
    v.fromArray(foot.points,i).applyMatrix4(matrix)
    const d=v.dot(normal)
    if(d<low-1e-7){low=d;center.set(0,0,0);count=0;found=false}
    if(Math.abs(d-low)<1e-7){
      center.add(v);count++
      if(!found&&above(v)){witness.copy(v);found=true}
    }
  }
  center.divideScalar(count)
  if(!found)witness.copy(center)
  const gap=low-top.dot(normal)
  return {gap,foot:witness.toArray(),surface:witness.clone().addScaledVector(normal,-gap).toArray(),
    normal:normal.toArray(),inside:found||above(center),
    exact:surface.solid&&normal.y>1e-6&&(found||!['mesh','ring','torus'].includes(foot.shape))}
}

type Oriented={center:Vector3,half:Vector3[],axes:Vector3[]}
function oriented(part:Piece,body:Matrix4):Oriented{
  const m=body.clone().multiply(part.matrix),axes=directions(m)
  const half=magnitudes(m).map((n,i)=>axes[i].clone().multiplyScalar(n*dimensions(part.source)[i]/2))
  return {center:part.source.getCenter(new Vector3()).applyMatrix4(m),half,axes}
}
const extent=(b:Oriented,v:Vector3)=>b.half.reduce((n,a)=>n+Math.abs(a.dot(v)),0)

// Continuous separating-axis test for a translating box. The interval is
// open at touching faces. Non-box envelopes are screening evidence only.
function interval(a:Oriented,b:Oriented,travel:Vector3,padding?:(axis:Vector3)=>number){
  let first=0,last=1
  const delta=a.center.clone().sub(b.center)
  const axes=[...a.axes,...b.axes,...a.axes.flatMap(x=>b.axes.map(y=>x.clone().cross(y)))]
  for(const n of axes){
    if(n.lengthSq()<1e-12)continue
    n.normalize()
    const r=extent(a,n)+extent(b,n)+(padding?.(n)??0)-1e-6
    const d=delta.dot(n),v=travel.dot(n)
    if(Math.abs(v)<1e-10){if(Math.abs(d)>=r)return;continue}
    const lo=(-r-d)/v,hi=(r-d)/v
    first=Math.max(first,Math.min(lo,hi));last=Math.min(last,Math.max(lo,hi))
    if(first>=last)return
  }
  return {first,last}
}

export type Pose={position:XYZ,q:Quaternion}
// A rigid translation preserves a convex contact patch under interpolation.
// For a turn about the plane normal, the gap is still linear. Bound the
// witness point's entire orbit in the finite top face, not only its endpoints.
export function supportedAlong(foot:Piece,surface:Piece,base:Matrix4,from:Pose,to:Pose,
  start:ReturnType<typeof contact>,end:ReturnType<typeof contact>){
  if(!start.inside||!end.inside||!start.exact||!end.exact||foot.animated||surface.animated)return false
  const normal=vec(start.normal)
  const turning=from.q.angleTo(to.q)>1e-7
  if(!turning&&foot.solid)return true
  if(turning){
    const delta=to.q.clone().multiply(from.q.clone().invert())
    const axis=new Vector3(delta.x,delta.y,delta.z).normalize()
    if(axis.cross(normal).length()>1e-8)return false
  }
  const inverse=base.clone().multiply(surface.matrix).invert()
  const local=vec(start.foot).sub(vec(from.position))
  const radius=turning?local.clone().cross(normal).length():0
  for(const position of [from.position,to.position]){
    const center=vec(position)
    if(!turning)center.add(local)
    const {x,z}=center.applyMatrix4(inverse),{min,max}=surface.source
    if(x-radius<min.x-1e-6||x+radius>max.x+1e-6||z-radius<min.z-1e-6||z+radius>max.z+1e-6)return false
  }
  return true
}

export function sweep(moving:Piece,from:Pose,to:Pose,fixed:Piece,obstacle:Matrix4){
  const b=oriented(fixed,obstacle),travel=vec(to.position).sub(vec(from.position))
  const angle=from.q.angleTo(to.q)
  const exact=moving.solid&&fixed.solid&&!moving.animated&&!fixed.animated
  const at=(t:number)=>oriented(moving,pose(vec(from.position).addScaledVector(travel,t).toArray(),from.q.clone().slerp(to.q,t)))
  if(angle<1e-7){
    const hit=interval(at(0),b,travel)
    return hit&&{...hit,exact}
  }
  // On a turn, bound drift of every point between samples by arc length.
  // A possible between-frame overlap is never promoted to a collision.
  const count=Math.ceil(angle*90/Math.PI),local=oriented(moving,pose())
  const turn=to.q.clone().multiply(from.q.clone().invert())
  const axis=new Vector3(turn.x,turn.y,turn.z).normalize()
  const arc=angle*(local.center.length()+local.half.reduce((n,h)=>n+h.length(),0))
  // A level yaw cannot cause drift into a floor that is exactly touching.
  const drift=(n:Vector3)=>(Math.abs(travel.dot(n))+arc*Math.sqrt(Math.max(0,1-axis.dot(n)**2)))/(2*count)
  let risk
  for(let i=0;i<=count;i++){
    const t=i/count,a=at(t)
    if(interval(a,b,new Vector3()))return {first:t,last:t,exact}
    if(!risk&&interval(a,b,new Vector3(),drift))risk={first:Math.max(0,t-.5/count),last:Math.min(1,t+.5/count),exact:false}
  }
  return risk
}
