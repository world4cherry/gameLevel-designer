// Bundled in memory for an isolated page. No fixture controls are exported to a player.
import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import {setup,bindView,disposeTrees} from '../../workshop/player/stage.ts'
import {controls} from '../../workshop/player/input.ts'
import {simulate} from '../../workshop/engine/world.ts'
import {draw,projector,wire} from '../../workshop/workbench/inspect/overlay.ts'
import {colors,edges,levelFor,rulers} from './fixture-plan.mjs'

const canvas=document.querySelector('#scene')
const overlay=document.querySelector('#collision')
const rulerNames=new Set(rulers.map(([id])=>id))
let live
const arrays=v=>v.toArray()

function grid(parent,lines,color,y=.002){
  const geometry=new T.BufferGeometry().setFromPoints(lines.map(([x,z,h])=>new T.Vector3(x,h??y,z)))
  const segments=new T.LineSegments(geometry,new T.LineBasicMaterial({color}))
  // This ink belongs to its solid support. Three's default line picker adds
  // a one-metre halo, so let the actual printed box own the hit instead.
  segments.raycast=()=>{}
  segments.name='ticks-'+parent.name
  parent.add(segments)
}
function buildBody(item){
  const id=item.s.id,[w,h,d]=item.size
  const ruler=rulerNames.has(id)
  const color=colors[id]??(id.startsWith('door')?colors.door:0x744c38)
  const material=ruler?new T.MeshBasicMaterial({color,toneMapped:false})
    :new T.MeshStandardMaterial({color,roughness:.8})
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),material)
  mesh.name=id
  if(ruler){
    const marks=[]
    for(let n=-5;n<=5;n++){
      const end=n%5===0?.016:-.033
      marks.push([n/10,-.114],[n/10,end])
    }
    grid(mesh,marks,0xffefac,h/2+.002)
  }
  if(id==='floor'||id==='table'){
    const lines=[]
    for(let i=-Math.floor(w);i<=Math.floor(w);i++)lines.push([i/2,-d/2],[i/2,d/2])
    for(let j=-Math.floor(d);j<=Math.floor(d);j++)lines.push([-w/2,j/2],[w/2,j/2])
    grid(mesh,lines,id==='floor'?0x49867c:0xc59465,h/2+.002)
    if(id==='table'){
      const marks=[]
      for(let i=-28;i<=28;i++)marks.push([i/10,2.1],[i/10,i%5===0?1.94:2.04])
      grid(mesh,marks,0x523d2a,h/2+.004)
    }
  }
  if(id==='wall'){
    const lines=[]
    for(let i=-6;i<=6;i++)lines.push([i/2,d/2+.002,-h/2],[i/2,d/2+.002,h/2])
    for(let j=-1;j<=1;j++)lines.push([-w/2,d/2+.002,j/2],[w/2,d/2+.002,j/2])
    grid(mesh,lines,0x58768a)
  }
  return mesh
}

function reset(){
  if(!live)return
  live.abort.abort()
  live.sim.dispose()
  live=null
}
function open(lens){
  reset()
  overlay.hidden=true
  const abort=new AbortController()
  const level=levelFor(lens)
  const sim=simulate(level)
  const stage=setup(canvas,level,abort.signal)
  stage.scene.background=new T.Color(0xf4f1e6)
  const light=new T.DirectionalLight(0xfff6ea,1.65)
  light.position.set(-4,10,6)
  const bodies=sim.items.map(buildBody)
  stage.scene.add(new T.HemisphereLight(0xffffff,0xabc9e2,1.85),light,...bodies)
  const ui=bindView(stage,sim,bodies,bodies)
  const forbidden=()=>{throw Error('unexpected gameplay in projection fixture')}
  const input=controls(canvas,abort.signal,sim,ui,{play:forbidden,burst:forbidden},()=>false)
  const byId=new Map(bodies.map(b=>[b.name,b]))
  live={stage,sim,bodies,ui,input,byId,abort}
  const gl=stage.gl.getContext()
  return {renderer:gl.getParameter(gl.RENDERER),version:gl.getParameter(gl.VERSION),
    width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,level}
}

// Measure the material actually drawn at the interior of a printed ruler.
// Keep the complete patch for inspection, including blended boundary pixels.
function patch([x,y]){
  const gl=live.stage.gl.getContext()
  const bytes=new Uint8Array(5*5*4)
  gl.readPixels(Math.floor(x)-2,gl.drawingBufferHeight-1-Math.floor(y)-2,5,5,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
  const error=gl.getError()
  if(error!==gl.NO_ERROR)throw Error('WebGL readPixels '+error)
  return {x,y,rgba:Array.from(bytes)}
}

function surface(key){
  overlay.hidden=true
  const {ui,byId,sim,input}=live
  const glass=byId.get('glass')
  sim.items.find(o=>o.s.id==='glass').alive=key!=='removed'
  Object.assign(glass.material,{visible:key!=='hidden',transparent:key!=='solid',
    opacity:key==='clear'?0:key==='solid'?1:.32,depthWrite:key==='solid',needsUpdate:true})
  ui.render()
  const target=sim.items.find(o=>o.s.id==='target')
  return {point:ui.center(target).center,start:input.samples.length}
}

function take(angle){
  const {stage,ui,sim,byId}=live
  const camera=stage.camera
  ui.orbit.pose({yaw:angle.yaw,pitch:T.MathUtils.radToDeg(Math.atan2(12,10)),zoom:1})
  surface('glass')
  const observation=ui.observe()
  const snapshot=sim.snapshot()
  const basis=observation.projection
  const pixels=p=>{
    const n=p.clone().project(camera)
    return [basis.left+(1+n.x)*basis.width/2,basis.top+(1-n.y)*basis.height/2]
  }
  function sample(id,from,to){
    const body=byId.get(id)
    const size=new T.Vector3().fromArray(sim.items.find(o=>o.s.id===id).size)
    const a=new T.Vector3(...from),b=new T.Vector3(...to)
    const points=Array.from({length:17},(_,i)=>{
      const p=a.clone().lerp(b,i/16).multiply(size).multiplyScalar(.5).applyMatrix4(body.matrixWorld)
      return {world:arrays(p),screen:pixels(p)}
    })
    return {id,points}
  }
  const gauges=[angle.near,angle.far].map(id=>{
    const row=sample(id,[-1,1,0],[1,1,0])
    const interior=sample(id,[-1,1,.4],[1,1,.4]).points[10]
    return {...row,interior,patch:patch(interior.screen)}
  })
  const geometry=[]
  stage.scene.traverse(node=>{
    if(!node.geometry)return
    geometry.push({name:node.name,owner:node.parent.name,visible:node.visible,
      matrix:node.matrix.toArray(),world:node.matrixWorld.toArray(),scale:node.scale.toArray(),
      positions:Array.from(node.geometry.attributes.position.array)})
  })
  return {geometry,snapshot,projection:basis,eye:arrays(camera.position),orbit:ui.orbit.read(),
    inverse:new T.Matrix4().fromArray(basis.matrix).invert().toArray(),
    scale:stage.scale(),type:camera.type,near:camera.near,far:camera.far,
    ready:ui.viewReady(),gauges,edges:edges.map(([id,a,b])=>sample(id,a,b))}
}

function evidence(frame){
  overlay.hidden=false
  draw(overlay,{frames:[frame],projection:live.ui.observe().projection},false,true)
  const ctx=overlay.getContext('2d')
  const rgba=ctx.getImageData(0,0,overlay.width,overlay.height).data
  let ink=0
  for(let i=3;i<rgba.length;i+=4)if(rgba[i])ink++
  return {ink,width:overlay.width,height:overlay.height}
}

// A separate calibration box straddles both the eye and the near plane.
// It is never part of the earlier pose-invariance scene. Use the same
// projection and the workbench's own collision drawing path for its edges.
function cut(){
  const {stage,ui}=live
  overlay.hidden=true
  surface('glass')
  const camera=stage.camera
  const radius=camera.position.distanceTo(new T.Vector3(0,.4,0))
  const unit=(camera.isPerspectiveCamera?camera.near/radius:1)/stage.scale()
  const place=(x,y,d)=>camera.localToWorld(new T.Vector3(x*unit,y*unit,-d))
  const box=new T.Mesh(new T.BoxGeometry(90*unit,70*unit,.4),
    new T.MeshBasicMaterial({color:0xe06b39,side:T.DoubleSide}))
  box.name='near-cut'
  box.quaternion.copy(camera.quaternion)
  box.position.copy(place(225,145,.15))
  stage.scene.add(box)
  ui.render()
  const projection=ui.observe().projection
  const project=projector(projection)
  const collider={shape:'box',position:arrays(box.position),size:[90*unit,70*unit,.4],
    orientation:arrays(box.quaternion),enabled:true}
  const lines=[]
  wire(collider.shape,collider.position,collider.size,collider.orientation,(a,b)=>{
    lines.push({a:arrays(a),b:arrays(b),edge:project.line(a,b)})
  })
  const poly=[place(180,110,-.05),place(270,110,-.05),place(270,180,.35),place(180,180,.35)]
  const probes=[-.05,.05,.2,99,101].map(d=>({d,pixel:project.point(place(0,0,d))}))
  const frame={objects:[{id:'near-cut',enabled:true,alive:true,colliders:[collider]}],sensors:[]}
  live.cutBox=box
  live.cutFrame=frame
  return {projection,frame,lines,poly:poly.map(arrays),clipped:project.polygon(poly),probes}
}
function clearCut(){
  const {stage,cutBox}=live
  if(!cutBox)return
  stage.scene.remove(cutBox)
  disposeTrees([cutBox])
  live.cutBox=null
  live.cutFrame=null
}

window.cameraFixture={
  init:async()=>{await R.init()},open,reset,take,surface,cut,clearCut,
  overlay:()=>evidence(live.cutFrame??live.sim.snapshot()),
  events:from=>live.input.samples.slice(from).filter(e=>e.type==='pointerdown')
}
