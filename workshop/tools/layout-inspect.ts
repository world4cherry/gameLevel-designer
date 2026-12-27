import {Box3,Matrix4,Quaternion,Ray,Vector3,Vector4} from 'three'
import type {Sim} from '../engine/world'
import type {Level,Spec,XYZ} from '../engine/types'
import {bodyGeometry,centered,orientation,visuals,worldVisuals,type Body,type Bounds,type LayoutSource} from './layout-geometry'
import {framingCoverage} from './framing-coverage'

type Frame=ReturnType<Sim['snapshot']>
type Rect={left:number,top:number,width:number,height:number}
type Camera={projection:Rect&{matrix:number[]},viewport:{width:number,height:number},
  visible:Record<string,boolean>,orbit?:unknown,visuals?:unknown,ui?:(Rect&{label:string,control?:boolean})[]}
type Observation=Camera & {frames:Frame[],raw?:{id:string,revision:number},tick?:number,dt?:number,seed?:number}
export type Issue={phase:'initial'|'stable'|'ui',severity:'error'|'review',code:string,id:string,evidence:unknown}
const valid=(a:unknown,n=3):a is number[]=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite)
const distance=(a:number[],b:number[])=>Math.hypot(...a.map((v,i)=>v-b[i]))
const close=(a:number[],b:number[])=>valid(a,b.length)&&distance(a,b)<=.00005
const quat=(q:number[])=>new Quaternion().fromArray(q).normalize()
const rotationValid=(q:number[])=>valid(q,4)&&Math.abs(Math.hypot(...q)-1)<.00001
export const thresholds={ticks:30,dt:1/60,linear:.05,angular:.1,travel:.005,turn:.01,
  contactGap:.005,touchCSS:44}

function specs(level:Level):Spec[]{
  return level.objects.some(o=>o.physics.type==='fixed')?level.objects:[...level.objects,
    {id:'$base',position:[0,-.25,0],size:[8,.5,7],physics:{type:'fixed'},prefab:'box@1'}]
}
function frameMatches(f:Frame,level:Level,objects:Spec[],first:boolean){
  return f?.sensors?.length===level.zones.length&&level.zones.every((z,i)=>{
    const sensor=f.sensors[i]
    return sensor?.sensor&&sensor.enabled&&sensor.id===z.id&&close(sensor.center,z.center)&&close(sensor.size,z.size)
  })&&Array.isArray(f.contacts)&&Array.isArray(f.objects)&&f.objects.length===objects.length&&objects.every((spec,i)=>{
    const o=f.objects[i]
    if(!o||o.id!==spec.id||!o.present||!o.enabled||!o.alive||o.dragging||o.resetting||
       !valid(o.position)||!valid(o.rotation)||!rotationValid(o.orientation)||!valid(o.velocity)||!valid(o.angularVelocity)||
       !valid(o.worldCom)||!Array.isArray(o.zones))return false
    const q=quat(o.orientation)
    if((first||spec.physics.type==='fixed')&&(!close(o.position,spec.position)||q.angleTo(orientation(spec.rotation))>.00005))return false
    const expected=bodyGeometry({...spec,position:o.position},q)
    return o.colliders?.length===expected.colliders.length&&expected.colliders.every((part,j)=>{
      const c=o.colliders[j]
      return c?.present&&c.enabled&&c.sensor===false&&part.shape===c.shape&&close(c.size,part.size)&&
        close(c.offset,part.offset)&&!!c.position&&close(c.position,part.center)&&!!c.orientation&&
        rotationValid(c.orientation)&&q.angleTo(quat(c.orientation))<.00005
    })
  })
}
export function stability(level:Level,obs?:Observation){
  const objects=specs(level)
  if(!obs)return '未提供物理帧'
  if(obs.raw?.id!==level.id||obs.raw.revision!==level.revision||obs.seed!==level.seed||
     obs.dt!==thresholds.dt)return '实跑身份或步长不符'
  if(!Array.isArray(obs.frames)||obs.frames.length<thresholds.ticks+1)return '物理帧不足'
  const rows=obs.frames.slice(-thresholds.ticks-1),first=obs.frames[0],last=rows.at(-1)!
  if(first?.tick!==0||!frameMatches(first,level,objects,true))return '缺少匹配的初态'
  if(obs.tick!==last?.tick)return '末帧与采样步不符'
  for(const [i,row] of rows.entries()){
    if(!Number.isSafeInteger(row?.tick)||row.tick<0||row.tick!==rows[0].tick+i||
      !frameMatches(row,level,objects,false)||row.events!==0||row.actionCount!==0)return '物理帧不连续、失效或已有操作或结算'
    for(const [j,o] of row.objects.entries()){
      const start=rows[0].objects[j]
      if(Math.hypot(...o.velocity)>thresholds.linear||Math.hypot(...o.angularVelocity)>thresholds.angular||
         distance(o.position,start.position)>thresholds.travel||quat(o.orientation).angleTo(quat(start.orientation))>thresholds.turn)
        return '仍在运动 '+o.id+' tick='+row.tick
    }
  }
  return null
}

const validRect=(r:Rect)=>r&&valid([r.left,r.top,r.width,r.height],4)&&r.width>0&&r.height>0
export function observation(data:unknown){
  if(data===undefined)return
  const o=data as Observation,p=o?.projection
  if(!validRect(p)||!valid(p.matrix,16)||!new Matrix4().fromArray(p.matrix).determinant()||
     !validRect({...o.viewport,left:0,top:0})||o.ui&&(!Array.isArray(o.ui)||!o.ui.every(r=>validRect(r)&&typeof r.label==='string')))
    throw Error('E_CAMERA /observation projection, viewport or ui')
  return o
}

function project({min,max}:Bounds,{projection:p,viewport}:Camera,framed:boolean){
  const m=new Matrix4().fromArray(p.matrix)
  const corners:Vector4[]=[]
  for(const x of [min[0],max[0]])for(const y of [min[1],max[1]])for(const z of [min[2],max[2]]){
    corners.push(new Vector4(x,y,z,1).applyMatrix4(m))
  }
  // A box can cross the eye while part of it is visible. Intersect its
  // twelve edges with the depth slab before projecting its conservative
  // bounds. Keep legacy inspection records reproducible as originally read.
  const visible=framed?corners.filter(v=>v.w>0&&Math.abs(v.z)<=v.w):corners
  const depthClipped=visible.length<corners.length
  if(depthClipped){
    for(const [i,a] of corners.entries())for(const bit of [1,2,4]){
      if(i&bit)continue
      const b=corners[i+bit]
      for(const sign of [-1,1]){
        const from=a.w+sign*a.z,to=b.w+sign*b.z
        if(from*to>=0)continue
        const v=a.clone().lerp(b,from/(from-to))
        if(v.w>0)visible.push(v)
      }
    }
    if(!visible.length)return {left:p.left,top:p.top,width:0,height:0,near:0,far:0,clipped:true,outside:true}
  }
  if(visible.some(v=>v.w<=0))return null
  const points=visible.map(v=>[p.left+(1+v.x/v.w)*p.width/2,p.top+(1-v.y/v.w)*p.height/2,
    framed?Math.max(-1,Math.min(1,v.z/v.w)):v.z/v.w])
  if(!points.flat().every(Number.isFinite))return null
  const lo=(i:number)=>Math.min(...points.map(v=>v[i])),hi=(i:number)=>Math.max(...points.map(v=>v[i]))
  const left=Math.max(0,p.left,lo(0)),top=Math.max(0,p.top,lo(1))
  const right=Math.min(viewport.width,p.left+p.width,hi(0)),bottom=Math.min(viewport.height,p.top+p.height,hi(1))
  const width=Math.max(0,right-left),height=Math.max(0,bottom-top)
  return {left,top,width,height,near:lo(2),far:hi(2),outside:!width||!height||lo(2)>1||hi(2)<-1,
    clipped:depthClipped||lo(0)<left||lo(1)<top||hi(0)>right||hi(1)>bottom||lo(2)<-1||hi(2)>1}
}
// Each span subtracts two nonnegative screen coordinates. Bound their combined
// roundoff by the larger endpoint's precision, keeping the measured span intact.
const belowTouchSize=(start:number,span:number)=>thresholds.touchCSS-span>Number.EPSILON*(start+span)
const intersects=(a:Rect,b:Rect)=>a.left<b.left+b.width&&b.left<a.left+a.width&&a.top<b.top+b.height&&b.top<a.top+a.height
// A floor can cover the screen yet remain behind the target along every ray.
// Sample depth on the target, using the inverse of the measured view-projection.
function foreground(camera:Camera,r:Rect,target:Bounds,other:Bounds,centerVisible:boolean,framed:boolean){
  const p=camera.projection,inverse=new Matrix4().fromArray(p.matrix).invert()
  const box=(b:Bounds)=>new Box3(new Vector3(...b.min),new Vector3(...b.max))
  const a=box(target),b=box(other)
  let samples=0,blocked=0
  for(let i=0;i<5;i++)for(let j=0;j<5;j++){
    const x=2*(r.left+r.width*(i+.5)/5-p.left)/p.width-1
    const y=1-2*(r.top+r.height*(j+.5)/5-p.top)/p.height
    const start=new Vector3(x,y,-1).applyMatrix4(inverse)
    const end=new Vector3(x,y,1).applyMatrix4(inverse)
    const ray=new Ray(start,end.clone().sub(start).normalize())
    const hit=framed&&a.containsPoint(start)?start:ray.intersectBox(a,new Vector3())
    if(!hit||framed&&start.distanceToSquared(hit)>start.distanceToSquared(end))continue
    samples++
    const front=framed&&b.containsPoint(start)?start:ray.intersectBox(b,new Vector3())
    if(front&&start.distanceTo(front)+1e-5<start.distanceTo(hit))blocked++
  }
  return blocked&&(!centerVisible||blocked>=samples/4)?{samples,blocked,centerVisible}:null
}
const overlap=(a:Bounds,b:Bounds,i:number)=>Math.min(a.max[i],b.max[i])-Math.max(a.min[i],b.min[i])
const contains=(a:Bounds,b:Bounds)=>a.min.every((v,i)=>v<=b.min[i]&&a.max[i]>=b.max[i])
const aligned=(b:Body)=>b.orientation.every(n=>Math.abs(n)<1e-9||Math.abs(n)>1-1e-9)
const pairKey=(a:string,b:string)=>[a,b].sort().join('/')

export function inspect(doc:LayoutSource,contacts:string[][],issues:Issue[],obs?:Observation,frame?:Frame){
  const phase=frame?'stable':'initial'
  const framed=!!doc.level.scene.framing
  const report=(code:string,id:string,evidence:unknown,severity:Issue['severity']='review')=>
    issues.push({phase,code,id,evidence,severity})
  const objects=specs(doc.level)
  const bodies=objects.map((s,i)=>{
    const o=frame?.objects[i]
    const shape=o?bodyGeometry({...s,position:o.position,rotation:o.rotation},quat(o.orientation)):bodyGeometry(s)
    return {...shape,worldCom:o?.worldCom??null,locked:o?.locked??null,
      colliders:shape.colliders.map(c=>({...c,screen:obs?project(c.world,obs,framed):null}))}
  })
  const models=worldVisuals(visuals(doc,frame?.tick??0),bodies).map(m=>({...m,screen:obs?project(m.world,obs,framed):null}))
  if(framed&&!frame){
    const coverage=framingCoverage(doc.level,doc)
    for(const item of coverage.outside)report('framing-outside',item.id,{...item,note:coverage.note})
    for(const item of coverage.pending)report('framing-live-required',item.id,item.reason)
  }
  const sensors=[],supports=[]
  const intentional=[],possibleContacts=[]
  const intended=new Set(contacts.map(([a,b])=>pairKey(a,b)))
  const gap=thresholds.contactGap
  for(const [index,a] of bodies.entries()){
    const s=objects[index]
    const target=s.behaviors?.some(b=>b.type==='drag'||b.type==='click')
    const visual=models.find(m=>m.bind===a.id)
    if(target&&!visual)report('invisible',a.id,'缺少绑定模型','error')
    if(target&&obs&&visual){
      const r=visual.screen
      if(!r||r.outside)report('out-of-view',a.id,r,r?'error':'review')
      else{
        if(r.clipped)report('clipped',a.id,r)
        if(belowTouchSize(r.left,r.width)||belowTouchSize(r.top,r.height))report('small-target',a.id,r)
        if(frame&&obs.visible?.[a.id]===false)report('center-not-pickable',a.id,r)
        for(const other of models){
          if(other===visual||!other.screen||other.screen.outside||other.screen.near>r.far||!intersects(r,other.screen))continue
          const depth=foreground(obs,r,visual.world,other.world,!!frame&&obs.visible?.[a.id]===true,framed)
          if(depth)report('possible-occlusion',a.id,{by:other.bind??other.path,...depth})
        }
        for(const ui of obs.ui??[])if(intersects(r,ui))report('ui-overlap',a.id,ui)
      }
    }
    for(const z of doc.level.zones){
      const region=centered(z.center,z.size)
      const candidate=a.colliders.some(c=>region.min.every((_,i)=>overlap(region,c.world,i)>=0))
      const measured=frame?.objects[index].zones?.includes(z.id)??null
      if(candidate||measured)sensors.push({id:a.id,zone:z.id,candidate,measured,contained:contains(region,a.world)})
    }
    const below=[]
    for(const [j,b] of bodies.entries()){
      if(a===b||[0,2].some(i=>overlap(a.world,b.world,i)<-gap))continue
      for(const x of a.colliders)for(const y of b.colliders){
        const depths=[0,1,2].map(i=>overlap(x.world,y.world,i))
        const vertical=x.world.min[1]-y.world.max[1]
        if(depths[0]>0&&depths[2]>0&&Math.abs(vertical)<=gap)
          below.push({id:b.id,part:y.index,from:x.index,vertical,
            coversCenter:[0,2].every(i=>{
              const v=a.worldCom?.[i]??(a.world.min[i]+a.world.max[i])/2
              return v>=Math.max(x.world.min[i],y.world.min[i])&&v<=Math.min(x.world.max[i],y.world.max[i])
            })})
        if(j<=index||Math.min(...depths)<-gap)continue
        const evidence={ids:[a.id,b.id],parts:[x.index,y.index],depths}
        if(Math.min(...depths)>gap){
          const exact=x.shape==='box'&&y.shape==='box'&&aligned(a)&&aligned(b)
          report('overlap',a.id,evidence,exact?'error':'review')
        }else if(intended.has(pairKey(a.id,b.id)))intentional.push(evidence)
        else possibleContacts.push(evidence)
      }
    }
    if(s.physics.type==='dynamic'){
      const support=frame?.contacts?.filter(c=>Math.abs(c.gap)<=gap&&
        (c.from===a.id&&c.normal[1]<-.5||c.to===a.id&&c.normal[1]>.5))
      supports.push({id:a.id,below,upwardContacts:support??null})
      if(!below.length&&!support?.length)report('floating',a.id,{bottom:a.world.min[1]})
      else if(!below.some(b=>b.coversCenter)||support&&!support.length)report('weak-support',a.id,{below,support:support??null})
    }
  }
  return {tick:frame?.tick??0,bodies,models,sensors,supports,intentional,possibleContacts,solverContacts:frame?.contacts??null}
}

