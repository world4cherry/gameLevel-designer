import {sha256 as hash} from '@noble/hashes/sha2.js'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {validateArt} from '../contracts/art'
import type {Sim,Level} from '../engine/world'
import './gallery.css'
import {setup,bindView,disposeTrees} from './stage'
import {miniature,railArrows,type Model} from './miniatures'
import {resource} from './resources'
import './collection.css'
const el=(s:string)=>document.querySelector<HTMLElement>(s)!
type Placement={asset:string,position:[number,number,number],bind?:string,extent:number,yaw:number,pivot:string,stretch?:[number,number,number]}
export async function gallery(sim:Sim,level:Level,canvas:HTMLCanvasElement,signal:AbortSignal,external=false){
 signal.throwIfAborted()
 const url=`/levels/${level.id}/${level.revision}/art.json`
 const response=await resource(url,signal);if(!response.ok)throw Error('美术清单不可用')
 const art=await response.json();signal.throwIfAborted();validateArt(art,level)
 const {palette}=art;document.body.classList.add('gallery')
 for(const [k,v] of Object.entries(palette))document.body.style.setProperty('--'+k,String(v))
 el('.brand').lastChild!.textContent='  物境  /  3D'
 el('small').textContent=art.credit
 el('h1').textContent=level.scene.title??art.title
 document.title=el('h1').textContent+' · 物境'
 el('main p').textContent=level.scene.task??(art.task+(level.winCondition.type==='hold'?'，松手保持 '+level.winCondition.seconds+' 秒':''))
 el('nav').replaceChildren()
 if(!external)for(const {label,revision,id=level.id} of art.navigation){
  const a=document.createElement('a')
  a.href=`?id=${id}&v=${revision}`
  a.textContent=label
  if(id===level.id&&level.revision===revision){a.className='active';a.setAttribute('aria-current','page')}
  el('nav').append(a)
 }
 if(art.models){
  document.body.classList.add('collection')
  el('.brand').lastChild!.textContent=' 小小物境'
  const n=external?-1:art.navigation.findIndex((link:{id:string,revision:number})=>link.id===level.id&&link.revision===level.revision)
  if(n>=0)el('small').textContent='第 '+String(n+1).padStart(2,'0')+' 关'
  else el('small').textContent=art.credit
 }
 const manager=new T.LoadingManager();manager.setURLModifier(u=>{if(!u.startsWith('blob:'))throw Error('拒绝外链贴图');return u})
 const loader=new GLTFLoader(manager),templates=new Map<string,T.Group>()
 const cleanup=()=>disposeTrees([...templates.values()])
 signal.addEventListener('abort',cleanup,{once:true})
 let loaded=0
 await Promise.all(art.assets.map(async({id,sha256,bytes}:{id:string,sha256:string,bytes:number})=>{
  const resp=await resource('/models/'+sha256+'.glb',signal);if(!resp.ok)throw Error('模型不可用 '+id)
  const b=await resp.arrayBuffer()
  const digest=Array.from(crypto.subtle?new Uint8Array(await crypto.subtle.digest('SHA-256',b)):hash(new Uint8Array(b))).map(v=>v.toString(16).padStart(2,'0')).join('')
  if(b.byteLength!==bytes||digest!==sha256)throw Error('模型校验失败 '+id)
  signal.throwIfAborted()
  const model=(await loader.parseAsync(b,'')).scene
  if(signal.aborted){disposeTrees([model]);signal.throwIfAborted()}
  el('#status').textContent='正在加载模型　'+(++loaded)+' / '+art.assets.length
  model.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=true;o.receiveShadow=true}});templates.set(id,model)
 }))
 const stage=setup(canvas,level,signal,[...templates.values()]),{gl,scene}=stage
 signal.removeEventListener('abort',cleanup)
 gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFShadowMap
 const light=new T.DirectionalLight(0xfff3df,2.15);light.position.set(-4,9,3);light.castShadow=true;light.shadow.mapSize.set(1024,1024);light.shadow.normalBias=.015;light.shadow.bias=-.00035
 Object.assign(light.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.1,far:25});light.shadow.camera.updateProjectionMatrix()
 scene.add(light,new T.HemisphereLight(0xfffaf1,0xb6bccc,1.75))
 const bodies=sim.items.map(o=>{const g=new T.Group();g.userData.item=o.s.id;scene.add(g);return g})
 const visuals:T.Object3D[]=[]
 for(const model of (art.models??[]) as Model[]){
  const parent=model.bind?bodies[sim.items.findIndex(o=>o.s.id===model.bind)]:scene
  const mesh=miniature(model)
  if(import.meta.env.MODE==='observe'&&!model.bind)mesh.userData.visualId='/models/'+art.models.indexOf(model)
  parent.add(mesh)
  visuals.push(mesh)
 }
 for(const p of art.placements as Placement[]){
  const model=templates.get(p.asset)!.clone(true),holder=new T.Group();holder.add(model)
  if(import.meta.env.MODE==='observe'&&!p.bind)holder.userData.visualId='/placements/'+art.placements.indexOf(p)
  const bounds=new T.Box3().setFromObject(model,true),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3())
  if(p.pivot==='top')center.y=bounds.max.y;if(p.pivot==='base')center.y=bounds.min.y
  model.position.sub(center);holder.scale.setScalar(p.extent/Math.max(size.x,size.y,size.z));if(p.stretch)holder.scale.multiply(new T.Vector3(...p.stretch))
  holder.position.set(...p.position);holder.rotation.y=p.yaw*Math.PI/180
  // GLTF clones share materials. Isolate each interactive instance's emissive state.
  if(p.bind)model.traverse(node=>{
   if(node instanceof T.Mesh){
    node.material=Array.isArray(node.material)?node.material.map(m=>m.clone()):node.material.clone()
   }
  })
  const parent=p.bind?bodies[sim.items.findIndex(o=>o.s.id===p.bind)]:scene;parent.add(holder);visuals.push(holder)
 }
 // Keep the movement direction in the collider frame. The arrows follow
 // the visual top and never replace the actual GLB as a grab surface.
 for(const [i,{s,size}] of sim.items.entries()){
  if(!s.behaviors?.some(b=>b.type==='drag'&&b.rail))continue
  bodies[i].add(railArrows(bodies[i],size,!!s.physics.translations?.[2]))
 }
 const board=new T.Mesh(new RoundedBoxGeometry(8,.36,7,3,.16),new T.MeshStandardMaterial({color:palette.base,roughness:.85}));board.position.y=-.195;board.receiveShadow=true
 if(!art.models&&!sim.items.some((o,i)=>o.s.physics.type==='fixed'&&bodies[i].children.length)){
  scene.add(board);visuals.push(board)
 }else{board.geometry.dispose();board.material.dispose()}
 for(const z of art.models?[]:level.zones){
  const map=document.createElement('canvas');map.width=256;map.height=512;const c=map.getContext('2d')!;c.beginPath();c.roundRect(6,6,244,500,22);c.clip();c.fillStyle=palette.accent;c.globalAlpha=.18;c.fillRect(0,0,256,512);c.globalAlpha=.33;c.strokeStyle=palette.accent;c.lineWidth=13
  for(let i=-256;i<800;i+=44){c.beginPath();c.moveTo(0,i);c.lineTo(256,i-156);c.stroke()}
  c.globalAlpha=1;c.strokeStyle='#fff9de';c.lineWidth=7;c.setLineDash([20,12]);c.beginPath();c.roundRect(11,11,234,490,18);c.stroke()
  const tex=new T.CanvasTexture(map);tex.colorSpace=T.SRGBColorSpace
  const patch=new T.Mesh(new T.PlaneGeometry(z.size[0],z.size[2]),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));patch.rotation.x=-Math.PI/2;patch.position.set(z.center[0],.018,z.center[2]);scene.add(patch)
 }
 canvas.dataset.models=String(templates.size+(art.models?.length??0))
 return bindView(stage,sim,bodies,visuals)
}
