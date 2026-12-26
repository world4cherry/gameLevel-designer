import {QueryFilterFlags,ShapeType} from '@dimforge/rapier3d-compat'
import {Vector3} from 'three'
import type {Sim,XYZ} from '../engine/world'
import type {ClipProjector} from './clip'

type Item=Sim['items'][number]
type Pixel=[number,number]
export type Landing={
  id:string,part:number,gap:number,y:number,contact:XYZ,footprints:XYZ[][],unstable:boolean
}
export type CarryGuide={
  id:string,state:'clear'|'blocked'|'snap'|'suspended',pointer:Pixel,grip:Pixel,landing:Landing|null,unstable:boolean
}

// Project each convex part independently. A single combined hull would fill in
// free space between the handle and the vessel. Circles use 32 display samples.
function footprint(c:Item['collider'],height:number):XYZ[]{
  const p=c.translation(),q=c.rotation()
  const points:XYZ[]=[]
  function add(v:Vector3){
    v.applyQuaternion(q).add(p)
    points.push([v.x,height,v.z])
  }
  if(c.shapeType()===ShapeType.Cuboid){
    const h=c.halfExtents()!
    for(const x of [-h.x,h.x])for(const y of [-h.y,h.y])for(const z of [-h.z,h.z])add(new Vector3(x,y,z))
  }else{
    const r=c.radius()
    for(let i=0;i<32;i++){
      const x=r*Math.cos(i*Math.PI/16),z=r*Math.sin(i*Math.PI/16)
      if(c.shapeType()===ShapeType.Ball)points.push([p.x+x,height,p.z+z])
      else for(const sign of [-1,1])add(new Vector3(x,sign*c.halfHeight(),z))
    }
  }
  points.sort((a,b)=>a[0]-b[0]||a[2]-b[2])
  function chain(){
    const hull:XYZ[]=[]
    for(const v of points){
      while(hull.length>1){
        const a=hull[hull.length-2],b=hull[hull.length-1]
        if((b[0]-a[0])*(v[2]-a[2])-(v[0]-a[0])*(b[2]-a[2])>1e-10)break
        hull.pop()
      }
      hull.push(v)
    }
    return hull.slice(0,-1)
  }
  const lower=chain()
  points.reverse()
  return lower.concat(chain())
}

// Estimate the first contact of a *vertical* drop in the current pose.
// No simulation step or pose change. Subsequent rolling and tipping depend
// on dynamic contacts and are deliberately left to the physics engine.
export function predictLanding(sim:Sim,o:Item,owners:Map<number,string>):Landing|null{
  let first:Landing|null=null
  for(const [part,c] of o.colliders.entries()){
    if(!c.isEnabled()||c.isSensor())continue
    const hit=sim.world.castShape(c.translation(),c.rotation(),{x:0,y:-1,z:0},c.shape,
      0,first?.gap??32,false,QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,o.body)
    if(!hit||first&&hit.time_of_impact>=first.gap)continue
    const id=owners.get(hit.collider.handle)
    if(!id)continue
    // World.castShape returns witness1 on the hit collider in world coordinates.
    const {x,y,z}=hit.witness1
    // A warning for a single support only. Full stability still depends on
    // forces, multiple contacts and the masses higher up in the stack.
    let unstable=false
    if(hit.collider.shapeType()===ShapeType.Cuboid){
      const base=footprint(hit.collider,y)
      const com=o.body.worldCom()
      unstable=base.some((a,i)=>{
        const b=base[(i+1)%base.length]
        return (b[0]-a[0])*(com.z-a[2])-(b[2]-a[2])*(com.x-a[0])< -1e-6
      })
    }
    first={id,part,y,gap:hit.time_of_impact,contact:[x,y,z],footprints:[],unstable}
  }
  if(first)first.footprints=o.colliders.filter(c=>c.isEnabled()&&!c.isSensor()).map(c=>footprint(c,first!.y))
  return first
}

// A pointer-transparent overlay stays readable even at steep pitches where
// the held model can hide the contact patch. Only mounted for vertical carry.
export function landingOverlay(canvas:HTMLCanvasElement,signal:AbortSignal){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('aria-hidden','true')
  svg.id='carry-guide'
  svg.style.cssText='position:fixed;pointer-events:none;overflow:hidden;display:none'
  svg.innerHTML=`
    <path stroke="white" stroke-opacity=".8" stroke-width="4" fill="none"/>
    <path stroke="currentColor" stroke-width="2" fill="currentColor" fill-opacity=".12"/>
    <path stroke="white" stroke-width="4" stroke-linecap="round" fill="none"/>
    <path stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="3 5" fill="none"/>
    <circle r="5" fill="currentColor" stroke="white" stroke-width="2"/>
    <circle r="8" fill="none" stroke="white" stroke-width="4"/>
    <circle r="8" fill="none" stroke="currentColor" stroke-width="2"/>`
  canvas.after(svg)
  signal.addEventListener('abort',()=>svg.remove(),{once:true})
  const [halo,patch,line,link,point,outer,inner]=Array.from(svg.children)
  return (guide:CarryGuide|null,rect:DOMRect,project:ClipProjector,gripVisible:boolean)=>{
    svg.style.display=guide?'block':'none'
    if(!guide)return
    const {left,top,width,height}=rect
    Object.assign(svg.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px',
      color:{blocked:'#bf441e',suspended:'#c86508',clear:guide.unstable?'#c86508':'#235071',snap:'#08744c'}[guide.state]})
    const relative=([x,y]:Pixel):Pixel=>[x-left,y-top]
    const grip=relative(guide.grip),pointer=relative(guide.pointer)
    const path=guide.landing?.footprints.map(poly=>{
      const clipped=project.polygon(poly.map(p=>new Vector3(...p)))
      return clipped.length?'M'+clipped.map(p=>relative(p).join(',')).join('L')+'Z':''
    }).join('')??''
    for(const el of [halo,patch])el.setAttribute('d',path)
    // A grip behind the camera has no screen location. Keep the pointer
    // and any visible contact patch without connecting to a phantom point.
    for(const el of [line,link])el.setAttribute('d',gripVisible?'M'+grip.join(',')+'L'+pointer.join(','):'')
    point.setAttribute('visibility',gripVisible?'visible':'hidden')
    for(const el of [point,outer,inner]){
      if(el===point&&!gripVisible)continue
      const [x,y]=el===point?grip:pointer
      el.setAttribute('cx',String(x))
      el.setAttribute('cy',String(y))
    }
  }
}
