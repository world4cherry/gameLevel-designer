import {it,expect} from 'vitest'
import * as T from 'three'
import type {Sim} from '../engine/world'
import {eyeClearance} from './camera-clearance'

const empty={items:[]} as unknown as Sim
const radius=11.5
const sweep={center:new T.Vector3(0,.4,0),minPitch:28,maxPitch:85,minZoom:.75,maxZoom:1.8,yawLimit:180}
const at=(yaw:number,r=radius)=>new T.Vector3().setFromSphericalCoords(r,.78,T.MathUtils.degToRad(yaw)).add(sweep.center)
const view=()=>{
  const camera=new T.PerspectiveCamera()
  camera.position.copy(at(0))
  camera.lookAt(sweep.center)
  return camera
}
function wall(yaw:number,r=radius,depth=.012){
  const mesh=new T.Mesh(new T.BoxGeometry(.84,.92,depth),new T.MeshBasicMaterial())
  const root=new T.Group()
  root.position.copy(at(yaw,r))
  root.lookAt(sweep.center)
  root.add(mesh)
  return {mesh,root}
}

it('checks an unbound art wall between two rendered headings',()=>{
  const {root}=wall(39.78)
  const camera=view()
  const check=eyeClearance(empty,sweep,[root])
  expect(()=>check(camera,radius)).toThrow(/E_FRAMING.*网格/)
  expect(()=>eyeClearance(empty,{...sweep,yawLimit:10},[root])(camera,radius)).not.toThrow()
})

it('checks actual triangles and local offsets beyond a small proxy',()=>{
  const {mesh,root}=wall(-73)
  root.position.copy(sweep.center)
  mesh.position.z=-radius
  expect(()=>eyeClearance(empty,sweep,[root])(view(),radius)).toThrow(/E_FRAMING.*网格/)
  mesh.position.z=-radius/2
  expect(()=>eyeClearance(empty,sweep,[root])(view(),radius)).not.toThrow()
})

it('checks the retreat segment fully and ignores a wall behind its endpoint',()=>{
  const {root}=wall(0,radius+.72)
  const camera=view(),check=eyeClearance(empty,undefined,[root])
  expect(()=>check(camera,radius,.5)).not.toThrow()
  expect(()=>check(camera,radius,1.5)).toThrow(/后移.*网格/)
})

it('excludes a fixed or orbiting eye inside closed art, without requiring a physics proxy',()=>{
  const {root}=wall(0,radius,1.5)
  expect(()=>eyeClearance(empty,undefined,[root])(view(),radius)).toThrow(/E_FRAMING.*网格/)
})

it('matches visibility, glass and draw range without rejecting ordinary occlusion',()=>{
  const {root,mesh}=wall(0,radius+.72)
  const test=()=>eyeClearance(empty,undefined,[root])(view(),radius,1.2)
  root.visible=false
  expect(test).not.toThrow()
  root.visible=true
  mesh.material.transparent=true
  mesh.material.opacity=0
  expect(test).not.toThrow()
  mesh.material.opacity=.35
  mesh.geometry.setDrawRange(0,0)
  expect(test).not.toThrow()
  mesh.geometry.setDrawRange(0,Infinity)
  expect(test).toThrow(/网格/)
  root.position.copy(at(0,radius-1))
  expect(test).not.toThrow()
})

it('does not confuse a hollow frame with the solid bounding box',()=>{
  const {root,mesh}=wall(0,radius+.72)
  root.remove(mesh)
  const rim=new T.Mesh(new T.TorusGeometry(1,.15,8,28),mesh.material)
  root.add(rim)
  expect(()=>eyeClearance(empty,undefined,[root])(view(),radius,1.2)).not.toThrow()
})
