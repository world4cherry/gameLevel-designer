import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type {Sim,Level} from '../engine/world'
export function view(sim:Sim,level:Level,canvas:HTMLCanvasElement){
 const gl=new T.WebGLRenderer({canvas,antialias:true,alpha:true})
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,100)
 camera.position.set(0,13.6,10);camera.lookAt(0,.6,0)
 let width=0
 function resize(){
  width=Math.min(innerWidth/9.5,innerHeight/13)
  camera.left=-innerWidth/width/2;camera.right=-camera.left;camera.top=innerHeight/width/2;camera.bottom=-camera.top
  camera.updateProjectionMatrix();gl.setPixelRatio(Math.min(devicePixelRatio,2));gl.setSize(innerWidth,innerHeight)
 }
 resize();window.addEventListener('resize',resize)
 scene.add(new T.HemisphereLight(0xfff8e6,0xb1d9ec,1.85))
 const sun=new T.DirectionalLight(0xfff4db,2.1);sun.position.set(-4,9,4);scene.add(sun)
 function mesh(geom:T.BufferGeometry,color:string,parent:T.Object3D=scene){
  const m=new T.Mesh(geom,new T.MeshStandardMaterial({color,flatShading:true}));parent.add(m);return m
 }
 const box=(w:number,h:number,d:number,r=.08)=>new RoundedBoxGeometry(w,h,d,2,r)
 const models=sim.items.map(({s,size:[w,h,d],radius})=>{
  const base=s.physics.type==='fixed',body=mesh(radius?new T.IcosahedronGeometry(radius,2):box(w,h,d,.19),s.color??(base?'#ffefc6':'#ff784e'))
  if(base){
   mesh(box(w+.05,.36,d+.05,.15),'#267979',body).position.y=-h/2-.1
   for(const i of [-1,1])for(const j of [-1,1]){
    const peg=mesh(new T.CylinderGeometry(.086,.086,.04,8),'#bf935c',body);peg.position.set(i*(w/2-.38),h/2,j*(d/2-.38))
   }
  }else{
   const outline=new T.Mesh(body.geometry,new T.MeshBasicMaterial({color:0x783b32,side:T.BackSide}));outline.scale.setScalar(1.036);body.add(outline)
   if(radius){
    // Tiny face mounted on the visible hemisphere.
    const face=new T.Group();face.rotation.x=-.915;body.add(face)
    for(const sign of [-1,1]){
     const eye=mesh(new T.SphereGeometry(radius*.085,8,6),'#472332',face);eye.scale.y=1.42;eye.position.set(sign*.29*radius,.06*radius,.95*radius)
    }
    const smile=mesh(new T.TorusGeometry(.14*radius,.033*radius,5,12,Math.PI),'#472332',face);smile.rotation.z=Math.PI;smile.position.set(0,-radius*.08,radius*.99)
    const glint=mesh(new T.SphereGeometry(.11*radius,8,5),'#fff4c4',face);glint.position.set(-radius*.4,radius*.51,radius*.76)
   }
  }
  const shadow=new T.Mesh(new T.CircleGeometry(w*.55,32),new T.MeshBasicMaterial({color:0x5e3931,transparent:true,opacity:base?0:.22,depthWrite:false}));shadow.rotation.x=-Math.PI/2;scene.add(shadow)
  return {body,shadow}
 })
 for(const {center:[x,,z],size:[w,,d]} of level.zones){
  const tex=document.createElement('canvas');tex.width=256;tex.height=512
  const c=tex.getContext('2d')!;c.fillStyle='#ffc16b';c.fillRect(0,0,256,512);c.strokeStyle='#ffab52';c.lineWidth=22
  for(let i=-256;i<820;i+=65){c.beginPath();c.moveTo(0,i);c.lineTo(256,i-160);c.stroke()}
  c.strokeStyle='#d97835';c.lineWidth=9;c.strokeRect(0,0,256,512);c.strokeStyle='white';c.lineWidth=4;c.setLineDash([18,12]);c.strokeRect(12,12,232,488)
  const map=new T.CanvasTexture(tex);map.colorSpace=T.SRGBColorSpace
  const patch=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map}));patch.rotation.x=-Math.PI/2;patch.position.set(x,.006,z);scene.add(patch)
  for(const sign of [-1,1])for(const n of [0,1])for(const dir of [-1,1]){
   const arrow=mesh(box(.13,.04,.42,.02),'#47b49a');arrow.position.set(x+sign*(w/2+1.05+n*.38),.02,z+dir*.128);arrow.rotation.y=-sign*dir*.78
  }
 }
 const ray=new T.Raycaster()
 function aim(e:PointerEvent){ray.setFromCamera(new T.Vector2(e.clientX*2/innerWidth-1,1-e.clientY*2/innerHeight),camera);return ray.ray}
 function pick(e:PointerEvent){aim(e);const hit=ray.intersectObjects(models.map(m=>m.body),false)[0];return sim.items[models.findIndex(m=>m.body===hit?.object)]}
 function render(){
  sim.items.forEach((o,i)=>{
   const {body,shadow}=models[i],p=o.body.translation();body.position.copy(p);body.quaternion.copy(o.body.rotation());body.material.emissive.setHex(o.dragging?0x593611:0);shadow.position.set(p.x+.09,.035,p.z+.09)
  });gl.render(scene,camera)
 }
 function observe(){return {frames:sim.frames,width,screen:Object.fromEntries(models.map(({body},i)=>{const p=body.position.clone().project(camera);return [sim.items[i].s.id,[(p.x+1)*innerWidth/2,(1-p.y)*innerHeight/2]]}))}}
 return {aim,pick,render,observe}
}
