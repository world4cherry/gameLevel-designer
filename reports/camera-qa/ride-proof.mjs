// Check the rendered train against the original mesh, the registered camera
// geometry and the native player's draw history. No player code is imported.
import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
import {plan,registration,sha,sub,dot,lens,cameraSpec} from './geometry.mjs'

const stress=read(new URL('stress-plan.json',import.meta.url))
assert.equal(sha(stress),'c756600f4b18b7790e4c7e446dc0d2f702d2df6fcb1f463b8de8c8626de3abc0')
const {parent,trial}=JSON.parse(stress)
assert.equal(parent,registration)
const blank={top:0,bottom:0,left:0,right:0}
const {min,max,abs,hypot}=Math
const close=(a,b,e,label)=>assert(abs(a-b)<=e,label+' '+a+' vs '+b)
const same=(a,b,e,label)=>{
  assert.equal(a.length,b.length,label)
  a.forEach((x,i)=>close(x,b[i],e,label+'['+i+']'))
}
const row=(m,i)=>[m[i],m[i+4],m[i+8]]
const size=v=>hypot(...v)
const angle=(v,u)=>Math.acos(min(1,max(-1,dot(v,u)/size(v)/size(u))))*180/Math.PI

// The pinned locomotive is a single untransformed mesh with float32 positions.
// Decode its actual vertices from the tested HTML; neither an AABB nor the
// collision box can prove that the silhouette touches but never crosses a side.
export function witness(html,level,art){
  const start=html.indexOf('id="local-levels"')
  assert(start>0)
  const assets=JSON.parse(html.slice(html.indexOf('>',start)+1,html.indexOf('</script>',start)))
  assert.deepEqual(assets['/levels/L02/6/art.json'],art)
  const frame=plan.levels.find(item=>item.id==='L02')
  const framing={min:frame.min,max:frame.max,profile:'natural@1'}
  assert.deepEqual(assets['/levels/L02/6/level.json'],{...level,scene:{...level.scene,camera:'perspective',framing}})
  const placement=art.placements.find(p=>p.bind==='train')
  assert.equal(art.assets.find(a=>a.id===placement.asset).sha256,trial.glb)
  assert(placement.pivot==='center'&&placement.yaw===180&&!placement.stretch)
  const data=Buffer.from(assets['/models/'+trial.glb+'.glb'],'base64')
  assert.equal(sha(data),trial.glb)
  const end=20+data.readUInt32LE(12),gltf=JSON.parse(data.subarray(20,end))
  const points=[]
  for(const primitive of gltf.meshes[0].primitives){
    const a=gltf.accessors[primitive.attributes.POSITION],v=gltf.bufferViews[a.bufferView]
    assert(a.type==='VEC3'&&a.componentType===5126&&!a.sparse&&v.buffer===0)
    const offset=end+8+(v.byteOffset??0)+(a.byteOffset??0)
    for(let i=0;i<a.count;i++)
      points.push([0,1,2].map(k=>data.readFloatLE(offset+i*(v.byteStride??12)+k*4)))
  }
  assert.equal(points.length,trial.vertexCount)
  const extents=op=>[0,1,2].map(k=>op(...points.map(p=>p[k])))
  const lo=extents(min),hi=extents(max)
  const scale=placement.extent/max(...sub(hi,lo))
  for(const p of points)for(let i=0;i<3;i++)
    p[i]=(p[i]-(lo[i]+hi[i])/2)*scale*(i===1?1:-1)+placement.position[i]
  const motion=level.onWin[0].motion
  assert.equal(motion.target,'train')
  assert(motion.finish.axis==='x'&&motion.finish.direction===1)
  const from=level.objects.find(o=>o.id==='train').position.map(Math.fround)
  return {level,framing,motion,from,points,low:extents(min),high:extents(max)}
}

// Required axial displacement in metres (perspective) or fractional increase
// in the orthographic frustum. Evaluate both endpoints of each layout segment.
function demand(points,position,spec,l){
  let need=0
  for(const point of points){
    const v=point.map((x,k)=>x+position[k]-spec.eye[k])
    const d=-dot(v,spec.back)
    const fit=spec.focus*max(abs(dot(v,spec.right))/l.a,abs(dot(v,spec.up))/l.b)
    need=max(need,l.type==='perspective'?max(fit-d,spec.near+plan.projection.margin-d):fit-1)
  }
  return need
}

function segment(model,run,pose,frame,previous){
  const {level,framing,points,motion}=model
  const profile=plan.profiles.find(p=>p.key===run.key)
  const scene={...level.scene,camera:profile.type,framing:{...framing,profile:profile.profile}}
  const {width,height}=frame.rect,viewport=[width,height]
  const l=lens({...level,scene},viewport,true,{uniform:run.uniform,insets:blank})
  const spec=cameraSpec(l,pose,viewport)
  const required=demand(points,frame.position,spec,l)
  const start=max(previous,required)
  const end=max(start,demand(points,motion.to,spec,l))
  return {revision:frame.framing.revision,l,spec,start,end,required,elapsed:frame.elapsed}
}

function checkCamera(frame,view,seconds){
  const {l,spec,start,end,elapsed}=view
  const {framing:f,rect}=frame
  assert.equal(f.profile,l.profile)
  assert.deepEqual(f.insets,blank)
  close(f.scale,l.scale,l.scale*plan.thresholds.scaleRelative,'centre scale')
  same([f.safe.halfWidth,f.safe.halfHeight],[l.a,l.b],1e-7,'safe limits')
  same([rect.width,rect.height],spec.viewport,1e-7,'viewport')
  assert.deepEqual(f.viewport,rect)
  assert.equal(f.zoom,spec.pose.zoom)
  const proportion=elapsed===seconds?1:(frame.elapsed-elapsed)/(seconds-elapsed)
  const expected=start+(end-start)*proportion
  const delta=sub(f.eye,spec.eye),retreat=dot(delta,spec.back)
  const axialError=hypot(...delta.map((x,i)=>x-retreat*spec.back[i]))
  const m=f.matrix,u=row(m,0),v=row(m,1)
  const angleDeg=max(angle(u,spec.right),angle(v,spec.up))
  assert(angleDeg<=trial.angleDeg,'orientation changed')
  const focal=size(u)*rect.width/2
  const perspective=l.type==='perspective'
  const extra=perspective?retreat:spec.focus/focal-1
  assert(axialError<=plan.thresholds.eyeM,'non-axial retreat')
  if(perspective)close(focal,spec.focus,spec.focus*1e-6,'focal length')
  else close(retreat,0,plan.thresholds.eyeM,'orthographic displacement')
  close(extra,expected,1e-6,'presentation adjustment')
  close(f.displayFactor,perspective?l.R/(l.R+extra):1/(1+extra),1e-6,'display factor')
  const expectedMatrix=spec.matrix.slice()
  for(let i=0;i<4;i++){
    if(perspective)expectedMatrix[12+i]-=expected*dot(row(spec.matrix,i),spec.back)
    else for(const r of [0,1])expectedMatrix[4*i+r]/=1+expected
  }
  same(m,expectedMatrix,plan.thresholds.matrixRelative,'projection')
  return {extra,expected,angleDeg,axialError,retreat}
}

function checkMesh(points,position,m,rect,safe,screen){
  let overflow=-Infinity,minDepth=Infinity,maxDepth=-Infinity
  const [x0,y0,z0]=position
  const col=i=>x0*m[i]+y0*m[i+4]+z0*m[i+8]+m[i+12]
  const x=col(0),y=col(1),z=col(2),w=col(3)
  same(screen,[rect.left+rect.width*(1+x/w)/2,rect.top+rect.height*(1-y/w)/2],
    plan.thresholds.endpointPx,'projected train centre')
  for(const [a,b,c] of points){
    const cw=w+a*m[3]+b*m[7]+c*m[11],cz=z+a*m[2]+b*m[6]+c*m[10]
    if(!(cw>0&&abs(cz)<cw))throw Error('train clipped at depth')
    minDepth=min(minDepth,cz/cw)
    maxDepth=max(maxDepth,cz/cw)
    const dx=abs((x+a*m[0]+b*m[4]+c*m[8])/cw)*rect.width/2
    const dy=abs((y+a*m[1]+b*m[5]+c*m[9])/cw)*rect.height/2
    overflow=max(overflow,dx-safe.a,dy-safe.b)
  }
  assert(overflow<=trial.cropPx,'train cropped by '+overflow+' CSS pixels')
  return {overflow,minDepth,maxDepth}
}

export function verify(model,run,data){
  const {motion,from,points,low,high}=model
  const {history,draws,events,samples,before}=data
  const {seconds,to}=motion
  assert.deepEqual(before.orbit,run.orbit)
  assert.equal(before.framing.displayFactor,1)
  assert(!before.dialog&&!before.active)
  assert.equal(events.length,1,'multiple or absent success events')
  assert.deepEqual(events[0],{events:1,tick:history[0].tick})
  assert.equal(history.filter(f=>f.pageShown).length,1,'duplicate success page')
  assert(history.at(-1).pageShown&&history.at(-1).elapsed===seconds)
  assert(history.length>3&&history.length===samples.length+1,'missing presentation draw')
  assert.equal(history[0].elapsed,0)
  assert.equal(history.at(-2).elapsed,seconds)
  assert.equal(draws.length,samples.length)
  const windows=[],checks=[]
  let view,previous=0
  for(const [i,f] of samples.entries()){
    const d=draws[i],h=history[i]
    assert(f.ready&&f.active,'stale camera during animation')
    assert.equal(f.dialog,i===samples.length-1,'early or missing success page')
    assert.equal(f.rendered,before.rendered+i+1,'observer missed a draw')
    assert.equal(f.framing.generation,before.framing.generation)
    assert.equal(f.framing.draw,before.framing.draw+i+1,'unexpected extra render')
    assert.equal(f.framing.uniform,run.uniform)
    assert.deepEqual(f.orbit,run.orbit)
    assert.equal(d.seq,f.rendered)
    assert.equal(d.tick,events[0].tick)
    assert.equal(h.tick,d.tick)
    assert.equal(f.framing.tick,d.tick)
    assert.deepEqual(d.projection,{...f.rect,matrix:f.framing.matrix})
    assert.equal(f.elapsed,h.elapsed)
    if(i)assert(f.elapsed>=samples[i-1].elapsed)
    const expected=from.map((x,k)=>x+(to[k]-x)*f.elapsed/seconds)
    same(f.position,expected,1e-6,'train motion')
    same(h.position,expected,1e-6,'recorded movement')
    same(h.bounds.min,low.map((x,k)=>x+expected[k]),1e-6,'near bounds')
    same(h.bounds.max,high.map((x,k)=>x+expected[k]),1e-6,'far bounds')
    const {left,top,width,height}=f.rect
    assert(left>=0&&top>=0&&left+width<=f.size[0]+.01&&top+height<=f.size[1]+.01,'canvas outside window')
    if(!windows.length||windows.at(-1).join()!==f.size.join())windows.push(f.size)
    if(!view||view.revision!==f.framing.revision){
      view=segment(model,run,run.orbit,f,previous)
      if(!i&&run.yaw===-90)assert(view.required>0,'expected an initially clipped train')
    }
    const camera=checkCamera(f,view,seconds)
    assert(camera.extra>=previous-1e-7,'zoom-in during presentation')
    previous=camera.extra
    const mesh=checkMesh(points,f.position,f.framing.matrix,f.rect,view.l,d.screen.train)
    checks.push({...camera,...mesh,tail:h.bounds.min[0],elapsed:f.elapsed})
  }
  assert.deepEqual(windows,run.windows,'missed a viewport change')
  const line=motion.finish.line
  assert(checks[0].tail<=line&&checks.at(-1).tail>line,'train tail did not pass the line')
  if(run.zoom===1)assert(previous<1e-7,'unnecessary camera adjustment')
  if(abs(run.yaw)===90)assert(previous>1e-5,'expected additional framing')
  return {
    checks,
    summary:{
      frames:samples.length,verticesPerFrame:points.length,windows,
      firstExtra:checks[0].extra,lastExtra:previous,tail:checks.at(-1).tail,
      maxAngleDeg:max(...checks.map(c=>c.angleDeg)),maxOffAxisM:max(...checks.map(c=>c.axialError)),
      maxCropPx:max(0,...checks.map(c=>c.overflow)),events:events.length
    }
  }
}
