import type {Level} from '../engine/types'
import type {LayoutSource} from './layout-geometry'

type Scene=Level['scene']
type Angle={yaw:number,pitch:number,zoom:number}
type Size={width:number,height:number}
const {abs,min,max,hypot,sin,cos,atan2,acos,PI}=Math
const radians=PI/180
const near=.1,far=100
const clamp=(x:number,a:number,b:number)=>min(b,max(a,x))

// The CSS layout comes from the delivered art, never from the proof under review.
export function collectionLayout(doc:Pick<LayoutSource,'data'>){
  const art=doc.data.get('art.json')
  return !!art&&!!JSON.parse(art.toString('utf8').replace(/^\uFEFF/,'')).models
}
export function captureLayout(doc:Pick<LayoutSource,'level'|'data'>){
  return doc.level.scene.framing?{collection:collectionLayout(doc)}:{}
}

function reservations(w:number,h:number,collection:boolean){
  const compact=min(92,h*.30)
  const top=h<=540?compact:w<=860?min(h*.30,max(75,h*.105)+140):
    collection?min(h*.26,max(16,h*.04)+125):min(h*.29,h*.13+118)
  const bottom=h<=540?compact:w<=860?min(178,h*.28):min(158,h*.25)
  return {insets:{left:0,right:0,top,bottom},safe:{halfWidth:w/2-8,halfHeight:h/2-max(top,bottom)-8}}
}

// Independent closed-form extrema in the plane of focus. No calls to the
// player's fit, projection or bisection code, and no measurements from a shot.
export function referenceLens(scene:Scene,{width,height}:Size,collection:boolean,angle?:Angle|null){
  const {profile,min:lo,max:hi}=scene.framing!
  const center=scene.orbit?.center??[0,scene.art ? .4 : .6,0]
  const height0=scene.art?12:13
  const span=max(hi[0]-lo[0],hi[2]-lo[2])
  const perspective=profile!=='parallel@1'
  const radius=perspective?span*(profile==='natural@1'?11.5:26)/8:hypot(height0,10)
  const xs=[lo[0]-center[0],hi[0]-center[0]],ys=[lo[1]-center[1],hi[1]-center[1]],zs=[lo[2]-center[2],hi[2]-center[2]]
  const {minPitch=25,maxPitch=85,minZoom=.75,maxZoom=1.8}=scene.orbit??{}
  const pitch0=atan2(height0,10)
  const initial=scene.orbit?{yaw:0,pitch:clamp(pitch0/radians,minPitch,maxPitch),zoom:clamp(1,minZoom,maxZoom)}:null
  let xMax=0,yMax=0,valid=true
  function measure(x:number,y:number,q:number,p:number){
    const d=radius-q*cos(p)-y*sin(p)
    if(!(d>=near+.01-1e-10&&d<=far-.01+1e-10))valid=false
    const factor=perspective?radius/d:1
    xMax=max(xMax,abs(x)*factor)
    yMax=max(yMax,abs(y*cos(p)-q*sin(p))*factor)
  }
  if(!scene.orbit){
    for(const x of xs)for(const y of ys)for(const z of zs)measure(x,y,z,pitch0)
  }else{
    const a=minPitch*radians,b=maxPitch*radians
    const rho=hypot(max(...xs.map(abs)),max(...zs.map(abs)))
    // Sweep the enclosing cylinder. At a fixed pitch, the furthest
    // horizontal projection touches the rim at a tangent from the eye.
    // Minimise its squared denominator over t=sin(p) on the legal interval.
    const Y=ys[1],t=clamp(radius*Y/(rho*rho+Y*Y),sin(a),sin(b))
    xMax=perspective?radius*rho/Math.sqrt((radius-Y*t)**2-rho*rho*(1-t*t)):rho
    // Depth and vertical projection only require the four (q,y) corners.
    // Their stationary points satisfy sin(phase-p)=0 and, respectively,
    // cos(phase-p)=r/radius (or zero for an orthographic camera).
    for(const q of [-rho,rho])for(const y of ys){
      const phase=atan2(y,q),delta=acos(perspective?min(1,hypot(q,y)/radius):0)
      for(const p of [a,b,phase,phase+PI,phase-PI,phase+delta,phase-delta])
        if(p>=a&&p<=b)measure(0,y,q,p)
    }
  }
  const {safe,insets}=reservations(width,height,collection)
  const scale=min(safe.halfWidth/xMax,safe.halfHeight/yMax)
  if(!valid||!Number.isFinite(scale)||scale<=0||scene.camera!==(perspective?'perspective':'orthographic'))
    throw Error('E_FRAMING /scene/framing 无有效的镜头参考值')

  const pose=angle??initial,yaw=(pose?.yaw??0)*radians,pitch=pose?pose.pitch*radians:pitch0
  const right=[cos(yaw),0,-sin(yaw)]
  const up=[-sin(yaw)*sin(pitch),cos(pitch),-cos(yaw)*sin(pitch)]
  const back=[sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch)]
  const position=center.map((v,i)=>v+radius*back[i])
  const focus=scale*(perspective?radius:1)*(pose?.zoom??1)
  const matrix:number[]=[]
  function row(i:number,axis:number[],factor:number,offset=0){
    axis.forEach((v,j)=>{matrix[i+4*j]=v*factor})
    matrix[i+12]=offset-position.reduce((s,v,j)=>s+v*matrix[i+4*j],0)
  }
  row(0,right,2*focus/width)
  row(1,up,2*focus/height)
  row(2,back,-(perspective?far+near:2)/(far-near),-(perspective?2*far*near:far+near)/(far-near))
  row(3,back,perspective?-1:0,perspective?0:1)
  return {position,matrix,initial,near,far,scale,radius,safe,insets}
}

export function matchesLens(actual:number[],reference:number[]){
  return Array.isArray(actual)&&actual.length===reference.length&&
    reference.every((v,i)=>Number.isFinite(actual[i])&&abs(actual[i]-v)<=1e-6*max(1,abs(v)))
}

export function samePose(actual:Angle|null,reference:Angle|null){
  return reference===null?actual===null:!!actual&&[actual.yaw,actual.pitch,actual.zoom].every(Number.isFinite)&&
    abs(actual.yaw-reference.yaw)<1e-7&&abs(actual.pitch-reference.pitch)<1e-7&&abs(actual.zoom-reference.zoom)<1e-7
}
