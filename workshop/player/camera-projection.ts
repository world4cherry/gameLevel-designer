import * as T from 'three'
import type {Level} from '../engine/types'
import {orbitCamera} from './orbit'

// Keep the frame-zero preview and the live canvas on the same lens and
// viewport rules. The preview never substitutes for a later measured draw.
export function createCamera(level:Level){
  const art=!!level.scene.art
  const rail=level.objects.some(o=>o.behaviors?.some(b=>b.type==='drag'&&b.rail))
  const camera=level.scene.camera==='perspective' ? new T.PerspectiveCamera(45,1,.1,100)
    : new T.OrthographicCamera(-1,1,1,-1,.1,100)
  const center=level.scene.orbit?.center?new T.Vector3(...level.scene.orbit.center):new T.Vector3(0,art ? .4 : .6,0)
  camera.position.set(0,art?12:13,10).add(center)
  camera.lookAt(center)
  const orbit=level.scene.orbit?orbitCamera(camera,center,level.scene.orbit):undefined
  const range=camera.position.distanceTo(center)
  function fit(vw:number,vh:number,collection:boolean){
    let width=collection
      ?Math.min(vw/9.45,Math.max(vh-256,vh*.56)/6.6,vh/9.8)
      :Math.min(vw/9.5,vh/(art?13.3:13))
    // A high camera exposes more of the board depth. Leave the bottom
    // row accessible above the move counter and undo button.
    if(rail)width=Math.min(width,Math.max(vh-(vh<=540?176:297),vh*.48)/7.05)
    width=Math.max(1,width)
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
    return width
  }
  return {camera,orbit,fit}
}
