// Rephotograph the legacy configuration with the real, sealed pre-change player.
// Usage from workshop: node --import tsx ../reports/camera-qa/legacy-scenes.mjs BASE_ROOT SCENES NEW_OUTPUT
import assert from 'node:assert/strict'
import {readFileSync,realpathSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'
import {hash,run,store} from './browser.mjs'
import {plan,registration,cameraSpec,corners,initial,lens} from './geometry.mjs'

const [root,shots,output]=process.argv.slice(2)
assert(root&&shots&&output,'BASE_ROOT SCENES NEW_OUTPUT')
const base=realpathSync(root),scenes=realpathSync(shots),work=join(base,'workshop')
const current=realpathSync(fileURLToPath(new URL('../../',import.meta.url)))
const build=join(work,'dist-test')
assert.notEqual(realpathSync(build),realpathSync(join(current,'workshop/dist-test')))
const read=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''))
const digest=p=>hash(readFileSync(p))
const receipt=resolve(base,'../candidate.json'),result=join(scenes,'results.json')
const data=read(result),legacy=data.cases.filter(r=>r.code==='legacy')
const T=plan.thresholds
assert.deepEqual(data.errors,[])
assert.equal(legacy.length,36)
assert.equal(new Set(legacy.map(r=>r.key)).size,36)
const byKey=new Map(legacy.map(r=>[r.key,r]))
function identity(){
  const pinned=read(receipt)
  assert.equal(pinned.commit,plan.base)
  assert.equal(pinned.dirty,false)
  const old=Object.fromEntries(Object.entries(pinned.files).filter(([k])=>k.startsWith('dist-test/')))
  assert(old['dist-test/index.html']&&Object.keys(old).some(k=>k.endsWith('.js')))
  for(const [file,sha] of Object.entries(old))assert.equal(digest(join(work,file)),sha,file)
  const shared={}
  for(const {id} of plan.levels){
    const path='production/levels/'+id+'/6/'
    const files=[path+'level.json',path+'art.json']
    for(const {sha256} of read(join(base,path+'art.json')).assets){
      const model='production/models/'+sha256+'.glb'
      assert.equal(digest(join(base,model)),sha256,model)
      files.push(model)
    }
    for(const p of files){
      shared[p]=digest(join(base,p))
      assert.equal(digest(join(current,p)),shared[p],p)
    }
  }
  return {registration,base:plan.base,candidate:digest(receipt),scenes:digest(result),old,shared}
}
const startIdentity=identity()
const state=page=>page.evaluate(()=>{
  const {raw,seed,tick,frames,visuals,projection,orbit,gesture}=window.observe(-2)
  return JSON.parse(JSON.stringify({raw,seed,tick,frames,visuals,projection,orbit,gesture}))
})
function comparable({raw,seed,tick,frames,visuals,projection,orbit,gesture}){
  // The monotonic clock has a different origin in each independent document.
  assert.equal(frames.length,1)
  const {time,...first}=frames[0]
  assert(Number.isFinite(time))
  return {raw,seed,tick,first,visuals,projection,orbit,gesture}
}
function witnesses(frame,region){
  const points=[...corners(region)]
  for(const o of frame.objects){
    points.push(o.position)
    for(const c of o.colliders.filter(c=>c.enabled&&c.present)){
      const [x,y,z,w]=c.orientation
      const add=([a,b,d])=>{
        const s=y*d-z*b,t=z*a-x*d,u=x*b-y*a
        const q=[a+2*(w*s+y*u-z*t),b+2*(w*t+z*s-x*u),d+2*(w*u+x*t-y*s)]
        points.push(q.map((v,i)=>v+c.position[i]))
      }
      points.push(c.position)
      if(c.shape==='box')corners({min:c.size.map(v=>-v/2),max:c.size.map(v=>v/2)}).forEach(add)
      else for(let k=0;k<32;k++){
        const a=Math.PI*k/16,p=Math.sin(a)*c.size[0]/2,q=Math.cos(a)
        if(c.shape==='cylinder'){
          for(const s of [-1,1])add([p,s*c.size[1]/2,q*c.size[2]/2])
        }else{
          assert.equal(c.shape,'ball')
          const r=q*c.size[0]/2
          add([p,r,0]);add([p,0,r]);add([0,r,p])
        }
      }
    }
  }
  return points
}
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
function geometry(cameras,spec,points,fixed){
  const {pose,viewport:[width,height]}=spec
  let maxRelative=0,maxEyeM=0,maxEndpointPx=0,maxReferencePx=0,outside=0
  for(const c of cameras){
    assert.equal(c.type,'orthographic')
    assert.deepEqual([c.near,c.far,c.zoom],[spec.near,spec.far,pose.zoom])
    if(fixed)assert.equal(c.orbit,null)
    else for(const k of ['yaw','pitch','zoom'])assert(Math.abs(c.orbit[k]-pose[k])<=T.angleDeg,k)
    assert.equal(c.position.length,3)
    maxEyeM=Math.max(maxEyeM,distance(c.position,spec.eye))
    assert.equal(c.matrix.length,16)
    for(let i=0;i<16;i++){
      const m=spec.matrix,r=i%4,scale=Math.hypot(m[r],m[r+4],m[r+8])
      maxRelative=Math.max(maxRelative,Math.abs(c.matrix[i]-m[i])/Math.max(1e-8,scale,Math.abs(m[i])))
    }
  }
  for(const p of points){
    const reference=spec.project(p)
    if(!reference.inside)outside++
    const [a,b]=cameras.map(({matrix:m})=>{
      const row=i=>m[i]*p[0]+m[i+4]*p[1]+m[i+8]*p[2]+m[i+12]
      const w=row(3)
      assert(w>0&&Math.abs(row(2))<=w)
      return [(1+row(0)/w)*width/2,(1-row(1)/w)*height/2]
    })
    maxEndpointPx=Math.max(maxEndpointPx,distance(a,b))
    maxReferencePx=Math.max(maxReferencePx,distance(a,reference.screen),distance(b,reference.screen))
  }
  const pass=maxRelative<=T.matrixRelative&&maxEyeM<=T.eyeM&&
    maxEndpointPx<=T.endpointPx&&maxReferencePx<=T.endpointPx
  return {pass,maxRelative,maxEyeM,maxEndpointPx,maxReferencePx,points:points.length,outside}
}
// No re-encoding. When bytes differ decode both originals and localize every changed pixel.
// Overlay-only changes are not reported as raw image changes or camera drift.
async function compare(page,dir,key,suffix,target,{width,height}){
  const path=key+suffix+'.png'
  assert.equal(target.path,path)
  const ref=readFileSync(join(scenes,path))
  assert.equal(hash(ref),target.sha256)
  assert.equal(ref.length,target.bytes)
  const png=await page.screenshot({path:join(dir,path)})
  for(const s of [ref,png])assert.deepEqual([s.readUInt32BE(16),s.readUInt32BE(20)],[width,height])
  const sameBytes=png.equals(ref)
  const delta=sameBytes?{changed:0}:await page.evaluate(async strings=>{
    const [a,b]=await Promise.all(strings.map(async encoded=>{
      const bytes=Uint8Array.from(atob(encoded),v=>v.charCodeAt(0))
      const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}))
      const {width:w,height:h}=bitmap
      const ctx=new OffscreenCanvas(w,h).getContext('2d')
      ctx.drawImage(bitmap,0,0)
      bitmap.close()
      return ctx.getImageData(0,0,w,h)
    }))
    let changed=0,max=0,x0=a.width,y0=a.height,x1=-1,y1=-1,first
    for(let i=0;i<a.data.length;i+=4){
      let d=0
      for(let j=0;j<4;j++)d=Math.max(d,Math.abs(a.data[i+j]-b.data[i+j]))
      if(!d)continue
      changed++
      const x=(i/4)%a.width,y=Math.floor(i/4/a.width)
      first??={x,y,base:Array.from(a.data.slice(i,i+4)),candidate:Array.from(b.data.slice(i,i+4))}
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);max=Math.max(max,d)
    }
    return {changed,max,first,bounds:changed?[x0,y0,x1,y1]:null}
  },[png,ref].map(bytes=>bytes.toString('base64')))
  return {path,sha256:hash(png),bytes:png.length,candidate:target.sha256,sameBytes,...delta}
}
await run(output,async({dir,info,open})=>{
  info.identity=startIdentity
  assert.equal(info.browser,data.browser)
  for(const region of plan.levels)for(const size of plan.viewports){
    const {id}=region,[width,height]=size
    const name=[id,width,'legacy'].join('-')
    const level=read(join(base,'production/levels',id,'6','level.json'))
    assert(!level.scene.framing)
    const angles=region.fixed?[0]:[0,-45,-90,-180]
    const {page,errors}=await open({id,width,height,code:'legacy',build,visual:true})
    try{
      await page.evaluate(()=>{document.querySelector('main').style.transition='none'})
      assert(await page.evaluate(()=>devicePixelRatio===1&&document.body.classList.contains('collection')))
      const start=await state(page)
      store(dir,name+'-before.json',start)
      assert.deepEqual([start.raw.id,start.raw.revision,start.seed,start.tick],[id,6,level.seed,0])
      const before=read(join(scenes,name+'-before.json')),after=read(join(scenes,name+'-after.json'))
      assert.deepEqual(comparable(start),comparable(before),name+' state')
      assert.deepEqual(comparable(after),comparable(before),name+' candidate state')
      const objects=start.frames[0].objects
      const colliders=objects.filter(o=>o.enabled&&o.alive)
        .flatMap(o=>o.colliders.filter(c=>c.enabled&&c.present))
      assert(objects.length&&colliders.length)
      const points=witnesses(start.frames[0],region)
      for(const yaw of angles){
        const key=name+'-main-'+Math.abs(yaw)
        const row=byKey.get(key)
        assert(row&&row.group==='main'&&row.id===id&&row.width===width&&row.height===height,key)
        const {shot}=row,pose={...initial(level.scene),yaw}
        assert.deepEqual(shot.viewport,{width,height})
        assert.deepEqual([shot.objectId,shot.view,shot.matchCenter],[null,'scene',false])
        if(region.fixed)assert.equal(shot.angle,undefined)
        else for(const k of ['yaw','pitch','zoom'])assert(Math.abs(shot.angle[k]-pose[k])<=T.angleDeg,k)
        const seen=await page.evaluate(s=>window.captureVisual(s),shot)
        const raw=await compare(page,dir,key,'',row.raw,shot.viewport)
        await page.evaluate(()=>{document.querySelector('#visual-overlay').hidden=false})
        const overlay=await compare(page,dir,key,'-overlay',row.overlay,shot.viewport)
        assert.notEqual(raw.sha256,overlay.sha256)
        assert.notEqual(raw.candidate,overlay.candidate)
        for(const c of [seen,row.seen]){
          assert.equal(c.tick,0)
          assert.equal(c.colliderCount,colliders.length)
        }
        const expected=cameraSpec(lens(level,size,true),pose,size)
        const audit=geometry([seen.camera,row.seen.camera],expected,points,!!region.fixed)
        const pass=audit.pass&&!raw.changed&&!overlay.changed
        info.cases.push({key,pass,shot,seen,objects:objects.length,audit,raw,overlay})
        console.log(key,'geometry',audit.pass,'pixels changed',raw.changed,'overlay',overlay.changed)
      }
      await page.evaluate(()=>window.captureVisual(null))
      const end=await state(page)
      store(dir,name+'-after.json',end)
      assert.deepEqual(end,start,name+' old state')
      assert.deepEqual(errors,[])
    }finally{await page.close()}
  }
  assert.deepEqual(identity(),startIdentity)
  const rows=info.cases
  info.totals={count:rows.length,objects:rows.reduce((s,r)=>s+r.objects,0),
    points:rows.reduce((s,r)=>s+r.audit.points,0),
    maxEndpointPx:Math.max(...rows.map(r=>r.audit.maxEndpointPx)),
    maxReferencePx:Math.max(...rows.map(r=>r.audit.maxReferencePx)),
    geometry:rows.filter(r=>r.audit.pass).length,
    raw:rows.filter(r=>!r.raw.changed).length,overlay:rows.filter(r=>!r.overlay.changed).length,
    overlayOnly:rows.filter(r=>!r.raw.changed&&r.overlay.changed).map(r=>r.key),
    passed:rows.filter(r=>r.pass).length}
  console.log(info.totals)
  assert.equal(info.totals.count,36)
  assert.equal(info.totals.passed,36,'compare the delta regions and geometry in results.json')
},work)
