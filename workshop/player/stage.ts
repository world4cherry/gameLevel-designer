import * as T from 'three'
import {QueryFilterFlags,Ray} from '@dimforge/rapier3d-compat'
import {orbitCamera} from './orbit'
import type {Level, Sim} from '../engine/world'
import type {Motion} from '../engine/types'

/** A single level owns its GPU allocations, including bitmaps decoded by GLTFLoader. */
export function disposeTrees(roots:T.Object3D[]) {
  const geometries=new Set<T.BufferGeometry>()
  const materials=new Set<T.Material>()
  const textures=new Set<T.Texture>()
  const bitmaps=new Set<ImageBitmap>()
  for(const root of roots) root.traverse(node=>{
    if(node instanceof T.DirectionalLight) node.shadow.dispose()
    if(node instanceof T.SkinnedMesh) node.skeleton.dispose()
    if(node instanceof T.Mesh){
      geometries.add(node.geometry)
      for(const material of [node.material].flat()) materials.add(material)
    }
  })
  for(const geo of geometries) geo.dispose()
  for(const material of materials){
    for(const entry of Object.values(material)) if(entry instanceof T.Texture) textures.add(entry)
    material.dispose()
  }
  for(const tex of textures){
    if(typeof ImageBitmap!=='undefined' && tex.image instanceof ImageBitmap) bitmaps.add(tex.image)
    tex.dispose()
  }
  for(const image of bitmaps) image.close()
}

export function setup(canvas:HTMLCanvasElement,level:Level,signal:AbortSignal,resources:T.Object3D[]=[]) {
  signal.throwIfAborted()
  const gl=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
  const scene=new T.Scene()
  signal.addEventListener('abort',()=>{
    disposeTrees([scene,...resources])
    gl.resetState()
    gl.clear()
    gl.dispose()
  },{once:true})
  const art=!!level.scene.art
  const camera=level.scene.camera==='perspective' ? new T.PerspectiveCamera(45,1,.1,100)
    : new T.OrthographicCamera(-1,1,1,-1,.1,100)
  const center=level.scene.orbit?.center?new T.Vector3(...level.scene.orbit.center):new T.Vector3(0,art ? .4 : .6,0)
  camera.position.set(0,art?12:13,10).add(center)
  camera.lookAt(center)
  const orbit=level.scene.orbit?orbitCamera(camera,center,level.scene.orbit):undefined
  const range=camera.position.distanceTo(center)
  let width=0
  function resize(){
    width=document.body.classList.contains('collection')
      ?Math.min(innerWidth/9.45,Math.max(innerHeight-256,innerHeight*.56)/6.6,innerHeight/9.8)
      :Math.min(innerWidth/9.5,innerHeight/(art?13.3:13))
    width=Math.max(1,width)
    const halfHeight=innerHeight/width/2
    if(camera instanceof T.PerspectiveCamera){
      camera.fov=T.MathUtils.radToDeg(2*Math.atan(halfHeight/range))
      camera.aspect=innerWidth/innerHeight
    }else{
      camera.left=-innerWidth/width/2
      camera.right=-camera.left
      camera.top=halfHeight
      camera.bottom=-halfHeight
    }
    camera.updateProjectionMatrix()
    gl.setPixelRatio(Math.min(devicePixelRatio,2))
    // A stale inline pixel width can keep the mobile layout wider than a newly narrowed viewport.
    gl.setSize(innerWidth,innerHeight,false)
  }
  resize()
  window.addEventListener('resize',resize,{signal})
  return {gl,scene,camera,orbit,scale:()=>width*camera.zoom}
}

type Stage=ReturnType<typeof setup>
type Item=Sim['items'][number]

// A placement hint only. The simulation decides actual contact and support.
function below(sim:Sim,o:Item,owners:Map<number,string>){
  const p=o.body.translation()
  const down=new Ray(p,{x:0,y:-1,z:0})
  const hit=sim.world.castRay(down,32,true,QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,o.body)
  if(!hit) return null
  const id=owners.get(hit.collider.handle)
  if(!id) return null
  let depth=0
  for(const c of o.colliders) if(c.isEnabled()) depth=Math.max(depth,c.castRay(down,32,false))
  return {id,y:p.y-hit.timeOfImpact,gap:Math.max(0,hit.timeOfImpact-depth)}
}
export function checkPassage(bounds:T.Box3,finish:NonNullable<Motion['finish']>,atStart:boolean){
  const {axis,direction,line}=finish
  const tail=(direction===1?bounds.min:bounds.max)[axis]
  if(bounds.isEmpty() || !Number.isFinite(tail) || (direction*(tail-line)>0)===atStart)
    throw Error('/onWin/0/motion/finish '+(atStart?'演出起点无效':'模型尾端未越过终点'))
}

export function lerpPosition(origin:T.Vector3Like,motion:Motion,elapsed:number){
  const t=Math.max(0,Math.min(1,elapsed/motion.seconds))
  return new T.Vector3().copy(origin).lerp(new T.Vector3(...motion.to),t)
}

export function bindView(stage:Stage,sim:Sim,bodies:T.Object3D[],visuals:T.Object3D[],
                         shadows:T.Object3D[]=[]) {
  const {gl,camera,scene}=stage
  const ray=new T.Raycaster()
  const moving:T.Object3D[]=[]
  scene.traverse(node=>{if(node.userData.flutter)moving.push(node)})
  const roots=new Map<T.Object3D,Item>(bodies.map((b,i)=>[b,sim.items[i]]))
  const lights=bodies.map((body,i)=>{
    const lamps=new Map<T.MeshStandardMaterial,T.Color>()
    const toggle=sim.items[i].s.behaviors?.some(b=>b.type==='click' && b.action==='toggle')
    body.traverse(node=>{
      if(node instanceof T.Mesh) for(const m of [node.material].flat())
        if(m instanceof T.MeshStandardMaterial) lamps.set(m,m.emissive.clone())
    })
    return {lamps,toggle}
  })
  function aim(point:{clientX:number,clientY:number}){
    ray.setFromCamera(new T.Vector2(point.clientX*2/innerWidth-1,1-point.clientY*2/innerHeight),camera)
    return ray.ray
  }
  function pick(point:{clientX:number,clientY:number},out?:T.Vector3){
    aim(point)
    // A visible foreground decoration blocks selection. Hidden/dead items do not.
    for(const hit of ray.intersectObjects(visuals,true)){
      let node:T.Object3D|null=hit.object
      let selected:Item|undefined
      while(node?.visible) {
        selected=roots.get(node)??selected
        node=node.parent
      }
      if(!node){
        if(selected&&out) out.copy(hit.point)
        return selected
      }
    }
  }
  // The physical pose is frozen during a translation-only presentation.
  // Measure all mesh vertices once, including offsets and local scales in the GLB.
  let offsets:T.Box3|undefined
  let anchor:{item:Item,local:T.Vector3}|undefined
  function setAnchor(item?:Item,point?:T.Vector3){
    anchor=item&&point?{item,local:bodies[sim.items.indexOf(item)].worldToLocal(point.clone())}:undefined
  }
  const supports:Record<string,NonNullable<ReturnType<typeof below>>>=Object.create(null)
  const owners=new Map<number,string>()
  for(const o of sim.items) for(const c of o.colliders??[]) owners.set(c.handle,o.s.id)
  const opacity=shadows.map(s=>s instanceof T.Mesh ? s.material.opacity:0)
  // Art models already cast real shadows. Add a small landing marker under the
  // held body so its vertical projection is visible from oblique angles.
  const marker=new T.Mesh(new T.RingGeometry(.84,1,48),
    new T.MeshBasicMaterial({color:0x177769,side:T.DoubleSide,transparent:true,opacity:.72,depthWrite:false}))
  marker.rotation.x=-Math.PI/2
  marker.visible=false
  scene.add(marker)
  function render(motion?:Motion,elapsed=0,pressed?:Item){
    marker.visible=false
    for(const node of moving){
      const {start,amplitude}=node.userData.flutter
      node.rotation.z=start+amplitude*Math.sin(sim.tick*.63)
    }
    sim.items.forEach((o,i)=>{
      const body=bodies[i],p=o.body.translation()
      body.visible=o.alive && o.body.isEnabled()
      body.position.copy(motion?.target===o.s.id ? lerpPosition(p,motion,elapsed) : p)
      body.quaternion.copy(o.body.rotation())
      const shadow=shadows[i]
      const support=body.visible&&(o.dragging||shadow&&o.s.physics.type!=='fixed')?below(sim,o,owners):null
      if(support) supports[o.s.id]=support
      else delete supports[o.s.id]
      if(shadow){
        shadow.visible=body.visible&&!!support
        if(support){
          const lift=Math.min(support.gap,3)
          shadow.position.set(body.position.x+.07,support.y+.009,body.position.z+.07)
          shadow.scale.setScalar(1+lift*.12)
          if(shadow instanceof T.Mesh) shadow.material.opacity=opacity[i]/(1+lift)
        }
      }
      if(o.dragging&&support&&support.gap>.05){
        marker.position.set(p.x,support.y+.042,p.z)
        marker.scale.setScalar(T.MathUtils.clamp(o.size[0]*.36,.12,.38))
        marker.visible=true
      }
      const {lamps,toggle}=lights[i]
      for(const [material,base] of lamps){
        material.emissive.copy(base)
        if(toggle) material.emissive.setHex(o.on?0xffbc43:0)
        if(o.dragging||pressed===o) material.emissive.addScalar(.16)
      }
    })
    gl.render(scene,camera)
    if(motion && (motion.finish || import.meta.env.MODE==='observe')){
      const body=bodies[sim.items.findIndex(o=>o.s.id===motion.target)]
      if(!body.visible && motion.finish) throw Error('/onWin/0/motion/target 演出对象不可见')
      offsets??=new T.Box3().setFromObject(body,true).translate(body.position.clone().negate())
      const box=offsets.clone().translate(body.position)
      if(motion.finish && (elapsed===0 || elapsed>=motion.seconds)) checkPassage(box,motion.finish,elapsed===0)
      if(import.meta.env.MODE==='observe') return {position:body.position.toArray(),
        bounds:{min:box.min.toArray(),max:box.max.toArray()}}
    }
  }
  function toScreen(position:T.Vector3){
    const p=position.clone().project(camera)
    return [(p.x+1)*innerWidth/2,(1-p.y)*innerHeight/2]
  }
  const project=(body:T.Object3D)=>toScreen(body.position)
  function observe(){
    const screen:Record<string,number[]>=Object.create(null)
    const visible:Record<string,boolean>=Object.create(null)
    const rendered:Record<string,{position:number[],emissive:number[],colors:number[]}>=Object.create(null)
    bodies.forEach((body,i)=>{
      const o=sim.items[i],id=o.s.id
      const [x,y]=screen[id]=project(body)
      visible[id]=body.visible&&x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&pick({clientX:x,clientY:y})===o
      const materials=Array.from(lights[i].lamps.keys())
      rendered[id]={position:body.position.toArray(),emissive:materials.map(m=>m.emissive.getHex()),
        colors:materials.map(m=>m.color.getHex())}
    })
    const matrix=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray()
    const world=anchor&&bodies[sim.items.indexOf(anchor.item)].localToWorld(anchor.local.clone())
    const grab=anchor&&world?{id:anchor.item.s.id,local:anchor.local.toArray(),world:world.toArray(),screen:toScreen(world)}:null
    return {frames:sim.frames,width:stage.scale(),screen,visible,visuals:rendered,
      orbit:stage.orbit?.read()??null,grab,supports,
      projection:{matrix,width:innerWidth,height:innerHeight},
      resources:{...gl.info.memory,bodies:sim.world.bodies.len(),colliders:sim.world.colliders.len()}}
  }
  function center(item:Item){
    const [x,y]=project(bodies[sim.items.indexOf(item)])
    return {center:[x,y],visible:x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&pick({clientX:x,clientY:y})===item}
  }
  return {aim,pick,render,orbit:stage.orbit,...(import.meta.env.MODE==='observe'?{observe,center,setAnchor}:{})}
}
