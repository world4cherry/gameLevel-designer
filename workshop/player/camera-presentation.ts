import * as T from 'three'
import type {Motion} from '../engine/types'
import {depthMargin,type FittedLens} from './camera-framing'

/**
 * Victory is a translation of a rigid model. Each projected side constraint
 * after multiplying by positive depth is linear in translation and retreat.
 * Interpolating feasible endpoint retreats therefore protects every vertex
 * in between, including the first frame after a viewport change.
 */
export function presentationLens(camera:T.OrthographicCamera|T.PerspectiveCamera,lens:FittedLens,
                                 body:T.Object3D,motion:Motion,elapsed:number,minimum=0){
  const perspective=camera instanceof T.PerspectiveCamera
  const {halfWidth,halfHeight}=lens.safe
  const zoom=camera.zoom
  const k=zoom*lens.scale*(perspective?lens.radius:1)
  const view=camera.matrixWorldInverse
  const eye=camera.position.clone()
  const back=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,2)
  const extents=perspective?null:[camera.left,camera.right,camera.top,camera.bottom] as const
  const shift=new T.Vector4(...motion.to,0)
  shift.x-=body.position.x
  shift.y-=body.position.y
  shift.z-=body.position.z
  shift.applyMatrix4(view)
  const near=camera.near+depthMargin,far=camera.far-depthMargin
  // For an orthographic lens "extra" is the increase of the frustum
  // multiplier from 1. Never rewrite the player's saved zoom or field of view.
  const extra=[minimum,minimum],deepest=[-Infinity,-Infinity]
  const error=(reason:string)=>Error(`E_FRAMING /onWin/0/motion ${motion.target} ${reason}`)
  function measure(x:number,y:number,z:number,index:number){
    const depth=-z
    if(!(depth>0)||(!perspective&&depth<near))throw error('模型越过相机或近裁剪面')
    const required=k*Math.max(Math.abs(x)/halfWidth,Math.abs(y)/halfHeight)
    if(!Number.isFinite(required))throw error('演出顶点无效')
    const delta=perspective?Math.max(required-depth,near-depth):required-1
    extra[index]=Math.max(extra[index],delta)
    deepest[index]=Math.max(deepest[index],depth)
  }
  body.updateWorldMatrix(true,true)
  const vertex=new T.Vector3(),toView=new T.Matrix4()
  body.traverseVisible(mesh=>{
    if(!(mesh instanceof T.Mesh))return
    toView.multiplyMatrices(view,mesh.matrixWorld)
    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
      mesh.getVertexPosition(i,vertex)
      vertex.applyMatrix4(toView)
      measure(vertex.x,vertex.y,vertex.z,0)
      measure(vertex.x+shift.x,vertex.y+shift.y,vertex.z+shift.z,1)
    }
  })
  if(deepest[0]===-Infinity)throw error('演出对象无可见顶点')
  extra[1]=Math.max(extra[1],extra[0])
  if(deepest.some((z,i)=>z+(perspective?extra[i]:0)>far))throw error('拉远将越过远裁剪面')
  let applied=0
  return {
    // Check the entire straight retreat against the scene before the first
    // presentation frame. Changing an orthographic frustum never moves the eye.
    retreat:perspective?extra[1]:0,
    apply(time:number){
      const t=elapsed>=motion.seconds?1:T.MathUtils.clamp((time-elapsed)/(motion.seconds-elapsed),0,1)
      const next=extra[0]+t*(extra[1]-extra[0])
      if(next<=applied)return
      applied=next
      if(camera instanceof T.PerspectiveCamera){
        camera.position.copy(eye).addScaledVector(back,next)
        camera.updateMatrixWorld()
      }else{
        const factor=1+next
        camera.left=extents![0]*factor
        camera.right=extents![1]*factor
        camera.top=extents![2]*factor
        camera.bottom=extents![3]*factor
        camera.updateProjectionMatrix()
      }
    },
    get extra(){return applied},
    get factor(){return perspective?lens.radius/(lens.radius+applied):1/(1+applied)},
    restore(refitted=false){
      if(!applied)return
      if(camera instanceof T.PerspectiveCamera){
        camera.position.copy(eye)
        camera.updateMatrixWorld()
      }else if(!refitted){
        camera.left=extents![0]
        camera.right=extents![1]
        camera.top=extents![2]
        camera.bottom=extents![3]
        camera.updateProjectionMatrix()
      }
      applied=0
    }
  }
}
