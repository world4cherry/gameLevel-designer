// Independently parse the registered rigid train's *positions only*. No
// materials/textures are loaded; image and player checks run separately.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {plan,sha,initial,lens,cameraSpec,sub,dot} from './geometry.mjs'

function train(T,root,fixture){
  const art=JSON.parse(readFileSync(join(root,'production/levels/L02/6/art.json')))
  const placement=art.placements.find(p=>p.bind==='train')
  assert.equal(art.assets.find(a=>a.id===placement.asset).sha256,fixture.glb)
  const buf=readFileSync(join(root,'production/models',fixture.glb+'.glb'))
  assert.equal(sha(buf),fixture.glb)
  const end=20+buf.readUInt32LE(12)
  const gltf=JSON.parse(buf.subarray(20,end).toString())
  assert.equal(gltf.nodes.length,1)
  assert.equal(gltf.nodes[0].mesh,0)
  for(const key of ['matrix','rotation','scale','translation','children','skin'])assert(!(key in gltf.nodes[0]))
  const xyz=[]
  for(const primitive of gltf.meshes[0].primitives) {
    const a=gltf.accessors[primitive.attributes.POSITION],v=gltf.bufferViews[a.bufferView]
    assert(a.type==='VEC3'&&a.componentType===5126&&!a.sparse&&v.buffer===0)
    const start=end+8+(v.byteOffset??0)+(a.byteOffset??0)
    for(let i=0;i<a.count;i++)for(let k=0;k<3;k++)xyz.push(buf.readFloatLE(start+i*(v.byteStride??12)+4*k))
  }
  assert.equal(xyz.length,3*fixture.vertexCount)
  const axes=[0,1,2].map(k=>xyz.filter((_,i)=>i%3===k))
  const middle=axes.map(a=>(Math.min(...a)+Math.max(...a))/2)
  const span=Math.max(...axes.map(a=>Math.max(...a)-Math.min(...a)))
  assert(placement.pivot==='center'&&placement.yaw===180&&!placement.stretch)
  const points=xyz.map((value,i)=>Math.fround((value-middle[i%3])*
    (i%3===1?1:-1)*placement.extent/span+placement.position[i%3]))
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
  return {body:new T.Mesh(geometry,new T.MeshBasicMaterial()),points}
}

function checkFrame(row,view,spec,points,start,safe,budget){
  const c=view.camera
  c.updateMatrixWorld(true)
  const m=c.projectionMatrix.clone().multiply(c.matrixWorldInverse).elements
  const [w,h]=spec.viewport
  let overflow=-Infinity,minD=Infinity,maxD=-Infinity,tail=Infinity
  for(let i=0;i<points.length;i+=3){
    const x=start[0]+points[i],y=start[1]+points[i+1],z=start[2]+points[i+2]
    const cx=x*m[0]+y*m[4]+z*m[8]+m[12]
    const cy=x*m[1]+y*m[5]+z*m[9]+m[13]
    const cz=x*m[2]+y*m[6]+z*m[10]+m[14]
    const cw=x*m[3]+y*m[7]+z*m[11]+m[15]
    if(!(cw>0&&Math.abs(cz)<cw))throw Error('train clipped at depth')
    tail=Math.min(tail,x)
    minD=Math.min(minD,cz/cw)
    maxD=Math.max(maxD,cz/cw)
    overflow=Math.max(overflow,Math.abs(cx/cw)*w/2-safe.a,Math.abs(cy/cw)*h/2-safe.b)
  }
  assert(overflow<=budget.cropPx,'train outside safe area '+overflow)
  const eye=c.position.toArray()
  const back=c.matrixWorld.elements.slice(8,11)
  const angle=Math.acos(Math.min(1,Math.max(-1,dot(back,spec.back))))*180/Math.PI
  assert(angle<=budget.angleDeg,'victory rotation')
  const delta=sub(eye,spec.eye)
  const retreat=dot(delta,spec.back)
  const offAxis=Math.hypot(...delta.map((x,i)=>x-retreat*spec.back[i]))
  assert(offAxis<1e-7&&retreat>=-1e-7,'non-axial camera displacement')
  assert.equal(c.zoom,spec.pose.zoom)
  const projection=c.projectionMatrix.elements[0]
  const effective=projection*w/2
  const extra=spec.type==='perspective'?retreat:spec.focus/effective-1
  if(spec.type==='perspective')assert(Math.abs(effective-spec.focus)<1e-6,'changed focal length')
  else assert(Math.abs(retreat)<1e-7,'moved orthographic camera')
  assert(extra>=row.previous-1e-7,'zoom-in during victory')
  row.previous=extra
  row.frames.push({eye,angle,tail,overflow,minD,maxD,extra})
}
export function motionCases({trial,level,stress,candidate,T,viewCamera,presentationLens}){
  const fixture=stress.trial,{body,points}=train(T,candidate,fixture)
  const base=level(plan.profiles[0],1),motion=base.onWin[0].motion
  const from=base.objects.find(o=>o.id===motion.target).position
  assert.equal(motion.target,'train')
  assert.equal(motion.finish.axis,'x')
  assert.equal(motion.finish.direction,1)
  for(const profile of plan.profiles)for(const [i,angles] of fixture.orientations.entries()){
    for(const [j,sizes] of fixture.layouts.entries())trial(['motion',profile.key,i,j].join('/'),record=>{
      const l=level(profile,1)
      if(angles==='fixed')delete l.scene.orbit
      const pose=angles==='fixed'?initial(l.scene):{yaw:angles[0],pitch:angles[1],zoom:angles[2]}
      const v=viewCamera(l)
      v.orbit?.pose(pose)
      let active,safe,spec
      record.previous=0
      record.frames=[]
      for(let f=0;f<fixture.frames;f++){
        const t=f/(fixture.frames-1),seconds=t*motion.seconds
        const pos=from.map((x,k)=>x+t*(motion.to[k]-x))
        body.position.set(...pos)
        if(!f||(sizes.length>1&&fixture.layoutSwitches.includes(f))){
          const size=sizes[f?fixture.layoutSwitches.indexOf(f)+1:0]
          const before=active?.extra??0
          v.fit(...size,true)
          active?.restore(true)
          safe=lens(l,size,true)
          spec=cameraSpec(safe,pose,size)
          active=presentationLens(v.camera,v.framing.read(),body,motion,seconds,before)
        }
        active.apply(seconds)
        checkFrame(record,v,spec,points,pos,safe,fixture)
      }
      assert(record.frames[0].tail<=motion.finish.line&&record.frames.at(-1).tail>motion.finish.line,'tail did not pass')
      if(angles==='fixed')assert.equal(v.orbit,undefined)
      if(pose.zoom<=1&&sizes.length===1&&angles!=='fixed')assert(record.previous<1e-7,'unexpected retreat')
      active.restore()
      assert(Math.hypot(...sub(v.camera.position.toArray(),spec.eye))<1e-6)
      assert(Math.abs(v.camera.projectionMatrix.elements[0]*spec.viewport[0]/2-spec.focus)<1e-6)
    })
  }
  body.geometry.dispose()
  body.material.dispose()
}
