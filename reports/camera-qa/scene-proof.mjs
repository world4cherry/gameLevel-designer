// Independently audit an existing scenes.mjs run. The requested angle is
// reconstructed from the plan, never inferred from a returned camera or PNG.
// node --import tsx ../reports/camera-qa/scene-proof.mjs ABS_SCENES ABS_NEW_DIR
import assert from 'node:assert/strict'
import {lstatSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {dirname,isAbsolute,join,relative,resolve,sep} from 'node:path'
import {crc32,inflateSync} from 'node:zlib'
import {plan,registration,sha,initial,lens,cameraSpec} from './geometry.mjs'

const [input,output]=process.argv.slice(2)
assert(input&&output&&isAbsolute(input)&&isAbsolute(output),'expected two absolute paths')
const source=realpathSync(input),out=resolve(output)
const rel=relative(source,out)
assert(rel&&(isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep)),'do not write into the capture')
assert.equal(realpathSync(dirname(out)),dirname(out),'use a direct, existing output parent')
mkdirSync(out)
const limits=plan.thresholds
const read=name=>{
  // All paths are built from the expected plan, never from report entries.
  const path=join(source,name),stat=lstatSync(path)
  assert(stat.isFile()&&stat.nlink===1&&realpathSync(path)===path,name)
  return readFileSync(path)
}
const digestFile=url=>sha(readFileSync(url))
const summary={schema:'camera-scene-proof/1',registration,started:new Date().toISOString(),
  scripts:{audit:digestFile(new URL(import.meta.url)),
    geometry:digestFile(new URL('geometry.mjs',import.meta.url))},
  levels:{},status:'incomplete',cases:[],snapshots:[],rechecks:[],errors:[]}
const finite=(x,n)=>assert(Array.isArray(x)&&x.length===n&&x.every(Number.isFinite),'invalid vector')
const close=(a,b,eps,where)=>assert(Number.isFinite(a)&&Math.abs(a-b)<=eps,where+' '+a+' vs '+b)
function distance(a,b){
  finite(a,b.length)
  return Math.hypot(...b.map((x,i)=>x-a[i]))
}
function angles(actual,expected){
  if(!expected)return assert.equal(actual,null)
  for(const k of ['yaw','pitch','zoom'])close(actual[k],expected[k],limits.angleDeg,k)
}
function matrix(m,spec){
  finite(m,16)
  const errors=spec.matrix.map((v,i)=>{
    const r=i%4
    const norm=Math.hypot(...[0,4,8].map(col=>spec.matrix[r+col]))
    return Math.abs(m[i]-v)/Math.max(1e-8,norm,Math.abs(v))
  })
  const max=Math.max(...errors)
  assert(max<=limits.matrixRelative,'world-to-clip matrix error '+max)
  return max
}
function camera(observed,spec,orbit){
  const {pose:{yaw,pitch,zoom}}=spec
  assert.equal(observed.type,spec.type)
  assert.equal(observed.near,spec.near)
  assert.equal(observed.far,spec.far)
  assert.equal(observed.zoom,zoom)
  angles(observed.orbit,orbit)
  const eyeM=distance(observed.position,spec.eye)
  assert(eyeM<=limits.eyeM,'eye deviation '+eyeM)
  // Yaw about world Y, then downward pitch about local X. q and -q agree.
  const y=yaw*Math.PI/360,p=pitch*Math.PI/360
  const q=[-Math.cos(y)*Math.sin(p),Math.sin(y)*Math.cos(p),Math.sin(y)*Math.sin(p),Math.cos(y)*Math.cos(p)]
  const d=Math.min(distance(observed.quaternion,q),distance(observed.quaternion,q.map(x=>-x)))
  const angleDeg=4*Math.asin(d/2)*180/Math.PI
  assert(angleDeg<=limits.angleDeg,'unexpected camera rotation '+angleDeg)
  return {eyeM,angleDeg,matrixRelative:matrix(observed.matrix,spec)}
}

// Mirror the public observation contract independently. A scene with no
// authored fixed body gets one physical support after all authored bodies
// (engine/world.ts, session). It must still be in the overlay and snapshots.
function bindings(level,objects,visuals,subjects){
  const implicit=!level.objects.some(o=>o.physics.type==='fixed')
  const expected=level.objects.map(({id,tags,prefab})=>({id,tags:tags??[],prefab}))
  assert(!expected.some(o=>o.id==='$base'),'authored object shadows the generated base')
  if(implicit)expected.push({id:'$base',tags:[],prefab:'box@1'})
  const names=expected.map(o=>o.id)
  assert.deepEqual(subjects,expected)
  assert.deepEqual(objects.map(o=>o.id),names)
  assert.deepEqual(Object.keys(visuals).sort(),names.sort())
  if(!implicit)return null

  const body=objects.at(-1),position=[0,-.25,0],size=[8,.5,7],zero=[0,0,0],orientation=[0,0,0,1]
  const box={index:0,present:true,enabled:true,shape:'box',size,offset:zero,position,orientation}
  assert.deepEqual(body.collider,box)
  assert.deepEqual(body.colliders,[{...box,sensor:false,localOrientation:orientation}])
  assert.deepEqual([body.position,body.worldCom,body.size,body.orientation,body.rotation,
    body.velocity,body.angularVelocity,body.radius],[position,position,size,orientation,zero,zero,zero,0])
  assert(body.present&&body.alive&&body.enabled)
  assert.deepEqual([body.dragging,body.resetting,body.locked,body.on,body.escapePosition],
    [false,false,false,false,null])
  assert.deepEqual(visuals.$base,{position,scale:[1,1,1],colors:[],emissive:[],intensity:[]})

  // The tested scene has a separate, unbound tabletop with its top at y=0.
  // The empty holder identifies the physical body, not another visible model.
  const bytes=readFileSync(new URL('../../production/levels/'+level.id+'/'+level.revision+'/art.json',import.meta.url))
  const art=JSON.parse(bytes)
  assert(![...(art.models??[]),...art.placements].some(p=>p.bind==='$base'))
  const tables=art.placements.filter(p=>p.asset==='cozy-parts/tabletop@1')
  assert.equal(tables.length,1)
  const table=tables[0]
  assert.deepEqual([table.bind,table.pivot,table.extent,table.position],
    [undefined,'top',size[0],[0,position[1]+size[1]/2,0]])
  return {id:body.id,position,size,art:sha(bytes),tabletop:table.asset}
}

const states=new Map()
function snapshot(prefix,level,optics,size,pose){
  const before=read(prefix+'-before.json'),after=read(prefix+'-after.json')
  const start=JSON.parse(before),end=JSON.parse(after)
  delete start.resources
  delete end.resources
  assert.deepEqual(start,end,'live camera or scene changed after capture')
  const {raw,projection,visuals,frames,tick}=start
  assert.deepEqual([raw.id,raw.revision,raw.received,start.seed,tick,frames.length,frames[0].tick,start.gesture],
    [level.id,6,0,level.seed,0,1,0,'idle'])
  const {objects,sensors}=frames[0]
  const implicitBase=bindings(level,objects,visuals,raw.subjects)
  const rigid={objects,sensors,visuals,subjects:raw.subjects}
  if(states.has(level.id))assert.deepEqual(rigid,states.get(level.id),'changed world or bindings across cameras')
  else states.set(level.id,rigid)
  assert.deepEqual([projection.left,projection.top,projection.width,projection.height],[0,0,...size])
  angles(start.orbit,level.scene.orbit?pose:null)
  // captureVisual restores the original, independently fitted view. This
  // snapshot is deliberately different from the shared-scale comparison.
  const spec=cameraSpec(optics,pose,size)
  const matrixRelative=matrix(projection.matrix,spec)
  const f=start.framing
  if(level.scene.framing){
    assert(start.viewReady&&f.uniform===false&&f.tick===0)
    assert.equal(f.profile,level.scene.framing.profile)
    close(f.radius,optics.R,limits.eyeM,'initial radius')
    close(f.scale,optics.scale,optics.scale*limits.scaleRelative,'initial scale')
    assert(distance(f.eye,spec.eye)<=limits.eyeM)
    assert.deepEqual(f.matrix,projection.matrix)
    close(f.safe.halfWidth,optics.a,1e-6,'horizontal safe area')
    close(f.safe.halfHeight,optics.b,1e-6,'vertical safe area')
  }else assert(!f,'unexpected framing on original level')
  const count=objects.filter(o=>o.alive&&o.enabled)
    .flatMap(o=>o.colliders.filter(c=>c.enabled&&c.present)).length
  assert(count>0)
  summary.snapshots.push({prefix,before:sha(before),after:sha(after),world:sha(JSON.stringify(rigid)),
    colliderCount:count,matrixRelative,implicitBase})
  return count
}

// Check decoded image content too. A file renamed or re-encoded with different
// metadata, PNG filters or compression must not stand in for a different view.
function pixels(data,w,h){
  assert.equal(data.toString('hex',0,8),'89504e470d0a1a0a')
  assert.equal(data.toString('ascii',12,16),'IHDR')
  assert.equal(data.readUInt32BE(8),13)
  assert.deepEqual([data.readUInt32BE(16),data.readUInt32BE(20)],[w,h])
  assert(data[24]===8&&[2,6].includes(data[25])&&!data[26]&&!data[27]&&!data[28])
  const planes=data[25]===2?3:4,stride=planes*w,expected=h*(1+stride)
  const chunks=[]
  let ended=false
  for(let i=8;i<data.length;){
    const count=data.readUInt32BE(i),tag=data.toString('ascii',i+4,i+8),end=i+8+count
    assert(!ended&&end+4<=data.length&&crc32(data.subarray(i+4,end))===data.readUInt32BE(end),tag)
    if(tag==='IDAT')chunks.push(data.subarray(i+8,end))
    if(tag==='IEND'&&count===0)ended=true
    i=end+4
  }
  assert(ended&&chunks.length)
  const raw=inflateSync(Buffer.concat(chunks),{maxOutputLength:expected})
  assert.equal(raw.length,expected)
  const rgb=Buffer.alloc(w*h*3)
  let p=0
  for(let y=0;y<h;y++){
    const begin=y*(stride+1),filter=raw[begin]
    assert(filter<=4)
    for(let j=0;j<stride;j++){
      const i=begin+1+j
      const a=j>=planes?raw[i-planes]:0,b=y?raw[i-stride-1]:0,c=y&&j>=planes?raw[i-stride-1-planes]:0
      if(filter===1)raw[i]+=a
      else if(filter===2)raw[i]+=b
      else if(filter===3)raw[i]+=(a+b)>>1
      else if(filter===4){
        const da=Math.abs(b-c),db=Math.abs(a-c),dc=Math.abs(a+b-2*c)
        raw[i]+=da<=db&&da<=dc?a:db<=dc?b:c
      }
      if(j%planes<3)rgb[p++]=raw[i]
      else assert.equal(raw[i],255,'unexpected transparency in page screenshot')
    }
  }
  assert.equal(p,rgb.length)
  return sha(rgb)
}
const images=new Map()
function image(record,path,w,h,identity){
  const bytes=read(path),sha256=sha(bytes)
  assert.deepEqual(record,{path,bytes:bytes.length,sha256},path)
  const rgb=pixels(bytes,w,h)
  if(images.has(rgb))assert.equal(images.get(rgb),identity,'reused pixels in '+path)
  else images.set(rgb,identity)
  return {sha256,rgb}
}
function targets(level,code,width){
  const pose=initial(level.scene)
  if(!level.scene.orbit)return [['main',pose]]
  const items=[0,-45,-90,-180].map(yaw=>['main',{...pose,yaw}])
  if(code!=='legacy'&&[1280,360].includes(width)){
    const {minPitch:low,maxPitch:high,minZoom,maxZoom}=level.scene.orbit
    items.push(['low',{yaw:-45,pitch:low,zoom:1}],['high',{yaw:-45,pitch:high,zoom:1}],
      ['out',{yaw:-90,pitch:low,zoom:minZoom}],['in',{yaw:-90,pitch:high,zoom:maxZoom}])
  }
  return items
}
function verify(){
  const original=read('results.json'),result=JSON.parse(original)
  assert.deepEqual(result.errors,[])
  assert.equal(result.cases.length,192)
  summary.source=sha(original)
  summary.scope='Original settings and A/B/C on the candidate observer. Matrix and file integrity, not subjective selection.'
  summary.browser=result.browser
  const rows=new Map(result.cases.map(r=>[r.key,r]))
  assert.equal(rows.size,192)
  const positions=new Map()
  for(const fixture of plan.levels){
    const {id,revision,min,max}=fixture
    const bytes=readFileSync(new URL('../../production/levels/'+id+'/'+revision+'/level.json',import.meta.url))
    const base=JSON.parse(bytes)
    assert.deepEqual([base.id,base.revision,base.scene.camera,!!base.scene.orbit],
      [id,revision,'orthographic',!fixture.fixed])
    assert(!base.scene.framing)
    summary.levels[id]=sha(bytes)
    for(const size of plan.viewports)for(const profile of [null,...plan.profiles]){
      const [width,height]=size,code=profile?.key??'legacy',prefix=[id,width,code].join('-')
      summary.checking=prefix
      const level=structuredClone(base)
      if(profile)Object.assign(level.scene,{camera:profile.type,framing:{profile:profile.profile,min,max}})
      const own=lens(level,size,true)
      const optics=profile?lens(level,size,true,{uniform:true}):own
      const count=snapshot(prefix,level,own,size,initial(level.scene))
      for(const [group,pose] of targets(level,code,width)){
        const key=prefix+'-'+group+'-'+Math.abs(pose.yaw)
        summary.checking=key
        const row=rows.get(key)
        assert(row,'missing '+key)
        rows.delete(key)
        const {shot,seen}=row
        assert.deepEqual([row.id,row.code,row.width,row.height,row.group],[id,code,width,height,group])
        assert.deepEqual([shot.objectId,shot.view,shot.matchCenter,shot.viewport],
          [null,'scene',!!profile,{width,height}])
        assert.deepEqual([seen.tick,seen.colliderCount],[0,count])
        const orbit=level.scene.orbit?pose:null
        angles(shot.angle??null,orbit)
        const spec=cameraSpec(optics,pose,size)
        const metrics=camera(seen.camera,spec,orbit)
        if(profile)close(seen.centerScale,optics.scale,optics.scale*limits.scaleRelative,'shared scale')
        const identity=JSON.stringify([prefix,pose.yaw,pose.pitch,pose.zoom])
        const raw=image(row.raw,key+'.png',width,height,identity+'/color')
        const overlay=image(row.overlay,key+'-overlay.png',width,height,identity+'/overlay')
        if(positions.has(identity)){
          // L02 starts at the minimum pitch. At 360 and 1280 the low view
          // therefore repeats main -45°, once for each of A, B, C.
          assert(id==='L02'&&group==='low'&&profile&&[360,1280].includes(width))
          const first=positions.get(identity)
          summary.rechecks.push({key,first:first.key,rawEqual:raw.rgb===first.raw.rgb,
            overlayEqual:overlay.rgb===first.overlay.rgb})
        }else positions.set(identity,{key,raw,overlay})
        summary.cases.push({key,id,code,group,pose,raw,overlay,...metrics})
      }
    }
  }
  delete summary.checking
  assert.equal(rows.size,0)
  const main=summary.cases.filter(r=>r.group==='main')
  assert.deepEqual(plan.levels.map(l=>main.filter(r=>r.id===l.id).length),[64,64,16])
  assert.deepEqual([summary.snapshots.length,positions.size,summary.rechecks.length],[48,186,6])
  assert.equal(summary.snapshots.filter(s=>s.implicitBase).length,16,'generated support coverage')
  summary.counts={main:main.length,limits:summary.cases.length-main.length,distinctPoses:positions.size,
    files:summary.cases.length*2,uniqueRGB:images.size}
  summary.maxErrors=Object.fromEntries(['eyeM','angleDeg','matrixRelative'].map(k=>[k,Math.max(...summary.cases.map(r=>r[k]))]))
  assert.equal(sha(read('results.json')),summary.source,'capture manifest changed')
}
try{
  verify()
  summary.status='verified'
  console.log('Scene proof',summary.counts,summary.maxErrors)
}catch(e){
  summary.errors.push(e.stack)
  console.error(summary.checking??'scene audit',e)
  process.exitCode=1
}finally{
  summary.finished=new Date().toISOString()
  writeFileSync(join(out,'results.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'})
}
