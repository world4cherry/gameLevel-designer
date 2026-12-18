import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {validateArt} from '../contracts/art'
import type {Sim,Level} from '../engine/world'
import './gallery.css'
const el=(s:string)=>document.querySelector<HTMLElement>(s)!
type Placement={asset:string,position:[number,number,number],bind?:string,extent:number,yaw:number,pivot:string,stretch?:[number,number,number]}
export async function gallery(sim:Sim,level:Level,canvas:HTMLCanvasElement){
 const url=`/levels/${level.id}/${level.revision}/art.json`
 const response=await fetch(url);if(!response.ok)throw Error('美术清单不可用')
 const art=await response.json();validateArt(art,level)
 const {palette}=art;document.body.classList.add('gallery')
 for(const [k,v] of Object.entries(palette))document.body.style.setProperty('--'+k,String(v))
 el('.brand').lastChild!.textContent='  物境  /  3D'
 el('small').textContent=art.credit;el('h1').textContent=art.title;document.title=art.title+' · 物境'
 el('main p').firstChild!.textContent=art.task+'，松手保持 '
 el('nav').replaceChildren()
 for(const {label,revision} of art.navigation){const a=document.createElement('a');a.href=`?id=${level.id}&v=${revision}`;a.textContent=label;if(level.revision===revision)a.className='active';el('nav').append(a)}
 const manager=new T.LoadingManager();manager.setURLModifier(u=>{if(!u.startsWith('blob:'))throw Error('拒绝外链贴图');return u})
 const loader=new GLTFLoader(manager),templates=new Map<string,T.Group>()
 await Promise.all(art.assets.map(async({id,sha256,bytes}:{id:string,sha256:string,bytes:number})=>{
  const resp=await fetch('/models/'+sha256+'.glb');if(!resp.ok)throw Error('模型不可用 '+id)
  const b=await resp.arrayBuffer()
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).map(v=>v.toString(16).padStart(2,'0')).join('')
  if(b.byteLength!==bytes||digest!==sha256)throw Error('模型校验失败 '+id)
  const model=(await loader.parseAsync(b,'')).scene
  model.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=true;o.receiveShadow=true}});templates.set(id,model)
 }))
 const gl=new T.WebGLRenderer({canvas,alpha:true,antialias:true});gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFShadowMap
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,80)
 camera.position.set(0,12.4,10);camera.lookAt(0,.4,0)
 let width=0
 function resize(){width=Math.min(innerWidth/9.5,innerHeight/13.3);camera.top=innerHeight/width/2;camera.bottom=-camera.top;camera.right=innerWidth/width/2;camera.left=-camera.right;camera.updateProjectionMatrix();gl.setPixelRatio(Math.min(devicePixelRatio,2));gl.setSize(innerWidth,innerHeight)}
 resize();window.addEventListener('resize',resize)
 const light=new T.DirectionalLight(0xfff3df,2.15);light.position.set(-4,9,3);light.castShadow=true;light.shadow.mapSize.set(1024,1024);light.shadow.normalBias=.015;light.shadow.bias=-.00035
 Object.assign(light.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.1,far:25});light.shadow.camera.updateProjectionMatrix()
 scene.add(light,new T.HemisphereLight(0xfffaf1,0xb6bccc,1.75))
 const bodies=sim.items.map(o=>{const g=new T.Group();g.userData.item=o.s.id;scene.add(g);return g})
 const visuals:T.Object3D[]=[]
 for(const p of art.placements as Placement[]){
  const model=templates.get(p.asset)!.clone(true),holder=new T.Group();holder.add(model)
  const bounds=new T.Box3().setFromObject(model,true),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3())
  if(p.pivot==='top')center.y=bounds.max.y;if(p.pivot==='base')center.y=bounds.min.y
  model.position.sub(center);holder.scale.setScalar(p.extent/Math.max(size.x,size.y,size.z));if(p.stretch)holder.scale.multiply(new T.Vector3(...p.stretch))
  holder.position.set(...p.position);holder.rotation.y=p.yaw*Math.PI/180
  const parent=p.bind?bodies[sim.items.findIndex(o=>o.s.id===p.bind)]:scene;parent.add(holder);visuals.push(holder)
 }
 const board=new T.Mesh(new RoundedBoxGeometry(8,.36,7,3,.16),new T.MeshStandardMaterial({color:palette.base,roughness:.85}));board.position.y=-.195;board.receiveShadow=true
 if(!sim.items.some((o,i)=>o.s.physics.type==='fixed'&&bodies[i].children.length))scene.add(board)
 for(const z of level.zones){
  const map=document.createElement('canvas');map.width=256;map.height=512;const c=map.getContext('2d')!;c.beginPath();c.roundRect(6,6,244,500,22);c.clip();c.fillStyle=palette.accent;c.globalAlpha=.18;c.fillRect(0,0,256,512);c.globalAlpha=.33;c.strokeStyle=palette.accent;c.lineWidth=13
  for(let i=-256;i<800;i+=44){c.beginPath();c.moveTo(0,i);c.lineTo(256,i-156);c.stroke()}
  c.globalAlpha=1;c.strokeStyle='#fff9de';c.lineWidth=7;c.setLineDash([20,12]);c.beginPath();c.roundRect(11,11,234,490,18);c.stroke()
  const tex=new T.CanvasTexture(map);tex.colorSpace=T.SRGBColorSpace
  const patch=new T.Mesh(new T.PlaneGeometry(z.size[0],z.size[2]),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));patch.rotation.x=-Math.PI/2;patch.position.set(z.center[0],.018,z.center[2]);scene.add(patch)
 }
 const ray=new T.Raycaster()
 function aim(e:PointerEvent){ray.setFromCamera(new T.Vector2(e.clientX*2/innerWidth-1,1-e.clientY*2/innerHeight),camera);return ray.ray}
 function pick(e:PointerEvent){aim(e);let obj:T.Object3D|undefined=ray.intersectObjects(visuals,true)[0]?.object;while(obj&&!bodies.includes(obj as T.Group))obj=obj.parent??undefined;return sim.items[bodies.indexOf(obj as T.Group)]}
 function render(){sim.items.forEach((o,i)=>{bodies[i].position.copy(o.body.translation());bodies[i].quaternion.copy(o.body.rotation())});gl.render(scene,camera)}
 function observe(){return {width,frames:sim.frames,screen:Object.fromEntries(bodies.map((o,i)=>{const p=o.position.clone().project(camera);return [sim.items[i].s.id,[(p.x+1)*innerWidth/2,(1-p.y)*innerHeight/2]]}))}}
 canvas.dataset.models=String(templates.size)
 return {aim,pick,render,observe}
}
