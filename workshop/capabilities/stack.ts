import type {RuleObject, SupportContact} from '../engine/types'
import {Quaternion,Vector3} from 'three'

type Point=[number,number]
const cross=([x,z]:Point,[u,v]:Point,[a,b]:Point)=>(u-x)*(b-z)-(v-z)*(a-x)

// Clip one convex, counterclockwise footprint by the other's four half-planes.
// AABB overlap can overestimate the support of a rotated block.
function overlap(subject:Point[],clip:Point[]){
  let polygon=subject
  for(let i=0;i<4 && polygon.length;i++){
    const side=(p:Point)=>cross(clip[i],clip[(i+1)%4],p)
    const out:Point[]=[]
    let a=polygon[polygon.length-1],sa=side(a)
    for(const b of polygon){
      const sb=side(b)
      if((sa<0)!==(sb<0)){
        const t=sa/(sa-sb)
        out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])])
      }
      if(sb>=0) out.push(b)
      a=b
      sa=sb
    }
    polygon=out
  }
  let twice=0
  for(let i=2;i<polygon.length;i++) twice+=cross(polygon[0],polygon[i-1],polygon[i])
  return {area:twice/2,polygon}
}

function box(o:RuleObject,free:boolean){
  const c=o.colliders?.[0]
  if(!o.alive || o.dragging || !o.enabled || o.resetting || o.colliders?.length!==1 ||
      c?.shape!=='box' || !c.present || !c.enabled || !c.position || !c.orientation) return
  const [rx,ry,rz,rw]=c.orientation
  const [w,h,d]=c.size
  const [x,y,z]=c.position
  if(![x,y,z,rx,ry,rz,rw,w,h,d].every(Number.isFinite) || Math.min(w,h,d)<=0 ||
      Math.abs(Math.hypot(rx,ry,rz,rw)-1)>1e-5 || (!free && Math.hypot(rx,rz)>1e-5)) return
  // Allow any equivalent face of a tumbling cube, with one degree of solver tilt.
  const q=new Quaternion(free?rx:0,ry,free?rz:0,rw).normalize()
  const axes=[new Vector3(1,0,0),new Vector3(0,1,0),new Vector3(0,0,1)]
  axes.forEach(a=>a.applyQuaternion(q))
  const vertical=free ? axes.findIndex((a,i)=>c.size[i]===h && Math.abs(a.y)>=Math.cos(Math.PI/180)) : 1
  if(vertical<0) return
  axes.forEach((a,i)=>a.multiplyScalar(c.size[i]/2))
  const [up]=axes.splice(vertical,1)
  if(up.y<0) up.negate()
  const [u,v]=axes
  if(u.x*v.z-u.z*v.x<0) v.negate()
  function face(sign:number){
    const cx=x+sign*up.x,cz=z+sign*up.z
    const corner=(i:number,j:number):Point=>[cx+i*u.x+j*v.x,cz+i*u.z+j*v.z]
    return [corner(-1,-1),corner(1,-1),corner(1,1),corner(-1,1)]
  }
  return {id:o.id,y,top:y+up.y,bottom:y-up.y,w,h,d,topFace:face(1),bottomFace:face(-1),
    mass:o.mass,com:o.worldCom}
}

export function inspectStack(floor:RuleObject,blocks:RuleObject[],contacts:readonly SupportContact[],free=false){
  const ground=box(floor,false)
  const layers=blocks.map(o=>box(o,free)).filter(b=>b!==undefined).sort((a,b)=>a.y-b.y)
  const links:{from:string,to:string,overlap:number,gap:number,up:number,loadXZ?:Point}[]=[]
  if(!ground || layers.length<2 || layers.length!==blocks.length || blocks.some(o=>o.locked))
    return {ok:false,links,heightRatio:null}
  const {w,h,d}=layers[0]
  const heightRatio=(layers[layers.length-1].top-ground.top)/h
  // Each supporting face carries its whole suffix, including the immediately
  // supported block. Use mass and world COM from this solver step only.
  const loads:Point[]=[]
  if(free){
    let m=0,mx=0,mz=0
    for(let i=layers.length-1;i>=0;i--){
      const {mass,com}=layers[i]
      if(!mass || mass<=0 || !Number.isFinite(mass) || !com || com.length!==3 || !com.every(Number.isFinite))
        return {ok:false,links,heightRatio}
      m+=mass
      mx+=mass*com[0]
      mz+=mass*com[2]
      loads[i]=[mx/m,mz/m]
    }
  }
  let lower=ground
  for(const [i,upper] of layers.entries()){
    if(upper.w!==w || upper.h!==h || upper.d!==d || upper.y<=lower.y ||
       Math.abs(upper.bottom-lower.top)>.02*h+1e-9) break
    const patch=overlap(upper.bottomFace,lower.topFace)
    const area=patch.area/(w*d)
    if(area+1e-10<.25) break
    const loadXZ=loads[i]
    // Contact pairs follow collider handles, not the direction of gravity.
    const from=lower.id,to=upper.id
    const support=contacts.find(c=>c.fromPart===0 && c.toPart===0 && Math.abs(c.gap)<=.02*h &&
      ((c.from===from && c.to===to && c.normal[1]>=.9) ||
       (c.from===to && c.to===from && c.normal[1]<=-.9)))
    if(!support) break
    if(free && !patch.polygon.every((a,j,p)=>cross(a,p[(j+1)%p.length],loadXZ)>=-1e-10*w*d))
      return {ok:false,links,heightRatio,unsupported:{from,to,loadXZ,polygon:patch.polygon}}
    links.push({from,to,overlap:area,gap:support.gap,up:Math.abs(support.normal[1]),...(free?{loadXZ}:{})})
    lower=upper
  }
  return {ok:links.length===blocks.length && heightRatio>=blocks.length-.2,links,heightRatio}
}
