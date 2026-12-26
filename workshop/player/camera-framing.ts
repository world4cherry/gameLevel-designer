import type {Framing,Level,XYZ} from '../engine/types'

export type LensProfile=Framing['profile']
export type Insets={left:number,right:number,top:number,bottom:number}
export type FitOptions={
  /** Stable HUD reservations in canvas CSS pixels, before the 8 px gutter. */
  insets?:Insets|((width:number,height:number)=>Insets)
  /** Compare different projections at the same scale in the plane of focus. */
  uniform?:boolean
}
type Scene=Level['scene']
export const lensNear=.1,lensFar=100,depthMargin=.01
const profiles:LensProfile[]=['parallel@1','mild@1','natural@1']
const {sin,cos,hypot,max,min,abs,atan2}=Math
export const lensCenter=(scene:Scene):XYZ=>scene.orbit?.center??[0,scene.art ? .4 : .6,0]
export const basePitch=(scene:Scene)=>atan2(scene.art?12:13,10)

export function lensRadius(scene:Scene,profile:LensProfile){
  const {min:lo,max:hi}=scene.framing!
  const span=max(hi[0]-lo[0],hi[2]-lo[2])
  if(profile==='parallel@1')return hypot(scene.art?12:13,10)
  if(profile==='mild@1')return span*26/8
  if(profile==='natural@1')return span*11.5/8
  throw Error('E_FRAMING /scene/framing/profile 未知镜头预设')
}

// Reserve the complete heading/footer, including room for status and undo.
// Dynamic hints, opacity changes and player rotation must not move the lens.
export function defaultInsets(width:number,height:number,collection:boolean):Insets{
  const edges={left:0,right:0}
  if(height<=540){
    const inset=min(92,height*.30)
    return {...edges,top:inset,bottom:inset}
  }
  if(width<=860)return {...edges,top:min(height*.30,max(75,height*.105)+140),bottom:min(178,height*.28)}
  return {...edges,top:collection?min(height*.26,max(16,height*.04)+125):min(height*.29,height*.13+118),
    bottom:min(158,height*.25)}
}

// A live canvas can temporarily lose all its safe pixels. Keep this case
// distinct from malformed insets, invalid profiles and clipping failures.
export class EmptyFramingViewport extends Error {}

function viewport(w:number,h:number,collection:boolean,options:FitOptions){
  const reserved=options.insets
  const insets=typeof reserved==='function'?reserved(w,h):reserved??defaultInsets(w,h,collection)
  const {left,right,top,bottom}=insets
  const halfWidth=w/2-max(left,right)-8,halfHeight=h/2-max(top,bottom)-8
  if(![w,h,left,right,top,bottom].every(v=>Number.isFinite(v)&&v>=0))
    throw Error(`E_FRAMING /scene/framing ${w}×${h} 画布尺寸或界面留边无效`)
  if(halfWidth<=0||halfHeight<=0)
    throw new EmptyFramingViewport(`E_FRAMING /scene/framing ${w}×${h} 无有效取景空间，请检查界面留边`)
  return {insets:{left,right,top,bottom},safe:{halfWidth,halfHeight}}
}

// Maximise a cos(p) + b sin(p) over a legal pitch interval in [0, π/2].
function peak(a:number,b:number,low:number,high:number){
  const at=atan2(b,a)
  return at>=low&&at<=high?hypot(a,b):max(a*cos(low)+b*sin(low),a*cos(high)+b*sin(high))
}

function widestScale(scene:Scene,profile:LensProfile,a:number,b:number){
  const radius=lensRadius(scene,profile)
  const perspective=profile!=='parallel@1'
  const f=scene.framing!,center=lensCenter(scene)
  const axis=(i:number)=>[f.min[i]-center[i],f.max[i]-center[i]]
  const xs=axis(0),ys=axis(1),zs=axis(2)
  function depth(nearest:number,farthest:number){
    if(!(nearest>=lensNear+depthMargin&&farthest<=lensFar-depthMargin))
      throw Error(`E_FRAMING /scene/framing ${profile} 深度范围 [${nearest}, ${farthest}] 越过相机裁剪面，请调整范围、俯角或预设`)
  }
  if(!scene.orbit){
    // A fixed camera has only one orientation. Each frustum side is a
    // half-space, so the eight exact corners suffice at positive depth.
    const p=basePitch(scene)
    let scale=Infinity
    for(const x of xs)for(const y of ys)for(const z of zs){
      const d=radius-z*cos(p)-y*sin(p)
      depth(d,d)
      const vertical=y*cos(p)-z*sin(p)
      const limit=min(a/abs(x),b/abs(vertical))
      scale=min(scale,limit*(perspective?d/radius:1))
    }
    return scale
  }

  // Enclose the yaw sweep by a cylinder, even for a limited yaw. A single
  // fit serves every reachable angle. No per-frame sampling or auto-zoom.
  const low=(scene.orbit.minPitch??25)*Math.PI/180,high=(scene.orbit.maxPitch??85)*Math.PI/180
  const rho=hypot(max(...xs.map(abs)),max(...zs.map(abs)))
  const peakAt=(x:number,y:number)=>peak(x,y,low,high)
  depth(radius-peakAt(rho,ys[1]),radius+peakAt(rho,-ys[0]))
  if(!perspective)return min(a/rho,b/peakAt(max(...ys.map(abs)),rho))

  const yTop=ys[1]
  const sides=[-rho,rho]
  function fits(s:number){
    const k=s*radius
    // Horizontal maximum over the disk occurs on its rim. The remaining
    // function in sin(p) is concave. Clamp its critical point to the interval.
    const root=yTop*hypot(k,a)/(a*hypot(rho,yTop))
    const t=min(sin(high),max(sin(low),root))
    if(rho*hypot(k,a*Math.sqrt(max(0,1-t*t)))+a*yTop*t>a*radius)return false
    // Each vertical constraint is linear in q and y for a given pitch.
    // Maximise it at the four corners and the true angular extrema.
    for(const q of sides)for(const y of ys)for(const signed of [-k,k]){
      if(peakAt(signed*y+b*q,b*y-signed*q)>b*radius)return false
    }
    return true
  }
  // At q=y=0, s*rho cannot exceed a. Start strictly outside this bound.
  let lower=0,upper=2*a/rho
  if(!Number.isFinite(upper))return NaN
  for(let i=0;i<64&&upper-lower>min(1e-8,upper*1e-10);i++){
    const mid=(upper+lower)/2
    if(fits(mid))lower=mid
    else upper=mid
  }
  return lower
}

export function fitFraming(scene:Scene,width:number,height:number,collection:boolean,options:FitOptions={}){
  const {safe,insets}=viewport(width,height,collection,options)
  const profile=scene.framing!.profile
  const uniform=options.uniform===true
  const scale=min(...(uniform?profiles:[profile]).map(id=>widestScale(scene,id,safe.halfWidth,safe.halfHeight)))
  if(!Number.isFinite(scale)||scale<=0)throw Error('E_FRAMING /scene/framing 无有效取景倍率')
  return {profile,radius:lensRadius(scene,profile),uniform,scale,safe,insets}
}

export type FittedLens=ReturnType<typeof fitFraming>
