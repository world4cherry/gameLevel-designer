import {Vector4,type Vector3,type Matrix4} from 'three'

type Rect={left:number,top:number,width:number,height:number}
type Pixel=[number,number]
const planes=[
  (v:Vector4)=>v.w+v.x,(v:Vector4)=>v.w-v.x,
  (v:Vector4)=>v.w+v.y,(v:Vector4)=>v.w-v.y,
  (v:Vector4)=>v.w+v.z,(v:Vector4)=>v.w-v.z
]
const valid=(v:Vector4)=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)&&Number.isFinite(v.w)

// Clip in homogeneous space before dividing by w. A behind-camera endpoint
// can belong to a visible segment. Dividing first would flip that segment.
export function clipProjector(matrix:Matrix4,{left,top,width,height}:Rect){
  const usable=width>0&&height>0&&[left,top,width,height].every(Number.isFinite)
  const clip=(p:Vector3)=>new Vector4(p.x,p.y,p.z,1).applyMatrix4(matrix)
  const pixel=(p:Vector4):Pixel=>[left+(1+p.x/p.w)*width/2,top+(1-p.y/p.w)*height/2]
  function point(p:Vector3):Pixel|null{
    const v=clip(p)
    if(!usable||!valid(v)||v.w<=0||planes.some(side=>side(v)<0))return null
    const xy=pixel(v)
    return xy[0]<left+width&&xy[1]<top+height?xy:null
  }
  function line(a:Vector3,b:Vector3):[Pixel,Pixel]|null{
    const p=clip(a),q=clip(b)
    if(!usable||!valid(p)||!valid(q))return null
    for(const side of planes){
      const from=side(p),to=side(q)
      if(from<0&&to<0)return null
      if(from<0)p.lerp(q,from/(from-to))
      else if(to<0)q.lerp(p,to/(to-from))
    }
    if(!valid(p)||!valid(q)||p.w<=0||q.w<=0)return null
    return [pixel(p),pixel(q)]
  }
  function polygon(points:readonly Vector3[]):Pixel[]{
    let pts=points.map(clip)
    if(!usable||!pts.every(valid))return []
    for(const side of planes){
      if(pts.length<3)return []
      const clipped:Vector4[]=[]
      let prev=pts.at(-1)!,d=side(prev)
      for(const p of pts){
        const next=side(p)
        if((d<0&&next>0)||(d>0&&next<0))
          clipped.push(prev.clone().lerp(p,d/(d-next)))
        if(next>=0)clipped.push(p)
        prev=p
        d=next
      }
      pts=clipped
    }
    return pts.length>=3&&pts.every(v=>valid(v)&&v.w>0)?pts.map(pixel):[]
  }
  return {point,line,polygon}
}
export type ClipProjector=ReturnType<typeof clipProjector>
