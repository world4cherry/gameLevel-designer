import * as T from 'three'
import type {Level} from '../engine/types'
import {orbitCamera,orbitLimits} from './orbit'
import {EmptyFramingViewport,fitFraming,lensCenter,lensNear,lensFar,lensRadius,type FitOptions,type FittedLens,type LensProfile} from './camera-framing'

// Keep the frame-zero preview and the live canvas on the same lens and
// viewport rules. The preview never substitutes for a later measured draw.
export function createCamera(level:Level){
  const art=!!level.scene.art
  const rail=level.objects.some(o=>o.behaviors?.some(b=>b.type==='drag'&&b.rail))
  const framing=level.scene.framing
  const camera=level.scene.camera==='perspective' ? new T.PerspectiveCamera(45,1,lensNear,lensFar)
    : new T.OrthographicCamera(-1,1,1,-1,lensNear,lensFar)
  const center=new T.Vector3(...lensCenter(level.scene))
  camera.position.set(0,art?12:13,10)
  if(framing){
    if(level.scene.camera!==(framing.profile==='parallel@1'?'orthographic':'perspective'))
      throw Error('E_FRAMING /scene/camera 镜头类型与预设不一致')
    camera.position.setLength(lensRadius(level.scene,framing.profile))
  }
  camera.position.add(center)
  camera.lookAt(center)
  const orbit=level.scene.orbit?orbitCamera(camera,center,level.scene.orbit):undefined
  const range=camera.position.distanceTo(center)
  let lens:FittedLens|undefined
  function legacyWidth(vw:number,vh:number,collection:boolean){
    let width=collection
      ?Math.min(vw/9.45,Math.max(vh-256,vh*.56)/6.6,vh/9.8)
      :Math.min(vw/9.5,vh/(art?13.3:13))
    // A high camera exposes more of the board depth. Leave the bottom
    // row accessible above the move counter and undo button.
    if(rail)width=Math.min(width,Math.max(vh-(vh<=540?176:297),vh*.48)/7.05)
    return Math.max(1,width)
  }
  function fit(vw:number,vh:number,collection:boolean,options?:FitOptions){
    lens=framing?fitFraming(level.scene,vw,vh,collection,options):undefined
    const width=lens?.scale??legacyWidth(vw,vh,collection)
    const halfHeight=vh/width/2
    if(camera instanceof T.PerspectiveCamera){
      camera.fov=T.MathUtils.radToDeg(2*Math.atan(halfHeight/range))
      camera.aspect=vw/vh
    }else{
      camera.left=-vw/width/2
      camera.right=-camera.left
      camera.top=halfHeight
      camera.bottom=-halfHeight
    }
    camera.updateProjectionMatrix()
    if(framing)camera.updateMatrixWorld()
    return width
  }
  return {camera,orbit,fit,get lens(){return lens}}
}

// A view owns one current camera. A comparison may swap the lens while
// keeping all gesture handlers, object transforms and physics state intact.
// The public scene remains unchanged. Normal play never selects another lens.
export function viewCamera(level:Level){
  let current=createCamera(level),width=0,height=0,collection=false,scale=0,revision=0
  let options:FitOptions={}
  function fit(w:number,h:number,group:boolean){
    // Only a live resize can wait for space. Preview and explicit lens
    // selection still reject an impossible viewport at the call site.
    try{scale=current.fit(w,h,group,options)}
    catch(error){
      if(error instanceof EmptyFramingViewport)return false
      throw error
    }
    width=w;height=h;collection=group
    revision++
    return true
  }
  const original=level.scene.framing
  const framing=original?{
    get revision(){return revision},
    sweep:level.scene.orbit&&{...orbitLimits(level.scene.orbit),center:new T.Vector3(...lensCenter(level.scene))},
    select(profile:LensProfile,nextOptions:FitOptions={}){
      const pose=current.orbit?.read()
      const next=createCamera({...level,scene:{...level.scene,
        camera:profile==='parallel@1'?'orthographic':'perspective',framing:{...original,profile}}})
      if(pose)next.orbit!.pose(pose)
      // Failed validation/fit leaves the last usable camera untouched.
      if(width&&height)scale=next.fit(width,height,collection,nextOptions)
      options=nextOptions
      current=next
      revision++
    },
    read(){
      const lens=current.lens
      if(!lens)throw Error('E_FRAMING /scene/framing 等待有效画布')
      return {...lens,insets:{...lens.insets},safe:{...lens.safe},revision}
    }
  }:undefined
  const orbit=framing&&current.orbit?{
    read:()=>current.orbit!.read(),
    rotate:(dx:number,dy:number)=>current.orbit!.rotate(dx,dy),
    scale:(factor:number)=>current.orbit!.scale(factor),
    pose:(value:ReturnType<NonNullable<typeof current.orbit>['read']>)=>current.orbit!.pose(value)
  }:current.orbit
  return {fit,orbit,framing,get camera(){return current.camera},scale:()=>scale*current.camera.zoom}
}
