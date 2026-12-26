import {createHash} from 'node:crypto'
import {mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {crc32,deflateSync} from 'node:zlib'
import {BoxGeometry,Group,Mesh,OrthographicCamera,PerspectiveCamera,Vector3,Euler} from 'three'
import {expect,it} from 'vitest'
import {describe,isolateSubject,objectCamera} from '../player/visual-session'
import {createCamera} from '../player/camera-projection'
import type {Level,XYZ} from '../engine/types'
import {subjects} from './author-quality'
import {visualQuality} from './visual-quality'
import {visualPlan} from './visual-quality-plan'
import type {LayoutSource} from './layout-geometry'
import {auditVisualViews,visualBases,visualPlanForViews,type VisualExpected,type VisualManifest} from './visual-views-audit'

const expected:VisualExpected={key:'probe@1',seed:15,kitHash:'b'.repeat(64),hash:'a'.repeat(64),
  players:{release:'c'.repeat(64),observe:'d'.repeat(64)},objectIds:['handle'],
  bases:[{id:'handle',basisRotation:[13,90,19],bodyRotation:[60,21,-40]}],
  scene:{template:'studio@1',gravity:[0,-9.81,0]}}
it('includes unbound scenery in the default scope, excludes invisible physics and honors sample selection',()=>{
  const parts=[{shape:'box',at:[0,0,0],size:[1,1,1],color:'#cccccc'}]
  const art={schemaVersion:1,title:'几何',task:'观察',credit:'自测',navigation:[],
    palette:{sky:'#abcdef',base:'#aaaaaa',accent:'#ffffff'},
    assets:[],placements:[],models:[{bind:'handle',parts},{parts}]}
  const doc:LayoutSource={level:{id:'probe',revision:1,schemaVersion:1,seed:15,
    scene:{...expected.scene,art:'art@1'},zones:[],onWin:[],winCondition:{type:'all',children:[]},
    objects:['handle','invisible'].map(id=>({id,prefab:'box@1',position:[0,0,0],size:[1,1,1],physics:{type:'fixed'}}))},
    data:new Map([['art.json',Buffer.from(JSON.stringify(art))]]),models:new Map()}
  const plan=visualPlan(doc.level),quality=visualQuality(doc,plan)
  const objectIds=subjects(quality,plan)
  expect(objectIds).toEqual(['handle','/models/1'])
  const bases=visualBases(quality.objects,doc.level)
  expect(visualPlanForViews({...expected,objectIds,bases}).groups.at(-1)?.shots).toHaveLength(12)
  plan.instances.push({id:'/models/1',sample:'prop'})
  expect(subjects(quality,plan)).toEqual(['/models/1'])
})
it('uses one GLB yaw in both body and scenery frames and respects an explicit replacement basis',()=>{
  const holder=new Group().add(new Mesh(new BoxGeometry(1,2,3)))
  holder.rotation.y=Math.PI/2
  holder.scale.set(.3,.2,.1)
  holder.position.set(2,3,4)
  const body=new Group().add(holder.clone(true))
  const bound=isolateSubject(body,true),free=isolateSubject(holder,false)
  for(const basis of [[0,90,0],[15,20,30]] as XYZ[]){
    const front=new Vector3(0,0,1).applyEuler(new Euler(...basis.map(d=>d*Math.PI/180)))
    for(const view of ['front','side','top','oblique','low']){
      const camera=new OrthographicCamera()
      const a=objectCamera(camera,bound,[],view,basis)
      const b=objectCamera(camera,free,[],view,basis)
      expect(a.matrixWorldInverse.toArray()).toEqual(b.matrixWorldInverse.toArray())
      if(view==='front')expect(a.getWorldDirection(new Vector3()).negate().distanceTo(front)).toBeLessThan(1e-6)
    }
  }
})
it('plans every viewport pair and subject, and requires reachable, distinct interaction angles',()=>{
  const {groups,angles}=visualPlanForViews(expected)
  expect(groups.map(g=>g.shots.length)).toEqual([1,1,1,1,6])
  expect(angles).toEqual([])
  const movable={...expected,scene:{...expected.scene,orbit:{yawLimit:8,minZoom:1,maxZoom:1.1}}}
  const sample=visualPlanForViews(movable)
  expect(sample.angles).toEqual([{yaw:8,pitch:25,zoom:1.1}])
  expect(sample.groups.map(g=>g.shots.length)).toEqual([2,2,2,2,6])
  expect(()=>visualPlanForViews({...movable,angles:[]})).toThrow('/angles')
  expect(()=>visualPlanForViews({...movable,angles:[...sample.angles,...sample.angles]})).toThrow('/angles')
  expect(()=>visualPlanForViews({...movable,angles:[{yaw:10,pitch:32,zoom:1}]})).toThrow('/angles')
  expect(()=>visualPlanForViews({...expected,objectIds:['x','x']})).toThrow('/objectIds')
})

it.each([new OrthographicCamera(-2,2,2,-2),new PerspectiveCamera(42,1.4)])(
  'frames local axes, nested visual offsets and displaced compound proxies without mutating %s',camera=>{
    camera.position.set(0,3,4)
    camera.lookAt(0,0,0)
    camera.zoom=1.6
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const before=camera.toJSON()
    const nested=new Group(),subject=new Group().add(nested)
    subject.rotation.set(.32,Math.PI/2,.26)
    subject.position.set(2,1,-1)
    const mesh=new Mesh(new BoxGeometry(1,2,.4))
    mesh.position.set(-1,.5,0)
    nested.add(mesh)
    nested.rotation.y=.71
    const collider={shape:'box',size:[1,1,1],position:[-3,.5,4],orientation:[0,0,0,1],present:true,enabled:true,index:0}
    const offsets={front:[0,0,1],side:[1,0,0],top:[0,1,0]}
    const check=(v:Vector3)=>{
      const {x,y,z}=v
      expect(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))).toBeLessThan(1)
    }
    for(const view of ['default','front','side','top','oblique','low']){
      const c=objectCamera(camera,subject,[collider] as Parameters<typeof objectCamera>[2],view)
      if(view==='default')expect(c.quaternion.toArray()).toEqual(camera.quaternion.toArray())
      if(view in offsets){
        const toward=c.getWorldDirection(new Vector3()).negate().applyQuaternion(subject.quaternion.clone().invert())
        expect(toward.distanceTo(new Vector3(...offsets[view as keyof typeof offsets]))).toBeLessThan(1e-6)
      }
      for(let i=0;i<mesh.geometry.attributes.position.count;i++){
        const v=mesh.getVertexPosition(i,new Vector3())
        check(v.applyMatrix4(mesh.matrixWorld).project(c))
      }
      for(const x of [-3.5,-2.5])for(const y of [0,1])for(const z of [3.5,4.5])check(new Vector3(x,y,z).project(c))
    }
    expect(camera.toJSON()).toEqual(before)
    expect(()=>objectCamera(camera,new Group(),[],'default')).toThrow('可见几何')
  })

// Minimal compressed RGB test records. They exercise file checks only and
// are not rendering evidence or included in the standalone release.
function png(width:number,height:number,variant:number){
  function chunk(tag:string,data:Buffer){
    const b=Buffer.alloc(data.length+12)
    b.writeUInt32BE(data.length,0)
    b.write(tag,4)
    data.copy(b,8)
    b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4)
    return b
  }
  const header=Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height,4)
  header[8]=8
  header[9]=2
  const raw=Buffer.alloc((width*3+1)*height)
  raw[1]=variant
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])
}

it.each(['parallel@1','mild@1','natural@1'] as const)(
  'binds %s views to the absolute lens and collection, including matching errors across the whole series',profile=>{
    using scratch=mkdtempDisposableSync(join(tmpdir(),'workshop-lens-'))
    const scene:Level['scene']={...expected.scene,art:'art@1',camera:profile==='parallel@1'?'orthographic':'perspective',
      framing:{profile,min:[-4,-.5,-3],max:[4,2,3]},
      orbit:profile==='mild@1'?undefined:{center:[1,.4,-.5],minPitch:35,maxPitch:82}}
    const input:VisualExpected={...expected,scene,collection:true,bases:[],objectIds:[]}
    const {groups,angles}=visualPlanForViews(input)
    const m:VisualManifest={...input,schemaVersion:1,browser:'unit',status:'已采集',angles,views:[],states:[]}
    for(const {viewport,shots} of groups){
      m.states.push({viewport,before:expected.hash,after:expected.hash})
      for(const shot of shots){
        const n=m.views.length+1
        function save(suffix:string){
          const bytes=png(viewport.width,viewport.height,suffix?1:0)
          const file='view-'+n+suffix+'.png'
          writeFileSync(join(scratch.path,file),bytes,{flag:'wx'})
          return {file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}
        }
        const {camera,fit,orbit}=createCamera({scene,objects:[]} as unknown as Level)
        fit(viewport.width,viewport.height,true)
        if(shot.angle)orbit!.pose(shot.angle)
        camera.updateMatrixWorld()
        m.views.push({...shot,tick:0,colliderCount:1,image:save(''),overlay:save('-overlay'),
          camera:describe(camera,orbit?.read())})
      }
    }
    expect(auditVisualViews(scratch.path,m,input).views).toHaveLength(scene.orbit?8:4)
    const forged=structuredClone(m)
    for(const {camera} of forged.views)camera.matrix=camera.matrix.map((x,i)=>i%4<2?x*1.08:x)
    expect(()=>auditVisualViews(scratch.path,forged,input)).toThrow('E_VIEWS')
    expect(()=>auditVisualViews(scratch.path,{...m,collection:false},input)).toThrow('E_VIEWS')
    expect(()=>auditVisualViews(scratch.path,{...m,collection:false},{...input,collection:false})).toThrow('E_VIEWS')
  })

it.each([false,true])('checks actual rotations and projection even for symmetric images, perspective=%s',perspective=>{
  using scratch=mkdtempDisposableSync(join(tmpdir(),'workshop-views-'))
  const dir=scratch.path
  const input:VisualExpected=perspective?{...expected,scene:{...expected.scene,camera:'perspective',
    art:'art@1',orbit:{center:[1,2,3],maxPitch:42}}}:expected
  const {groups,angles}=visualPlanForViews(input)
  const m:VisualManifest={...input,schemaVersion:1,browser:'unit',status:'已采集',angles,views:[],states:[]}
  const body=new Group().add(new Mesh(new BoxGeometry(1,2,3)))
  body.rotation.setFromVector3(new Vector3(...input.bases[0].bodyRotation).multiplyScalar(Math.PI/180))
  body.position.set(.6,3,-.8)
  for(const {viewport,shots} of groups){
    m.states.push({viewport,before:expected.hash,after:expected.hash})
    for(const shot of shots){
      const n=m.views.length+1
      function save(suffix:string){
        const bytes=png(viewport.width,viewport.height,suffix?1:0)
        const file='view-'+n+suffix+'.png'
        writeFileSync(join(dir,file),bytes,{flag:'wx'})
        return {file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}
      }
      const {camera,fit,orbit}=createCamera({scene:input.scene,objects:[]} as unknown as Level)
      fit(viewport.width,viewport.height,perspective)
      if(shot.angle&&orbit){
        orbit.rotate(-shot.angle.yaw/.32,(shot.angle.pitch-orbit.read().pitch)/.24)
        orbit.scale(shot.angle.zoom/orbit.read().zoom)
      }
      camera.updateMatrixWorld()
      const pose=shot.objectId===null?describe(camera,orbit?.read()):
        describe(objectCamera(camera,body,[],shot.view,shot.basisRotation))
      m.views.push({...shot,tick:0,colliderCount:1,image:save(''),overlay:save('-overlay'),camera:pose})
    }
  }
  expect(auditVisualViews(dir,m,input).views).toHaveLength(perspective?14:10)
  const first=m.views.length-6
  for(const i of [0,1,2,3,4,5]){
    const changed=structuredClone(m)
    changed.views[first+i].camera=changed.views[first+(i+1)%6].camera
    expect(()=>auditVisualViews(dir,changed,input)).toThrow('/quaternion')
  }
  for(const change of [
    (r:VisualManifest)=>r.views.splice(2,1),(r:VisualManifest)=>r.states[1].after='',
    (r:VisualManifest)=>r.key='probe@2',(r:VisualManifest)=>r.views[0].camera.matrix.pop(),
    (r:VisualManifest)=>r.views[0].image.file='../x.png',(r:VisualManifest)=>r.views[0].overlay.sha256=expected.hash,
    (r:VisualManifest)=>r.views[0].camera.orbit={yaw:5,pitch:60,zoom:1},
    (r:VisualManifest)=>r.views[first+2].camera.matrix=r.views[first+1].camera.matrix,
    (r:VisualManifest)=>r.views[first+3].camera.position[1]+=1,
    (r:VisualManifest)=>r.bases[0].basisRotation[1]=0,
    (r:VisualManifest)=>r.views[1].camera.quaternion=r.views[first+1].camera.quaternion
  ]){
    const changed=structuredClone(m)
    change(changed)
    expect(()=>auditVisualViews(dir,changed,input)).toThrow('E_VIEWS')
  }
  expect(()=>auditVisualViews(join(dir,'missing'),m,input)).toThrow('view-1.png')
  const corrupt=png(390,844,1)
  corrupt[43]^=1
  writeFileSync(join(dir,'view-1.png'),corrupt)
  m.views[0].image.sha256=createHash('sha256').update(corrupt).digest('hex')
  expect(()=>auditVisualViews(dir,m,input)).toThrow('view-1.png')
})
