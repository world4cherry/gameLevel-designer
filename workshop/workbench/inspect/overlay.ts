import { Matrix4, Quaternion, Vector3 } from 'three'
import type { XYZ } from '../../engine/types'
import type { Snapshot } from './monitor'

// Matrix and viewport are taken from the same read. CSS transform on the
// parent iframe will scale both the game and this pointer-transparent layer.
export function projector({matrix,left,top,width,height}:Snapshot['projection']) {
  const view=new Matrix4().fromArray(matrix)
  return (p:Vector3):[number,number]=>{
    const clip=p.clone().applyMatrix4(view)
    return [left+(1+clip.x)*width/2,top+(1-clip.y)*height/2]
  }
}

type Segment=(a:Vector3,b:Vector3)=>void
export function wire(shape:string, position:XYZ, size:XYZ, orientation:number[]|null, line:Segment) {
  const q=orientation?new Quaternion().fromArray(orientation):new Quaternion()
  const half=new Vector3(...size).multiplyScalar(.5)
  const center=new Vector3(...position)
  const point=(x:number,y:number,z:number)=>new Vector3(x,y,z).multiply(half).applyQuaternion(q).add(center)
  if(shape==='box'){
    const v=Array.from({length:8},(_,i)=>point(i&1?1:-1,i&2?1:-1,i&4?1:-1))
    v.forEach((p,i)=>{for(const bit of [1,2,4]) if(!(i&bit)) line(p,v[i+bit])})
    return
  }
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16,b=(i+1)*Math.PI/16
    const c=Math.cos(a),s=Math.sin(a),x=Math.cos(b),z=Math.sin(b)
    if(shape==='cylinder'){
      for(const y of [-1,1]) line(point(c,y,s),point(x,y,z))
      if(i%4===0) line(point(c,-1,s),point(c,1,s))
    }else if(shape==='ball'){
      line(point(c,0,s),point(x,0,z))
      line(point(0,c,s),point(0,x,z))
      line(point(c,s,0),point(x,z,0))
    }
  }
}

export function draw(canvas:HTMLCanvasElement, data:Snapshot, zones:boolean, fallbackCollisions:boolean) {
  const win=canvas.ownerDocument.defaultView!
  if(canvas.width!==win.innerWidth) canvas.width=win.innerWidth
  if(canvas.height!==win.innerHeight) canvas.height=win.innerHeight
  const ctx=canvas.getContext('2d')!
  ctx.clearRect(0,0,canvas.width,canvas.height)
  const project=projector(data.projection)
  const line:Segment=(a,b)=>{ctx.moveTo(...project(a));ctx.lineTo(...project(b))}
  const frame=data.frames.at(-1)!
  // Orbit scenes use the native R08 collision layer. Older fixed views
  // expose exactly the same physical shapes, but have no native toggle.
  if(fallbackCollisions){
    ctx.beginPath()
    for(const o of frame.objects) if(o.alive && o.enabled) {
      for(const c of o.colliders) if(c.enabled && c.position) wire(c.shape,c.position,c.size,c.orientation,line)
    }
    ctx.setLineDash([])
    ctx.strokeStyle='#114694be'
    ctx.lineWidth=1.4
    ctx.stroke()
  }
  if(zones){
    ctx.beginPath()
    for(const s of frame.sensors) if(s.enabled && s.sensor) {
      const [x,y,z]=s.size
      wire('box',s.center,[x,y,z],s.orientation,line)
    }
    ctx.setLineDash([6,3])
    ctx.lineWidth=2
    ctx.strokeStyle='#b31760'
    ctx.stroke()
  }
}
