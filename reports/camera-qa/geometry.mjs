// Closed-form camera specification. This module never imports Three or the player.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

export const sha = bytes=>createHash('sha256').update(bytes).digest('hex')
const source = readFileSync(new URL('plan.json',import.meta.url))
export const registration = sha(source)
assert.equal(registration,'457582aff05d8f4b249ba057b3721d1908bcef07b1ebce6c06bc5068184c2237')
export const plan = JSON.parse(source)
const {near,far,margin,bufferPx} = plan.projection
const {min,max,abs,sin,cos,hypot,atan2,acos,sqrt,PI} = Math
const rad = PI / 180
const clamp = (value,low,high)=>max(low,min(high,value))
export const add = (a,b)=>a.map((n,i)=>n+b[i])
export const sub = (a,b)=>a.map((n,i)=>n-b[i])
export const mul = (a,s)=>a.map(n=>n*s)
export const dot = (a,b)=>a.reduce((sum,n,i)=>sum+n*b[i],0)

export function corners(frame) {
  return Array.from({length:8},(_,bits)=>frame.min.map((n,i)=>bits&(1<<i)?frame.max[i]:n))
}

export function initial(scene) {
  const o = scene.orbit
  const pitch = atan2(scene.art?12:13,10)/rad
  return {yaw:0,pitch:o?clamp(pitch,o.minPitch??25,o.maxPitch??85):pitch,
    zoom:clamp(1,o?.minZoom??.75,o?.maxZoom??1.8)}
}

export function axes({yaw,pitch}) {
  const y=yaw*rad,p=pitch*rad
  return {
    right:[cos(y),0,-sin(y)],
    up:[-sin(y)*sin(p),cos(p),-cos(y)*sin(p)],
    back:[sin(y)*cos(p),sin(p),cos(y)*cos(p)]
  }
}

export function layout([w,h],collection,insets) {
  let top,bottom
  if(h<=540)top=bottom=min(92,h*.30)
  else if(w<=860) {
    top=min(.30*h,max(75,.105*h)+140)
    bottom=min(178,h*.28)
  } else {
    top=collection?min(.26*h,max(16,.04*h)+125):min(.29*h,.13*h+118)
    bottom=min(158,h*.25)
  }
  const pad=insets??{left:0,right:0,top,bottom}
  const a=w/2-max(pad.left,pad.right)-bufferPx
  const b=h/2-max(pad.top,pad.bottom)-bufferPx
  assert(a>0&&b>0,'no safe area')
  return {a,b}
}

function radius(scene,profile) {
  const frame=scene.framing
  return !frame||profile.radius==='legacy' ? hypot(scene.art?12:13,10) :
    max(frame.max[0]-frame.min[0],frame.max[2]-frame.min[2])*profile.radius
}

function legacy(level,[w,h],collection) {
  const rail=level.objects.some(o=>o.behaviors?.some(b=>b.type==='drag'&&b.rail))
  const horizontal=collection?w/9.45:w/9.5
  const vertical=collection?min(max(h-256,.56*h)/6.6,h/9.8):h/(level.scene.art?13.3:13)
  const slot=rail?max(h-(h<=540?176:297),h*.48)/7.05:Infinity
  return max(1,min(horizontal,vertical,slot))
}

// For each pitch solve the exact projected half-extents at unit centre scale.
// A rotating box is enclosed by the specified full cylinder. For perspective,
// the horizontal silhouette is tangent where q=rho² cos(p)/(R-y sin(p)).
// The reciprocal squared horizontal extent is quadratic in sin(p); its
// minimum occurs at the clamped vertex. Vertical extrema use d(v/d)/dp=0.
// No binary search, sampled yaw, or fitted scale from the candidate matrix.
function extents(scene,center,R,perspective) {
  const bounds=corners(scene.framing).map(p=>sub(p,center))
  let x=0,y=0,minD=Infinity,maxD=-Infinity
  function depth(d) {
    minD=min(minD,d)
    maxD=max(maxD,d)
    assert(d>=near+margin&&d<=far-margin,'required geometry clipped')
  }
  function factor(d){return perspective?R/d:1}
  if(!scene.orbit) {
    const basis=axes(initial(scene))
    for(const point of bounds) {
      const d=R-dot(point,basis.back)
      depth(d)
      x=max(x,abs(dot(point,basis.right))*factor(d))
      y=max(y,abs(dot(point,basis.up))*factor(d))
    }
  } else {
    const lo=(scene.orbit.minPitch??25)*rad, hi=(scene.orbit.maxPitch??85)*rad
    const rho=max(...bounds.map(p=>hypot(p[0],p[2])))
    const bottom=scene.framing.min[1]-center[1],top=scene.framing.max[1]-center[1]
    for(const q of [-rho,rho])for(const h of [bottom,top]){
      const angle=atan2(h,q), length=hypot(q,h)
      const turns=[lo,hi,angle,angle-PI,angle+PI,angle-PI/2,angle+PI/2]
      if(perspective&&length<=R)turns.push(angle-acos(length/R),angle+acos(length/R))
      for(const p of turns) {
        if(p<lo||p>hi)continue
        const d=R-q*cos(p)-h*sin(p)
        depth(d)
        y=max(y,abs(h*cos(p)-q*sin(p))*factor(d))
      }
    }
    const t=clamp(R*top/(rho**2+top**2),sin(lo),sin(hi))
    x=perspective?R*rho/sqrt((R-top*t)**2-rho**2*(1-t*t)):rho
  }
  assert(x>0&&y>0&&Number.isFinite(x+y))
  return {x,y,minD,maxD}
}

export function lens(level,viewport,collection,{uniform=false,insets}={}) {
  const scene=level.scene,frame=scene.framing
  const center=scene.orbit?.center??[0,scene.art ? .4 : .6,0]
  const type=scene.camera??'orthographic'
  if(!frame)return {center,type,R:radius(scene),scale:legacy(level,viewport,collection)}
  const {a,b}=layout(viewport,collection,insets)
  const current=plan.profiles.find(f=>f.profile===frame.profile)
  assert.equal(type,current.type)
  const candidates=(uniform?plan.profiles:[current]).map(f=>{
    const R=radius(scene,f)
    const cover=extents(scene,center,R,f.type==='perspective')
    return {profile:f.profile,R,cover,best:min(a/cover.x,b/cover.y)}
  })
  const own=candidates.find(f=>f.profile===current.profile)
  return {...own,center,type,a,b,scale:min(...candidates.map(c=>c.best))}
}

export function cameraSpec(lens,pose,viewport,offset=[0,0]) {
  const {center,R,type,scale}=lens
  const {right,up,back}=axes(pose)
  const [width,height]=viewport
  const eye=add(center,mul(back,R))
  const perspective=type==='perspective'
  const focus=scale*pose.zoom*(perspective?R:1)
  const sx=focus*2/width,sy=focus*2/height
  const sz=-(perspective?far+near:2)/(far-near)
  const tz=-(perspective?2*far*near:far+near)/(far-near)
  const homogeneous=perspective?[0,0,-1,0]:[0,0,0,1]
  const rows=[[sx,0,0,0],[0,sy,0,0],[0,0,sz,tz],homogeneous]
  const matrix=[]
  for(let col=0;col<4;col++)for(let row=0;row<4;row++) {
    const axis=[right,up,back,back][row]
    const k=row===3?homogeneous[2]:rows[row][row]
    matrix.push(col===3?rows[row][3]-k*dot(axis,eye):axis[col]*k)
  }
  function project(point) {
    const rel=sub(point,eye)
    const d=-dot(rel,back), k=perspective?focus/d:focus
    const x=dot(rel,right)*k,y=-dot(rel,up)*k
    return {screen:[offset[0]+width/2+x,offset[1]+height/2+y],d,
      inside:d>=near&&d<=far&&x>=-width/2&&x<width/2&&y>=-height/2&&y<height/2}
  }
  return {center,eye,right,up,back,pose,R,type,scale,focus,near,far,matrix,project,offset,viewport}
}
