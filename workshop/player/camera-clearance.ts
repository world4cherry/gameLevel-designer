import {Ray} from '@dimforge/rapier3d-compat'
import {Box3,InstancedMesh,MathUtils,Matrix4,Mesh,Ray as Sight,Triangle,Vector3,
  type Camera,type Object3D} from 'three'
import type {Sim} from '../engine/world'
import type {viewCamera} from './camera-projection'

type Sweep=NonNullable<ReturnType<typeof viewCamera>['framing']>['sweep']
const {degToRad}=MathUtils
const margin=.0001 // metres, conservative at contact with Rapier's float32 shapes

// Test the legal orbit, not just the rendered poses. A fast turn can cross
// a thin wall between two frames. A patch fits in a ball about its midpoint:
// pitch speed is R and yaw speed is at most R cos(minPitch), orthogonal to it.
function crosses(sweep:NonNullable<Sweep>,radius:number,distance:(point:Vector3)=>number){
  const {center,yawLimit,minPitch,maxPitch}=sweep
  const point=new Vector3()
  function visit(yaw:number,pitch:number,dy:number,dp:number):boolean{
    point.setFromSphericalCoords(radius,Math.PI/2-pitch,yaw).add(center)
    const gap=distance(point)
    if(gap<=margin)return true
    const horizontal=dy*Math.cos(pitch-dp)
    const bound=radius*Math.hypot(horizontal,dp)
    if(gap>bound+margin)return false
    if(bound<=margin)return true
    return horizontal>dp
      ?visit(yaw-dy/2,pitch,dy/2,dp)||visit(yaw+dy/2,pitch,dy/2,dp)
      :visit(yaw,pitch-dp/2,dy,dp/2)||visit(yaw,pitch+dp/2,dy,dp/2)
  }
  return visit(0,degToRad((minPitch+maxPitch)/2),degToRad(yawLimit),degToRad((maxPitch-minPitch)/2))
}

// The orbit has a fixed radius. Check its complete range once per new lens.
// Sightline occlusion is legitimate, only the eye itself must stay outside.
// Victory retreat is straight and is checked before the first moving frame.
export function eyeClearance(sim:Sim,sweep:Sweep,scenery:Object3D[]=[]){
  const solids=sim.items.filter(o=>o.s.physics?.type==='fixed')
  let checked:Camera|undefined
  return (camera:Camera,radius:number,retreat=0)=>{
    if(!retreat&&camera===checked)return
    const eye=camera.position
    const ray=retreat?new Ray(eye,camera.getWorldDirection(new Vector3()).negate()):null
    for(const o of solids){
      if(!o.alive||!o.body.isEnabled())continue
      for(const [i,c] of o.colliders.entries()){
        if(!c.isEnabled()||c.isSensor())continue
        if(c.containsPoint(eye))throw Error(`E_FRAMING /scene/framing 相机位于实体 ${o.s.id} 内，请调整镜头范围或旋转限角`)
        if(camera!==checked&&sweep&&
          Math.abs(sweep.center.distanceTo(c.translation())-radius)<=Math.hypot(...o.parts[i].size)/2+margin&&
          crosses(sweep,radius,p=>{
            const hit=c.projectPoint(p,true)
            return !hit||hit.isInside?0:p.distanceTo(hit.point)
          }))
          throw Error(`E_FRAMING /scene/orbit 镜头旋转路径穿过实体 ${o.s.id}，请调整镜头范围或旋转限角`)
        if(ray&&c.castRay(ray,retreat,true)>=0)throw Error(`E_FRAMING /onWin/0/motion 镜头后移路径被实体 ${o.s.id} 阻挡`)
      }
    }
    checkScenery(scenery,camera,radius,camera===checked?undefined:sweep,retreat)
    checked=camera
  }
}

// Static art may have no Rapier proxy, or extend past it. A box is useful for
// rejecting remote geometry, never for deciding a hit through a doorway.
function checkScenery(roots:Object3D[],camera:Camera,radius:number,sweep:Sweep,retreat:number){
  const eye=camera.position,away=camera.getWorldDirection(new Vector3()).negate()
  const segment=new Sight(eye,away),end=segment.at(retreat,new Vector3())
  const scratch=new Vector3(),closest=new Vector3()
  function relevant(bounds:Box3){
    if(bounds.isEmpty())return false
    if(bounds.distanceToPoint(eye)<=retreat+margin)return true
    if(!sweep||bounds.distanceToPoint(sweep.center)>radius+margin)return false
    const {min,max}=bounds,center=sweep.center
    const extent=(k:'x'|'y'|'z')=>Math.max(Math.abs(min[k]-center[k]),Math.abs(max[k]-center[k]))
    return Math.hypot(extent('x'),extent('y'),extent('z'))>=radius-margin
  }
  function inspect(mesh:Mesh,transform:Matrix4,label:string){
    const g=mesh.geometry,index=g.index
    if(!g.boundingBox)g.computeBoundingBox()
    const bounds=g.boundingBox!.clone().applyMatrix4(transform)
    if(!relevant(bounds))return
    const triangle=new Triangle(),box=new Box3()
    const {a,b,c}=triangle
    const vertex=(v:Vector3,i:number)=>mesh.getVertexPosition(index?index.getX(i):i,v).applyMatrix4(transform)
    const distance=(p:Vector3)=>triangle.closestPointToPoint(p,closest).distanceTo(p)
    const blocked=(path:string)=>{throw Error('E_FRAMING '+path+' 与可见静态网格 '+label+' 相交，请调整场景或限角')}
    // For a fixed eye already inside a closed solid, no surface need touch
    // the eye. Weld coincident seam vertices only for this parity check.
    const enclosed=bounds.containsPoint(eye)
    const edges=new Set<string>(),hits=new Set<number>()
    const probe=new Sight(eye,new Vector3(.431,.729,.273).normalize())
    function edge(a:Vector3,b:Vector3){
      const x=a.toArray().join(','),y=b.toArray().join(',')
      const key=x<y?x+'|'+y:y+'|'+x
      if(!edges.delete(key))edges.add(key)
    }
    const count=index?index.count:g.attributes.position.count
    const groups=Array.isArray(mesh.material)?g.groups:[{start:0,count,materialIndex:0}]
    for(const group of groups){
      const mat=Array.isArray(mesh.material)?mesh.material[group.materialIndex??0]:mesh.material
      if(!mat?.visible||mat.transparent&&mat.opacity===0||mat.opacity<mat.alphaTest)continue
      const limit=Math.min(count,group.start+group.count,g.drawRange.start+g.drawRange.count)
      for(let i=Math.max(group.start,g.drawRange.start);i+2<limit;i+=3){
        vertex(a,i);vertex(b,i+1);vertex(c,i+2)
        if(!triangle.getArea())continue
        if(enclosed){
          edge(a,b);edge(b,c);edge(c,a)
          if(probe.intersectTriangle(a,b,c,false,scratch))hits.add(Math.round(eye.distanceTo(scratch)*1e8))
        }
        if(!relevant(box.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c)))continue
        if(distance(eye)<=margin)blocked('/scene/framing 眼位')
        if(sweep&&crosses(sweep,radius,distance))blocked('/scene/orbit 旋转路径')
        if(retreat){
          const onEdge=(u:Vector3,v:Vector3)=>segment.distanceSqToSegment(u,v,scratch)<=margin*margin&&
            eye.distanceTo(scratch)<=retreat+margin
          if(distance(end)<=margin||segment.intersectTriangle(a,b,c,false,scratch)&&
            eye.distanceTo(scratch)<=retreat+margin||onEdge(a,b)||onEdge(b,c)||onEdge(c,a))
            blocked('/onWin/0/motion 后移路径')
        }
      }
    }
    if(enclosed&&!edges.size&&hits.size%2)blocked('/scene/framing 眼位')
  }
  roots.forEach((root,i)=>{
    for(let p:Object3D|null=root;p;p=p.parent)if(!p.visible)return
    root.updateWorldMatrix(true,true)
    root.traverseVisible(node=>{
      if(!(node instanceof Mesh)||!node.layers.test(camera.layers))return
      const name=root.userData.visualId||root.name||node.name||'#'+i
      if(node instanceof InstancedMesh){
        const m=new Matrix4()
        for(let k=0;k<node.count;k++){
          node.getMatrixAt(k,m)
          inspect(node,m.premultiply(node.matrixWorld),name)
        }
      }else inspect(node,node.matrixWorld,name)
    })
  })
}
