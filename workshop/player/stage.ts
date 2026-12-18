import * as T from 'three'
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
  const center=new T.Vector3(0,art ? .4 : .6,0)
  camera.position.set(0,art?12.4:13.6,10)
  camera.lookAt(center)
  const range=camera.position.distanceTo(center)
  let width=0
  function resize(){
    width=Math.min(innerWidth/9.5,innerHeight/(art?13.3:13))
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
  return {gl,scene,camera,scale:()=>width}
}

type Stage=ReturnType<typeof setup>
type Item=Sim['items'][number]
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
  function pick(point:{clientX:number,clientY:number}){
    aim(point)
    // A visible foreground decoration blocks selection. Hidden/dead items do not.
    for(const hit of ray.intersectObjects(visuals,true)){
      let node:T.Object3D|null=hit.object
      let selected:Item|undefined
      while(node?.visible) {
        selected=roots.get(node)??selected
        node=node.parent
      }
      if(!node) return selected
    }
  }
  // The physical pose is frozen during a translation-only presentation.
  // Measure all mesh vertices once, including offsets and local scales in the GLB.
  let offsets:T.Box3|undefined
  function render(motion?:Motion,elapsed=0,pressed?:Item){
    sim.items.forEach((o,i)=>{
      const body=bodies[i],p=o.body.translation()
      body.visible=o.alive && o.body.isEnabled()
      body.position.copy(motion?.target===o.s.id ? lerpPosition(p,motion,elapsed) : p)
      body.quaternion.copy(o.body.rotation())
      const shadow=shadows[i]
      if(shadow){
        shadow.visible=body.visible
        shadow.position.set(body.position.x+.09,.035,body.position.z+.09)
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
  function project(body:T.Object3D){
    const p=body.position.clone().project(camera)
    return [(p.x+1)*innerWidth/2,(1-p.y)*innerHeight/2]
  }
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
    return {frames:sim.frames,width:stage.scale(),screen,visible,visuals:rendered,
      resources:{...gl.info.memory,bodies:sim.world.bodies.len(),colliders:sim.world.colliders.len()}}
  }
  return {aim,pick,render,...(import.meta.env.MODE==='observe'?{observe}:{})}
}
