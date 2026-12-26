import * as T from 'three'
import type {Sim,Level,XYZ} from '../engine/world'
import type {bindView} from './stage'
import {createCamera} from './camera-projection'
import {collisionLines} from './debug-view'
import {clipProjector} from './clip'

type Source=ReturnType<NonNullable<ReturnType<typeof bindView>['visualSource']>>
type Camera=Source['stage']['camera']
type Angle=ReturnType<NonNullable<Source['stage']['orbit']>['read']>
type Colliders=Parameters<typeof collisionLines>[0]
type Size={width:number,height:number}
type Shot={objectId:string|null,view:string,angle?:Angle,basisRotation?:XYZ,viewport:Size,
  /** Internal comparison only. Author evidence always uses each profile's own fit. */
  matchCenter?:boolean}
const {degToRad}=T.MathUtils

// Canonical directions are local to the subject. Default keeps the player's
// actual view direction. The subject, including all binding offsets, stays put.
export function objectCamera(original:Camera,subject:T.Object3D,colliders:Colliders,view:string,
                             basisRotation:XYZ=[0,0,0]){
  const camera=original.clone()
  const angles:Record<string,[number,number]>={
    front:[0,0],side:[90,0],top:[0,90],oblique:[45,45],low:[25,5]
  }
  subject.updateWorldMatrix(true,true)
  if(view!=='default'){
    const [yaw,pitch]=angles[view]
    const [x,y,z]=basisRotation.map(degToRad)
    const basis=new T.Quaternion().setFromEuler(new T.Euler(x,y,z,'XYZ'))
    const rotation=new T.Quaternion().setFromEuler(new T.Euler(-degToRad(pitch),degToRad(yaw),0,'YXZ'))
    subject.getWorldQuaternion(camera.quaternion).multiply(basis).multiply(rotation).normalize()
  }
  // Frame the union in camera space. A displaced proxy must not be cropped
  // away or rescaled independently in the comparison image.
  const box=new T.Box3(),p=new T.Vector3()
  const inverse=new T.Matrix4().makeRotationFromQuaternion(camera.quaternion.clone().invert())
  subject.traverseVisible(mesh=>{
    if(!(mesh instanceof T.Mesh))return
    const m=new T.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld)
    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
      mesh.getVertexPosition(i,p)
      box.expandByPoint(p.applyMatrix4(m))
    }
  })
  if(box.isEmpty())throw Error('E_VIEWS 对象没有可见几何')
  collisionLines(colliders,(a,b)=>{
    box.expandByPoint(p.copy(a).applyMatrix4(inverse))
    box.expandByPoint(p.copy(b).applyMatrix4(inverse))
  },'')
  const size=box.getSize(p)
  const half=Math.max(size.x,size.y)*.61
  if(!Number.isFinite(half)||half<=0)throw Error('E_VIEWS 无效几何尺寸')
  camera.zoom=1
  let gap=half*2
  if(camera instanceof T.PerspectiveCamera){
    camera.aspect=1
    gap=half/Math.tan(degToRad(camera.fov/2))
  }else{
    camera.left=camera.bottom=-half
    camera.right=camera.top=half
  }
  camera.near=gap*.1
  camera.far=gap*2+size.z
  camera.position.copy(box.getCenter(new T.Vector3())).setZ(box.max.z+gap).applyQuaternion(camera.quaternion)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return camera
}

// Match G01's body frame. Unbound scenery is defined in world space, so
// its holder (including GLB yaw) is geometry under an identity body.
export function isolateSubject(source:T.Object3D,bound:boolean){
  const copy=source.clone(true)
  return bound?copy:new T.Group().add(copy)
}

function interaction(level:Level,target:Angle|undefined,{width,height}:Size,uniform=false){
  const {camera,orbit,fit}=createCamera(level)
  if(target&&!orbit)throw Error('E_VIEWS 当前场景不能转镜')
  if(uniform&&!level.scene.framing)throw Error('E_VIEWS 未声明可对照的镜头')
  const scale=fit(width,height,document.body.classList.contains('collection'),{uniform})
  if(target)orbit!.pose(target)
  return {camera,orbit:orbit?.read(),scale}
}

export function describe(camera:Camera,orbit?:Angle){
  const type=camera instanceof T.PerspectiveCamera?'perspective':'orthographic'
  return {type,position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),
    zoom:camera.zoom,orbit:orbit??null,near:camera.near,far:camera.far,
    matrix:new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray()}
}

function drawLines(ctx:CanvasRenderingContext2D,camera:Camera,colliders:Colliders,legacyScene=false){
  const {width,height}=ctx.canvas
  const clip=clipProjector(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),
    {left:0,top:0,width,height})
  ctx.beginPath()
  collisionLines(colliders,(a,b)=>{
    // Preserve Canvas stroke caps and rasterization across the viewport edge
    // for historical orthographic captures. Never bypass depth clipping.
    if(legacyScene&&camera instanceof T.OrthographicCamera){
      const p=a.clone().project(camera),q=b.clone().project(camera)
      if([p,q].every(v=>Math.abs(v.z)<=1&&Math.max(Math.abs(v.x),Math.abs(v.y))<=4)){
        ctx.moveTo((1+p.x)*width/2,(1-p.y)*height/2)
        ctx.lineTo((1+q.x)*width/2,(1-q.y)*height/2)
        return
      }
    }
    const segment=clip.line(a,b)
    if(!segment)return
    ctx.moveTo(...segment[0])
    ctx.lineTo(...segment[1])
  },'')
  for(const [strokeStyle,lineWidth] of [['#ffffffbb',3],['#113a64e6',1.5]] as const){
    ctx.lineWidth=lineWidth
    ctx.strokeStyle=strokeStyle
    ctx.stroke()
  }
}

// The only caller is an explicitly isolated observe page. No live stage,
// object, physics or camera references leave this closure.
export function visualSession(level:Level,sim:Sim,{stage,bodies,visuals}:Source,signal:AbortSignal,
                              frameHeading:(angle?:Angle)=>void){
  const {gl,scene}=stage
  const frame=sim.frames[0]
  const board=document.createElement('canvas')
  board.width=gl.domElement.width
  board.height=gl.domElement.height
  board.id='visual-overlay'
  board.style.cssText='position:fixed;inset:0;filter:none;pointer-events:none'
  board.hidden=true
  document.body.append(board)
  const ctx=board.getContext('2d',{willReadFrequently:true})!
  const studio=new T.Scene()
  for(const node of scene.children)if(node instanceof T.Light)studio.add(node.clone())
  signal.addEventListener('abort',()=>{
    board.remove()
    for(const light of studio.children)if(light instanceof T.DirectionalLight)light.shadow.dispose()
    Reflect.deleteProperty(window,'captureVisual')
  },{once:true})

  function render(target:T.Scene,view:Camera){
    gl.render(target,view)
    const context=gl.getContext()
    if(context.isContextLost()||context.getError()!==context.NO_ERROR)throw Error('E_VIEWS WebGL 绘制失败')
    ctx.clearRect(0,0,board.width,board.height)
    ctx.drawImage(gl.domElement,0,0)
    const pixels=ctx.getImageData(0,0,board.width,board.height).data
    if(!pixels.some((value,index)=>index%4===3&&value>0))throw Error('E_VIEWS 缺少可见像素')
  }
  const active=frame.objects.filter(o=>o.alive&&o.enabled)
  const captureVisual=(shot:Shot|null)=>{
    signal.throwIfAborted()
    board.hidden=true
    const {camera}=stage
    const start=stage.orbit?.read()
    frameHeading(start)
    if(!shot){
      gl.render(scene,camera)
      return
    }
    const {objectId,view,angle,viewport}=shot
    const rect=gl.domElement.getBoundingClientRect()
    // PNG evidence is recorded at DPR 1 and the same size as the CSS
    // viewport. Never mix a resized stage with the initial overlay.
    if(rect.left||rect.top||rect.width!==viewport.width||rect.height!==viewport.height||
      board.width!==rect.width||board.height!==rect.height||
      gl.domElement.width!==board.width||gl.domElement.height!==board.height)
      throw Error('E_VIEWS 画布与采集尺寸不匹配，请重开采集页')
    if(objectId===null){
      const selected=angle||shot.matchCenter
        ?interaction(level,angle,rect,shot.matchCenter)
        :{camera:camera.clone(),orbit:start}
      frameHeading(selected.orbit)
      render(scene,selected.camera)
      ctx.clearRect(0,0,board.width,board.height)
      const colliders=active.flatMap(o=>o.colliders.filter(c=>c.enabled&&c.present))
      drawLines(ctx,selected.camera,colliders,!level.scene.framing)
      return {tick:frame.tick,camera:describe(selected.camera,selected.orbit),colliderCount:colliders.length,
        ...(shot.matchCenter&&'scale' in selected?{centerScale:selected.scale}:{})}
    }
    const index=sim.items.findIndex(item=>item.s.id===objectId)
    const source=index<0?visuals.find(item=>item.userData.visualId===objectId):bodies[index]
    if(!source?.visible||source.parent!==scene)throw Error('E_VIEWS 找不到可见对象 '+objectId)
    const colliders=active.find(item=>item.id===objectId)?.colliders.filter(c=>c.enabled&&c.present)??[]
    const subject=isolateSubject(source,index>=0)
    studio.add(subject)
    try{
      const selected=objectCamera(camera,subject,colliders,view,shot.basisRotation)
      render(studio,selected)
      ctx.globalCompositeOperation='destination-over'
      ctx.fillStyle='#e7edf2'
      ctx.fillRect(0,0,board.width,board.height)
      ctx.globalCompositeOperation='source-over'
      const raw=board.toDataURL()
      drawLines(ctx,selected,colliders)
      return {tick:frame.tick,camera:describe(selected),colliderCount:colliders.length,
        raw,overlay:board.toDataURL()}
    }finally{studio.remove(subject)}
  }
  Object.assign(window,{captureVisual})
}
