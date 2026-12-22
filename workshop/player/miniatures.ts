import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type {XYZ} from '../engine/types'

type Part={shape:'box'|'ball'|'cylinder'|'cone'|'capsule'|'torus'|'ring',at:XYZ,size:XYZ,
  rotation?:XYZ,radius?:number,tube?:number,flutter?:number,color:string}
export type Model={bind?:string,parts:Part[]}

// Called before the body receives its world pose. Include the placement's
// pivot, offset and non-uniform scale when positioning the flat markings.
export function railArrows(body:T.Object3D,[w,,d]:XYZ,vertical:boolean){
  const top=new T.Box3().setFromObject(body,true).max.y
  const along=vertical?d:w,cross=vertical?w:d,unit=Math.min(.34,cross*.38,along*.15)
  const arrows=new T.Group()
  const geometry=new T.PlaneGeometry(unit*.84,unit*.25).rotateX(-Math.PI/2)
  const material=new T.MeshBasicMaterial({color:0xfffbe1})
  for(const dir of [-1,1])for(const side of [-1,1]){
    const a=new T.Mesh(geometry,material)
    a.position.set(side*unit*.3,top+.008,dir*(along/2-unit))
    a.rotation.y=dir*side*.66
    arrows.add(a)
  }
  if(!vertical)arrows.rotation.y=Math.PI/2
  return arrows
}

function solid(p:Part){
  const [w,h,d]=p.size
  switch(p.shape){
    case 'box':return p.radius?new RoundedBoxGeometry(w,h,d,1,p.radius):new T.BoxGeometry(w,h,d)
    case 'ball':return new T.SphereGeometry(.5,16,10).scale(w,h,d)
    case 'capsule':{
      const r=Math.min(w,h,d)/2
      return new T.CapsuleGeometry(r,h-2*r,5,16).scale(w/(2*r),1,d/(2*r))
    }
    case 'cone':case 'cylinder':
      return new T.CylinderGeometry(p.shape==='cone'?0:.5,.5,1,28).scale(w,h,d)
    case 'ring':case 'torus':{
      const tube=Math.min(.24,(p.tube??h/2)/Math.min(w,d))
      return new T.TorusGeometry(.5-tube,tube,10,40).rotateX(Math.PI/2).scale(w,h/(2*tube),d)
    }
  }
}

// Group scenery spatially so picking skips distant triangles. Moving bodies keep one batch.
export function miniature(model:Model){
  const group=new T.Group(),fixed=new Map<string,T.BufferGeometry[]>()
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.72})
  function attach(geometry:T.BufferGeometry){
    const mesh=new T.Mesh(geometry,material)
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
    return mesh
  }
  for(const part of model.parts){
    const source=solid(part)
    const geometry=source.index?source.toNonIndexed():source
    if(source!==geometry) source.dispose()
    const color=new T.Color(part.color)
    const colors=new Float32Array(geometry.getAttribute('position').count*3)
    for(let i=0;i<colors.length;i+=3) color.toArray(colors,i)
    geometry.deleteAttribute('uv')
    geometry.setAttribute('color',new T.BufferAttribute(colors,3))
    const [x,y,z]=(part.rotation??[0,0,0]).map(T.MathUtils.degToRad)
    const rotation=new T.Euler(x,y,z)
    if(part.flutter){
      const mesh=attach(geometry)
      mesh.position.set(...part.at)
      mesh.rotation.copy(rotation)
      mesh.userData.flutter={start:z,amplitude:T.MathUtils.degToRad(part.flutter)}
    }else{
      geometry.applyQuaternion(new T.Quaternion().setFromEuler(rotation)).translate(...part.at)
      const key=model.bind??[Math.floor(part.at[0]/2),Math.floor(part.at[2]/2)].join(',')
      if(!fixed.has(key))fixed.set(key,[])
      fixed.get(key)!.push(geometry)
    }
  }
  for(const batch of fixed.values()){
    attach(mergeGeometries(batch)!)
    for(const geo of batch) geo.dispose()
  }
  return group
}
