import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type {Sim,Level} from '../engine/world'
import {setup,bindView} from './stage'
import shapes from './cozy-shapes.json'

// Geometry-only Cozy parts, embedded so the bare prefab preview still works offline.
function cozy(key:keyof typeof shapes,w:number,h:number,d:number){
 const data=shapes[key]
 const unpack=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.BufferAttribute(new Float32Array(unpack(data.position)),3))
 g.setIndex(new T.BufferAttribute(new Uint16Array(unpack(data.index)),1))
 g.center()
 const size=g.boundingBox!.getSize(new T.Vector3())
 g.scale(w/size.x,h/size.y,d/size.z)
 g.computeVertexNormals()
 return g
}
export function view(sim:Sim,level:Level,canvas:HTMLCanvasElement,signal:AbortSignal){
 const stage=setup(canvas,level,signal)
 const {scene}=stage
 scene.add(new T.HemisphereLight(0xfff8e6,0xb1d9ec,1.85))
 const sun=new T.DirectionalLight(0xfff4db,2.1);sun.position.set(-4,9,4);scene.add(sun)
 function mesh(geom:T.BufferGeometry,color:string,parent:T.Object3D=scene){
  const m=new T.Mesh(geom,new T.MeshStandardMaterial({color,flatShading:true}));parent.add(m);return m
 }
 const box=(w:number,h:number,d:number,r=.08)=>new RoundedBoxGeometry(w,h,d,2,r)
 const models=sim.items.map(({s,radius,size:[w,h,d]})=>{
  const base=s.physics.type==='fixed' && !s.behaviors?.length && s.position[1]+h/2===0
  const book=s.prefab==='book@1'
  const cylinder=s.physics.collider?.shape==='cylinder'
  const body=mesh(cylinder?new T.CylinderGeometry(w/2,w/2,h,24):
    cozy(radius?'sphere':base?'tile':book?'book':'block',w,h,d),s.color??(base?'#ffefc6':'#ff784e'))
  if(book)mesh(cozy('pages',w*.976,h*.84,d*.974),'#fff3ce',body)
  const shadow=new T.Mesh(new T.CircleGeometry(w*.55,32),new T.MeshBasicMaterial({color:0x5e3931,transparent:true,opacity:base?0:.22,depthWrite:false}));shadow.rotation.x=-Math.PI/2;scene.add(shadow)
  return {body,shadow}
 })
 for(const {center:[cx,,cz],size:[width,,depth]} of level.zones){
  // Show only the portion of each sensor on the playable surface. Physical extents are unchanged.
  const left=Math.max(-4,cx-width/2),right=Math.min(4,cx+width/2)
  const front=Math.max(-3.5,cz-depth/2),back=Math.min(3.5,cz+depth/2)
  const w=right-left,d=back-front,x=(right+left)/2,z=(back+front)/2
  if(w<=0||d<=0) continue
  const tex=document.createElement('canvas');tex.width=256;tex.height=512
  const c=tex.getContext('2d')!;c.fillStyle='#ffc16b';c.fillRect(0,0,256,512);c.strokeStyle='#ffab52';c.lineWidth=22
  for(let i=-256;i<820;i+=65){c.beginPath();c.moveTo(0,i);c.lineTo(256,i-160);c.stroke()}
  c.strokeStyle='#d97835';c.lineWidth=9;c.strokeRect(0,0,256,512);c.strokeStyle='white';c.lineWidth=4;c.setLineDash([18,12]);c.strokeRect(12,12,232,488)
  const map=new T.CanvasTexture(tex);map.colorSpace=T.SRGBColorSpace
  const patch=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map}));patch.rotation.x=-Math.PI/2;patch.position.set(x,.006,z);scene.add(patch)
  if(!level.scene.task&&!level.scene.title)for(const sign of [-1,1])for(const n of [0,1])for(const dir of [-1,1]){
   const arrow=mesh(box(.13,.04,.42,.02),'#47b49a');arrow.position.set(x+sign*(w/2+1.05+n*.38),.02,z+dir*.128);arrow.rotation.y=-sign*dir*.78
  }
 }
 const bodies=models.map(m=>m.body)
 return bindView(stage,sim,bodies,bodies,models.map(m=>m.shadow))
}
