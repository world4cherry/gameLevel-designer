import {afterEach,expect,it,vi} from 'vitest'
import * as T from 'three'
import type {Level,Motion,XYZ} from '../engine/types'
import {createCamera,viewCamera} from './camera-projection'
import {defaultInsets,type LensProfile} from './camera-framing'
import {presentationLens} from './camera-presentation'
import {bindView} from './stage'
import {clipProjector} from './clip'

const profiles:LensProfile[]=['parallel@1','mild@1','natural@1']
const center=new T.Vector3(0,.4,0)
const unreserved={left:0,right:0,top:0,bottom:0}
const shape=(profile:LensProfile='natural@1',fixed=false):Level=>({
  schemaVersion:1,id:'cameraFixture',revision:1,seed:1,objects:[],zones:[],
  scene:{template:'studio@1',gravity:[0,-9.81,0],art:'art@1',
    camera:profile==='parallel@1'?'orthographic':'perspective',
    framing:{profile,min:[-4,-.5,-3.5],max:[4,3.5,3.5]},
    orbit:fixed?undefined:{minPitch:28,maxPitch:85,minZoom:.75,maxZoom:1.8}},
  winCondition:{type:'at',target:'target',position:[0,0,0],tolerance:.1},
  onWin:[{type:'showSuccess'}]
})
const corners=(level:Level)=>{
  const {min,max}=level.scene.framing!
  return Array.from({length:8},(_,i)=>new T.Vector3((i&1?min:max)[0],(i&2?min:max)[1],(i&4?min:max)[2]))
}

afterEach(()=>vi.unstubAllGlobals())

it.each(profiles)('%s frames all allowed angles without rescaling on rotation',profile=>{
  const level=shape(profile)
  const rig=createCamera(level)
  const {camera,orbit}=rig
  const points=corners(level)
  const widths=[390,1280],heights=[844,720]
  for(let i=0;i<widths.length;i++){
    orbit!.pose({yaw:0,pitch:28,zoom:1})
    const w=widths[i],h=heights[i],s=rig.fit(w,h,true)
    const {halfWidth:a,halfHeight:b}=rig.lens!.safe
    let worst=0
    const start=camera.projectionMatrix.clone()
    for(let pitch=28;pitch<=85;pitch+=1.5)for(let yaw=-180;yaw<180;yaw+=9){
      orbit!.pose({yaw,pitch,zoom:1})
      for(const point of points){
        const v=point.clone().project(camera)
        worst=Math.max(worst,Math.abs(v.x*w/2)/a,Math.abs(v.y*h/2)/b)
      }
    }
    expect(worst).toBeLessThanOrEqual(1+1e-9)
    expect(worst).toBeGreaterThan(.995)
    expect(camera.projectionMatrix.equals(start)).toBe(true)
    const right=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0)
    orbit!.scale(1.5)
    expect(center.clone().add(right).project(camera).x*w/2).toBeCloseTo(1.5*s,7)
  }
})

it.each(profiles)('%s solves a fixed view from actual corners without adding orbit',profile=>{
  const level=shape(profile,true)
  const rig=createCamera(level)
  rig.fit(538,980,false,{insets:{left:22,right:38,top:100,bottom:64}})
  expect(rig.lens!.safe).toEqual({halfWidth:223,halfHeight:382})
  expect(rig.orbit).toBeUndefined()
  const extremes=corners(level).map(point=>{
    const p=point.project(rig.camera)
    return Math.max(Math.abs(p.x)*269/223,Math.abs(p.y)*490/382)
  })
  expect(Math.max(...extremes)).toBeCloseTo(1,9)
})

it('matches near/far reference rulers and preserves the world space on lens changes',()=>{
  const source=shape()
  const rig=viewCamera(source)
  const orbit=rig.orbit!
  rig.fit(1280,720,true)
  orbit.pose({yaw:-45,pitch:T.MathUtils.radToDeg(Math.atan2(12,10)),zoom:1.25})
  const previous=orbit.read(),rulers:number[]=[],scales:number[]=[]
  for(const profile of profiles){
    rig.framing!.select(profile,{uniform:true})
    const {camera}=rig
    const state=rig.framing!.read()
    expect(orbit.read()).toEqual(previous)
    expect(state.radius).toBeCloseTo(camera.position.distanceTo(center),10)
    scales.push(state.scale)
    const along=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0)
    const ruler=(point:T.Vector3)=>point.clone().add(along).project(camera).x-point.project(camera).x
    rulers.push(ruler(new T.Vector3(-4,0,3.5))/ruler(new T.Vector3(4,0,-3.5)))
  }
  expect(new Set(scales).size).toBe(1)
  expect(rulers[0]).toBeCloseTo(1,10)
  expect(rulers[1]).toBeCloseTo(1.296356593,8)
  expect(rulers[2]).toBeCloseTo(1.807182727,8)
  expect(source).toEqual(shape())
  rig.framing!.select('parallel@1')
  expect(rig.framing!.read().scale).toBeGreaterThan(scales[0])
  orbit.rotate(9,7)
  expect(orbit.read()).not.toEqual(previous)
})

it('uses stable HUD reservations and re-evaluates explicit insets on resize',()=>{
  expect(defaultInsets(1280,720,true)).toEqual({...unreserved,top:153.8,bottom:158})
  expect(defaultInsets(1280,720,false).top).toBeCloseTo(208.8)
  expect(defaultInsets(360,800,true)).toEqual({...unreserved,top:224,bottom:178})
  expect(defaultInsets(844,390,true)).toEqual({...unreserved,top:92,bottom:92})
  const rig=viewCamera(shape())
  rig.fit(390,844,false)
  rig.framing!.select('mild@1',{insets:w=>({...unreserved,left:w*.1})})
  expect(rig.framing!.read().safe.halfWidth).toBe(148)
  rig.fit(800,480,false)
  expect(rig.framing!.read().safe.halfWidth).toBe(312)
  const prev=rig.camera
  expect(()=>rig.framing!.select('natural@1',{insets:{...unreserved,right:500}})).toThrow('取景空间')
  expect(rig.camera).toBe(prev)
})

it('rejects invalid depth envelopes, incompatible lenses and unsafe poses',()=>{
  const level=shape()
  level.scene.framing!.max[1]=12
  expect(()=>createCamera(level).fit(800,600,true)).toThrow('深度范围')
  level.scene.framing!.max=[99,3,4]
  expect(()=>createCamera(level).fit(800,600,true)).toThrow('深度范围')
  level.scene.camera='orthographic'
  expect(()=>createCamera(level)).toThrow('类型与预设')
  const orbit=createCamera(shape()).orbit!
  expect(()=>orbit.pose({yaw:NaN,pitch:45,zoom:1})).toThrow('无效镜头姿态')
  orbit.pose({yaw:225,pitch:-1,zoom:7})
  expect(orbit.read()).toEqual({yaw:-135,pitch:28,zoom:1.8})
})

it('keeps legacy projection, default radius and original scale without opting in',()=>{
  for(const profile of profiles){
    const level=shape(profile)
    delete level.scene.framing
    const rig=createCamera(level)
    const s=rig.fit(390,844,true)
    expect(s).toBeCloseTo(390/9.45,8)
    expect(rig.lens).toBeUndefined()
    expect(rig.camera.position.distanceTo(center)).toBeCloseTo(Math.hypot(12,10),8)
    expect(rig.camera instanceof T.PerspectiveCamera).toBe(profile!=='parallel@1')
  }
})

function projection(camera:T.Camera){
  return new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
}

it('clips mixed edges and polygons before division, including offsets and a vertex behind the camera',()=>{
  const camera=new T.PerspectiveCamera(90,1,1,20)
  const project=clipProjector(projection(camera),{left:50,top:30,width:400,height:400})
  const p=new T.Vector3(0,0,-4),q=new T.Vector3(.5,0,2)
  expect(project.point(p)).toEqual([250,230])
  for(const z of [2,0,-.5,-21])expect(project.point(new T.Vector3(0,0,z))).toBeNull()
  expect(project.line(q,new T.Vector3(0,0,4))).toBeNull()
  const edge=project.line(p,q)!
  expect(edge[0]).toEqual([250,230])
  expect(edge[1][0]).toBeCloseTo(300)
  expect(edge[1][1]).toBeCloseTo(230)
  const polygon=project.polygon([p,new T.Vector3(-2,1,-4),q])
  expect(polygon).toHaveLength(4)
  for(const [x,y] of polygon){
    expect(x).toBeGreaterThanOrEqual(50)
    expect(x).toBeLessThanOrEqual(450)
    expect(y).toBeGreaterThanOrEqual(30)
    expect(y).toBeLessThanOrEqual(430)
  }
  expect(q.toArray()).toEqual([.5,0,2])
  expect(project.point(new T.Vector3(NaN,0,-2))).toBeNull()
  expect(project.line(p,new T.Vector3(Infinity,0,0))).toBeNull()
})

it('clips at the orthographic screen edge without hiding a partly visible segment',()=>{
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,10)
  const p=clipProjector(projection(camera),{left:0,top:0,width:400,height:600})
  expect(p.point(new T.Vector3(-1,1,-2))).toEqual([0,0])
  expect(p.point(new T.Vector3(1,0,-2))).toBeNull()
  expect(p.point(new T.Vector3(0,-1,-2))).toBeNull()
  expect(p.line(new T.Vector3(-4,0,-2),new T.Vector3(4,0,-2))).toEqual([[0,300],[400,300]])
  expect(p.polygon([new T.Vector3(-2,0,-2),new T.Vector3(-3,0,-2),new T.Vector3(-3,1,-2)])).toEqual([])
})

function stageFixture(profile:LensProfile,fixed=false){
  vi.stubGlobal('innerWidth',1280)
  vi.stubGlobal('innerHeight',900)
  const rect={left:40,top:25,width:500,height:740}
  const cameraRig=viewCamera(shape(profile,fixed))
  const fit=()=>cameraRig.fit(rect.width,rect.height,true)
  fit()
  const body=new T.Mesh(new T.BoxGeometry(1.2,.6,.7),new T.MeshStandardMaterial())
  const scene=new T.Scene().add(body)
  const stage={
    scene,get camera(){return cameraRig.camera},orbit:cameraRig.orbit,scale:cameraRig.scale,
    framing:cameraRig.framing,
    gl:{domElement:{getBoundingClientRect:()=>rect},render:()=>scene.updateMatrixWorld(),info:{memory:{}}}
  } as unknown as Parameters<typeof bindView>[0]
  const item={s:{id:'target'},body:{translation:()=>center,rotation:()=>new T.Quaternion(),isEnabled:()=>true},alive:true}
  const sim={items:[item],tick:0,frames:[],world:{bodies:{len:()=>1},colliders:{len:()=>0}}} as unknown as Parameters<typeof bindView>[1]
  const ui=bindView(stage,sim,[body],[body])
  return {body,ui,stage,rect,item,fit}
}

it.each(profiles)('does not resurrect an old drawing after resize and restoration with %s',profile=>{
  const {ui,rect,fit,item}=stageFixture(profile)
  const at={clientX:290,clientY:395}
  ui.render()
  expect(ui.pick(at)).toBe(item)
  // Paused: a resize changes the WebGL buffer twice, without painting any
  // frames between events. Matrices and CSS pixels happen to match again.
  rect.width-=40
  fit()
  rect.width+=40
  fit()
  expect(ui.viewReady()).toBe(false)
  expect(ui.pick(at)).toBeUndefined()
  ui.render()
  expect(ui.pick(at)).toBe(item)
  // A DOM translation can be observed even without a fit or resize event.
  rect.left++
  expect(ui.viewReady()).toBe(false)
  rect.left--
  expect(ui.pick(at)).toBeUndefined()
  ui.render()
  expect(ui.pick(at)).toBe(item)
})

it('rejects stale geometry, changed DPR and switched lenses until the next draw',()=>{
  const {ui,rect,item}=stageFixture('parallel@1')
  const at={clientX:290,clientY:395}
  expect(ui.viewReady()).toBe(false)
  ui.render()
  expect(ui.pick(at)).toBe(item)
  ui.orbit!.rotate(40,60)
  expect(ui.viewReady()).toBe(false)
  expect(ui.pick(at)).toBeUndefined()
  ui.render()
  const last=ui.observe?.().framing
  ui.orbit!.scale(1.2)
  expect(ui.observe?.().framing?.zoom).toBe(last?.zoom)
  ui.framing!.select('mild@1')
  expect(ui.pick(at)).toBeUndefined()
  ui.render()
  expect(ui.pick(at)).toBe(item)
  const snapshot=ui.observe?.().framing
  if(snapshot){
    expect(snapshot.draw).toBe(3)
    expect(snapshot.profile).toBe('mild@1')
    expect(snapshot.zoom).toBe(1.2)
    const restored=new T.Matrix4().fromArray(snapshot.matrix).multiply(new T.Matrix4().fromArray(snapshot.inverse))
    restored.elements.forEach((v,i)=>expect(v).toBeCloseTo(i%5===0?1:0,8))
  }
  rect.left++
  expect(ui.viewReady()).toBe(false)
  ui.render()
  expect(ui.viewReady()).toBe(true)
  vi.stubGlobal('devicePixelRatio',2)
  expect(ui.viewReady()).toBe(false)
  ui.render()
  expect(ui.viewReady()).toBe(true)
})

it.each(profiles.flatMap(profile=>[true,false].map(fixed=>({profile,fixed}))))
('protects every victory frame after rotation and resize $profile fixed=$fixed',({profile,fixed})=>{
  const {ui,stage,body,fit,rect}=stageFixture(profile,fixed)
  const camera=stage.camera
  ui.orbit?.pose({yaw:-45,pitch:28,zoom:1.8})
  const pose=ui.orbit?.read()
  const rotation=camera.quaternion.clone(),eye=camera.position.clone()
  const zoom=camera.zoom
  const direction=camera.getWorldDirection(new T.Vector3())
  // Drive along the actual screen horizontal. A world-X path alone can
  // remain in view when the oblique perspective makes it recede.
  const right=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0)
  const motion:Motion={target:'target',seconds:2,to:center.clone().addScaledVector(right,11).toArray()}
  body.geometry.translate(.4,0,.1)
  let previous=1
  for(let i=0;i<=40;i++){
    if(i===16){
      rect.width=844
      rect.height=390
      fit()
    }
    ui.render(motion,i/20)
    const {safe,scale}=ui.framing!.read()
    expect(ui.orbit?.read()).toEqual(pose)
    expect(camera.zoom).toBe(zoom)
    expect(camera.quaternion.equals(rotation)).toBe(true)
    const delta=camera.position.clone().sub(eye)
    const factor=camera instanceof T.PerspectiveCamera
      ?eye.distanceTo(center)/camera.position.distanceTo(center)
      :rect.width/(2*camera.right*scale)
    expect(factor).toBeLessThanOrEqual(previous+1e-8)
    previous=factor
    expect(delta.cross(direction).length()).toBeLessThan(1e-8)
    const v=new T.Vector3()
    for(let j=0;j<body.geometry.attributes.position.count;j++){
      body.getVertexPosition(j,v)
      body.localToWorld(v).project(camera)
      expect(Math.abs(v.x)*rect.width/2).toBeLessThanOrEqual(safe.halfWidth+1e-7)
      expect(Math.abs(v.y)*rect.height/2).toBeLessThanOrEqual(safe.halfHeight+1e-7)
    }
  }
  expect(previous).toBeLessThan(1)
  ui.render()
  expect(camera.position.distanceTo(eye)).toBeLessThan(1e-9)
  expect(camera.zoom).toBe(zoom)
})

it.each(profiles)('CA07 %s accepts an oblique ray by view depth and drops clipped surfaces',profile=>{
  const {stage,ui,body,item,rect}=stageFixture(profile,true)
  const at={clientX:rect.left+rect.width*.89,clientY:rect.top+rect.height*.88}
  const ray=ui.aim(at).clone()
  const forward=stage.camera.getWorldDirection(new T.Vector3())
  const distance=(depth:number)=>depth/ray.direction.dot(forward)
  const selected=(depth:number)=>{
    const position=ray.at(distance(depth),new T.Vector3())
    item.body.translation=()=>position
    ui.render()
    return ui.pick(at)
  }
  body.scale.setScalar(.001)
  const {near,far}=stage.camera
  if(profile!=='parallel@1')expect(distance(far-.02)).toBeGreaterThan(far)
  expect(selected(far-.02)).toBe(item)
  expect(selected(far+.02)).toBeUndefined()
  expect(selected(near+.02)).toBe(item)
  expect(selected(near-.02)).toBeUndefined()
  expect(selected(-1)).toBeUndefined()
})

it('preserves an in-frame pass and blocks a motion through the eye or beyond far',()=>{
  const {stage,ui,body}=stageFixture('natural@1')
  ui.render()
  const eye=stage.camera.position.clone(),lens=ui.framing!.read()
  const plan=(to:XYZ)=>presentationLens(stage.camera,lens,body,{target:'target',seconds:2,to},0)
  const safe=plan([1,0,0])
  safe.apply(2)
  expect(safe.extra).toBe(0)
  expect(stage.camera.position.equals(eye)).toBe(true)
  expect(()=>plan([0,22,10])).toThrow('越过相机')
  expect(()=>plan([0,-110,-120])).toThrow('远裁剪面')
})
