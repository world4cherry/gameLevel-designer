import {Matrix4,type PerspectiveCamera,type OrthographicCamera} from 'three'
import type {FittedLens} from './camera-framing'

type Camera=PerspectiveCamera|OrthographicCamera
type Rect={left:number,top:number,width:number,height:number}
type PaintedLens=FittedLens&{revision:number}
let serial=0

// One record per stage. Pointer-down may arrive after a resize or an orbit
// update and before the new picture. Never mix the new ray with the old draw.
export function paintedCamera(){
  const generation=++serial
  const projection=new Matrix4(),inverseProjection=new Matrix4(),view=new Matrix4(),world=new Matrix4()
  let draw=0,tick=0,ratio=1,pose:Camera|undefined,viewport:Rect|undefined
  let zoom=1,near=0,far=0,layout:PaintedLens|undefined,displayFactor=1,layoutChanged=false
  function record(camera:Camera,{left,top,width,height}:Rect,step:number,lens:PaintedLens,factor:number){
    pose=camera
    zoom=camera.zoom
    near=camera.near
    far=camera.far
    layout={...lens,safe:{...lens.safe},insets:{...lens.insets}}
    displayFactor=factor
    view.copy(camera.matrixWorldInverse)
    world.copy(camera.matrixWorld)
    projection.copy(camera.projectionMatrix)
    inverseProjection.copy(projection).invert()
    viewport={left,top,width,height}
    layoutChanged=false
    ratio=globalThis.devicePixelRatio??1
    draw++
    tick=step
  }
  function invalidate(){viewport=undefined}
  function ready(camera:Camera,rect:Rect,revision=layout?.revision){
    // A resized WebGL buffer can be empty even when its size has been
    // restored. Keep the last snapshot for inspection, but never re-enable
    // its picking coordinates until record() sees an actual new render.
    if(!rect.width||!rect.height)invalidate()
    if(!viewport||layoutChanged)return false
    layoutChanged=revision!==layout?.revision||ratio!==(globalThis.devicePixelRatio??1)||
      viewport.left!==rect.left||viewport.top!==rect.top||viewport.width!==rect.width||viewport.height!==rect.height
    return !layoutChanged&&pose===camera
      &&view.equals(camera.matrixWorldInverse)&&world.equals(camera.matrixWorld)
      &&projection.equals(camera.projectionMatrix)&&inverseProjection.equals(camera.projectionMatrixInverse)
  }
  function sample(){
    if(!viewport||!layout)return null
    const matrix=new Matrix4().multiplyMatrices(projection,view)
    return {...layout,insets:{...layout.insets},safe:{...layout.safe},generation,draw,tick,viewport:{...viewport},pixelRatio:ratio,
      eye:world.elements.slice(12,15),near,far,zoom,
      matrix:matrix.toArray(),inverse:matrix.invert().toArray(),displayFactor}
  }
  return {record,ready,sample,invalidate,hasFrame:()=>!!viewport}
}
