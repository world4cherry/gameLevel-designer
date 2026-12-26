// 360 CSS px. Check actual touch delivery against projected mesh triangles.
// These are discrete samples, never a claim about a continuous 44 px target.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {run,point,store,sample,hash} from './browser.mjs'
import {controls,state,perform,trace} from './actions.mjs'
import {profiles} from '../../workshop/experiments/lens-comparison/cases.mjs'
import {checkRadius} from './scene-lens.mjs'

const [file,destination]=process.argv.slice(2)
const matrix=[]
for(const id of ['L01','L02'])for(const code of ['A','B','C']){
  const desk=id==='L01'
  matrix.push({key:id+'-'+code+'-360',id,code,width:360,height:800,touch:true,dpr:2,
    counts:desk?{inside:6,offset:8,gap:2}:{inside:7,offset:12,gap:2},
    views:[['side',-90,desk?50.19442890773482:68,1],['low',-90,desk?28:68,.75],['adjusted',0,80,1.4]]})
}
const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
const middle=(a,b)=>a.map((x,i)=>(x+b[i])/2)
const add=(a,b)=>a.map((x,i)=>x+b[i])
function rotate([a,b,c],[x,y,z,w]){
  const i=2*(y*c-z*b),j=2*(z*a-x*c),k=2*(x*b-y*a)
  return [a+w*i+y*k-z*j,b+w*j+z*i-x*k,c+w*k+x*j-y*i]
}

// Decode the actual rigid meshes of every movable object and its tabletop.
// These samples lie away from static decorations. An unexpected foreground
// owner must fail, even if it also appeared in the player's own ray trace.
function meshes(id){
  const art=sample(id,'art'),support=id==='L01'?'desktop':'ground'
  const ids=sample(id).objects.filter(o=>o.behaviors?.some(b=>b.type==='drag')).map(o=>o.id)
  return [...ids,support].map(name=>{
    const placement=art.placements.filter(p=>p.bind===name)
    assert.equal(placement.length,1)
    const [p]=placement
    assert.equal(p.pivot,'center')
    const sha=art.assets.find(a=>a.id===p.asset).sha256
    const buf=readFileSync(new URL('../../production/models/'+sha+'.glb',import.meta.url))
    assert.equal(hash(buf),sha)
    const end=20+buf.readUInt32LE(12),data=JSON.parse(buf.subarray(20,end).toString())
    assert.equal(data.nodes.length,1)
    assert.equal(data.nodes[0].mesh,0)
    for(const key of ['matrix','rotation','scale','translation','children','skin'])assert(!(key in data.nodes[0]))
    function values(index,xyz){
      const a=data.accessors[index],v=data.bufferViews[a.bufferView]
      assert.equal(a.componentType,xyz?5126:5125)
      assert.equal(a.type,xyz?'VEC3':'SCALAR')
      assert(!a.sparse&&v.buffer===0)
      const first=end+8+(v.byteOffset??0)+(a.byteOffset??0),stride=v.byteStride??(xyz?12:4)
      return Array.from({length:a.count},(_,i)=>{
        const offset=first+i*stride
        return xyz?[0,4,8].map(d=>buf.readFloatLE(offset+d)):buf.readUInt32LE(offset)
      })
    }
    const parts=data.meshes[0].primitives.map(g=>{
      assert.equal(g.mode??4,4)
      const mat=data.materials[g.material]
      assert.equal(mat.alphaMode??'OPAQUE','OPAQUE')
      return {vertices:values(g.attributes.POSITION,true),indices:values(g.indices,false),both:!!mat.doubleSided}
    })
    const vertices=parts.flatMap(g=>g.vertices)
    const axes=[0,1,2].map(i=>vertices.map(v=>v[i]))
    const center=axes.map(a=>(Math.max(...a)+Math.min(...a))/2)
    const size=p.extent/Math.max(...axes.map(a=>Math.max(...a)-Math.min(...a)))
    const yaw=p.yaw*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw)
    for(const part of parts)part.vertices=part.vertices.map(v=>{
      const [x,y,z]=v.map((n,i)=>(n-center[i])*size*(p.stretch?.[i]??1))
      return add(p.position,[c*x+s*z,y,-s*x+c*z])
    })
    return {name,sha,parts}
  })
}

const area=([a,b],[x,y],[u,v])=>(x-a)*(v-b)-(y-b)*(u-a)
// Barycentric Z in screen space, using the recorded draw and rigid poses.
// No product picker or collider enlargement is used in this independent check.
function surfaces(models,poses,projection){
  const m=projection.matrix
  const projected=models.map(({name,parts})=>{
    const {position,orientation}=poses[name]
    const triangles=[]
    for(const {vertices,indices,both} of parts){
      const screen=vertices.map(v=>{
        const world=add(position,rotate(v,orientation)),[x,y,z]=world
        const axis=i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]
        return [...point(projection,world),axis(2)/axis(3)]
      })
      for(let i=0;i<indices.length;i+=3){
        const a=screen[indices[i]],b=screen[indices[i+1]],c=screen[indices[i+2]],d=area(a,b,c)
        if(Math.abs(d)>1e-10&&(both||d<0))triangles.push({a,b,c,d})
      }
    }
    return {name,triangles}
  })
  return xy=>{
    const hits=[]
    for(const {name,triangles} of projected){
      let depth=Infinity
      for(const {a,b,c,d} of triangles){
        const u=area(b,c,xy)/d,v=area(c,a,xy)/d,w=1-u-v
        if(Math.min(u,v,w)>=-1e-9)depth=Math.min(depth,u*a[2]+v*b[2]+w*c[2])
      }
      if(Number.isFinite(depth))hits.push({name,depth})
    }
    return hits.sort((a,b)=>a.depth-b.depth)
  }
}

function targets(desk,poses,projection){
  const list=[]
  const pin=(name,local)=>add(poses[name].position,rotate(local,poses[name].orientation))
  const at=world=>point(projection,world)
  const strict=(label,target,world)=>list.push({kind:'inside',label,target,world,xy:at(world)})
  const gap=(label,world)=>list.push({kind:'gap',label,world,xy:at(world)})
  const offsets=(target,xy,axis,label)=>{
    for(const delta of [-4,4])list.push({kind:'offset',target,delta,label,origin:xy,
      xy:xy.map((x,k)=>x+delta*axis[k]/Math.hypot(...axis))})
  }
  const center=target=>{
    const p=poses[target].position
    strict('center',target,p)
    offsets(target,at(p),[1,0],'horizontal')
    offsets(target,at(p),[0,1],'vertical')
  }
  if(desk){
    for(const target of ['pen-gold','pen-plum']){
      center(target)
      for(const t of [-.53,.53])strict('shaft '+t,target,pin(target,[0,t,0]))
    }
    for(const t of [0,.7])gap('between crayons '+t,middle(...['pen-gold','pen-plum'].map(k=>pin(k,[0,t,0]))))
  }else{
    center('rock')
    for(const t of [-.91,.91])strict('yellow end '+t,'rock',pin('rock',[0,0,t]))
    // Two perpendicular seams. At oblique angles one side can hide the gap.
    for(const [a,b,mid,k] of [['shunt-d','shunt-e',[1.66,.285,2.46],0],
        ['shunt-b','shunt-d',[.8,.285,1.845],2]]){
      const label=a+'/'+b
      gap(label,mid)
      for(const [target,sign] of [[a,-1],[b,1]]){
        const world=mid.slice()
        world[k]+=.20*sign
        world[1]=.395
        strict(label,target,world)
        const xy=at(world),origin=at([mid[0],world[1],mid[2]])
        offsets(target,xy,xy.map((v,i)=>v-origin[i]),label)
      }
    }
  }
  return list
}

async function probes(page,log,control,models,shot,label,start){
  const desk=log.id==='L01',support=desk?'desktop':'ground'
  const poses=await page.evaluate(()=>Object.fromEntries(window.observe(-2).frames[0].objects
    .map(({id,position,orientation})=>[id,{position,orientation}])))
  const expected=surfaces(models,poses,start.projection)
  const samples=targets(desk,poses,start.projection)
  const row={label,start,poses,samples}
  log.viewsTaken.push(row)
  for(const [kind,n] of Object.entries(log.counts))assert.equal(samples.filter(s=>s.kind===kind).length,n)
  await shot(label)
  for(const {xy} of samples){
    await control.event('down',xy)
    await control.event('up')
  }
  await page.waitForFunction(()=>{const z=window.observe(-2);return z.tick>z.input.at(-1)?.tick+1})
  row.end=await state(page)
  const {input,actions,events}=await page.evaluate(({tick,seq})=>{
    const z=window.observe(tick,-1,seq)
    return {input:z.input,actions:z.frames.flatMap(f=>f.inputs),events:z.frames.reduce((n,f)=>n+f.events,0)}
  },{tick:start.tick,seq:start.last?.seq??0})
  row.input=input
  row.actions=actions
  const presses=input.filter(r=>r.type==='pointerdown'),ups=input.filter(r=>r.type==='pointerup')
  assert.equal(presses.length,samples.length)
  assert.equal(ups.length,samples.length)
  assert(!input.some(e=>e.type==='pointercancel'))
  const physical=[]
  for(const [index,s] of samples.entries()){
    const down=presses[index],up=ups[index],received=[down.x,down.y]
    const hits=expected(received),first=hits[0]?.name
    const picked=down.hitId
    Object.assign(s,{received,hits,picked,seq:down.seq,release:up.seq})
    assert(down.seq<up.seq&&(!index||ups[index-1].seq<down.seq))
    assert.equal(down.pointerType,'touch')
    assert(up.time>=down.time&&up.time-down.time<500)
    assert.equal(down.pointerId,up.pointerId)
    assert(dist(received,s.xy)<.001)
    assert.deepEqual(down.ray.projection,start.projection)
    assert(first&&picked===first,'mesh mismatch '+JSON.stringify(s))
    assert.equal(down.ray.hits[0]?.id,first)
    assert(dist(point(start.projection,down.ray.hits[0].point),received)<=.5)
    const object=first!==support
    assert.equal(down.gesture,object?(desk?'pending':'drag'):'camera')
    assert.equal(up.capturedId,object?first:null)
    assert.equal(up.hitId,first)
    if(!desk&&object)physical.push({type:'grab',id:first},{type:'release',id:first})
    if(s.kind==='inside')assert.equal(first,s.target,'inside '+JSON.stringify(s))
    s.result=s.kind==='gap'?(object?'gap-covered':'gap-open'):
      first===s.target?'target':object?'adjacent':'outside'
  }
  assert(samples.some(s=>s.result==='gap-open'),'no real gap examined')
  assert.deepEqual(actions,physical)
  assert.equal(events,0)
  const end=row.end
  assert(!end.show&&!end.grab&&end.viewReady&&end.readyAt===start.readyAt)
  assert.deepEqual(end.orbit,start.orbit)
  assert.match(end.status,desk?/0\s*\/\s*6/:/0\s*\/\s*3.+0 步/)
  for(const k in poses)assert(dist(poses[k].position,end.pos[k])<.01,k+' moved on tap')
}

async function adjust(page,control,top,phase,lowPitch){
  const {button,event,swipe,send}=control
  if(phase==='side')return button('[data-yaw="-90"]')
  const low=phase==='low'
  if(!low){
    await button('[data-yaw="0"]')
    await page.waitForFunction(()=>window.observe(-2).viewReady)
  }
  const y=top+(low?260:56),from=[12,y]
  await event('down',from)
  await swipe(from,[12,y+(low?-125:(80-lowPitch)/.24)],10,190)
  await event('up')
  await page.waitForFunction(()=>window.observe(-2).viewReady)
  // The second finger moves on a blank part of the canvas. Shrink past
  // the lower limit, then enlarge from .75 by a ratio of 140/75.
  const p=[45,top+20],q=[45+(low?130:75),top+20],r=[45+(low?70:140),top+20]
  await send('Start',[p])
  await send('Start',[p,q])
  await send('Move',[p,r])
  await send('End',[])
}

async function useAdjustedView(page,log,control,shot){
  const desk=log.id==='L01',solution=sample(log.id,'solution').steps
  const steps=desk?['pen-gold','pen-plum'].flatMap(target=>{
    const i=solution.findIndex(s=>s.type==='down'&&s.target===target)
    assert(i>=0)
    return solution.slice(i,i+3)
  }):[{type:'down',target:'rock',durationMs:0},
      {type:'move',world:[3.28,.285,-1.845],durationMs:310},{type:'up'}]
  log.steps=steps
  await perform(page,log,control)
  await page.waitForTimeout(250)
  const moved=log.moved=await state(page)
  const frame=log.frame=await page.evaluate(()=>window.observe(-2).frames[0])
  assert.equal(moved.readyAt,log.initial.readyAt)
  assert.deepEqual(moved.orbit,log.viewsTaken.at(-1).end.orbit)
  assert(!moved.grab&&!moved.show&&!frame.events)
  await shot('moved')
  if(desk){
    assert.match(moved.status,/2\s*\/\s*6/)
    for(const [id,x] of [['pen-gold',2.5],['pen-plum',3]]){
      const pen=frame.objects.find(o=>o.id===id)
      assert(pen.locked&&!pen.dragging&&dist(pen.position,[x,1.15,-2])<=.06)
    }
  }else{
    assert.match(moved.status,/1\s*\/\s*3.+1 步/)
    assert.equal(frame.inZone,2)
    assert(dist(moved.pos.rock,[3.28,.285,-1.845])<=.01)
    await control.button('#undo-rail')
    await page.waitForTimeout(200)
    const undone=log.undone=await state(page)
    assert.equal(undone.readyAt,moved.readyAt)
    assert.match(undone.status,/0\s*\/\s*3.+0 步/)
    assert(dist(undone.pos.rock,log.initial.pos.rock)<=.01)
    await shot('undone')
  }
}

await run(destination,async({open,dir,info})=>{
  store(dir,'matrix.json',matrix)
  for(const row of matrix){
    const {id,key,code}=row,models=meshes(id)
    const {page,errors}=await open({...row,file:resolve(file)})
    const log={...row,inputs:[],actions:[],errors,viewsTaken:[],meshes:models.map(({name,sha})=>({name,sha}))}
    const control=await controls(page,true,log.inputs)
    const shot=tag=>page.screenshot({path:join(dir,key+'-'+tag+'.png')})
    try{
      await page.waitForTimeout(450)
      const initial=log.initial=await state(page)
      for(const [label,yaw,pitch,zoom] of row.views){
        await adjust(page,control,initial.projection.top,label,row.views[1][2])
        await page.waitForTimeout(200)
        const z=await state(page)
        assert.equal(z.raw,id)
        assert(z.viewReady&&z.framing.uniform&&z.framing.pixelRatio===2)
        assert.equal(z.framing.profile,profiles[code])
        checkRadius(id,code,z.framing.eye)
        assert.equal(z.readyAt,initial.readyAt)
        assert.equal(z.orbit.yaw,yaw)
        assert(Math.abs(z.orbit.pitch-pitch)<.25&&Math.abs(z.orbit.zoom-zoom)<.001,JSON.stringify(z.orbit))
        await probes(page,log,control,models,shot,label,z)
      }
      await useAdjustedView(page,log,control,shot)
      assert.deepEqual(errors,[])
      log.pass=true
    }catch(e){
      log.failure=e.stack
      console.log(key,e.message.slice(0,480))
      await shot('failed')
    }finally{
      await trace(page,join(dir,key+'.json.gz'))
      store(dir,key+'.json',log)
      const samples=log.viewsTaken.flatMap(v=>v.samples)
      const counts=Object.fromEntries(['target','adjacent','outside','gap-open','gap-covered']
        .map(result=>[result,samples.filter(s=>s.result===result).length]))
      info.cases.push({key,pass:!!log.pass,probes:samples.length,counts,errors,error:log.failure})
      console.log(key,log.pass?'PASS':'FAIL',counts)
      await page.close()
    }
  }
  assert.equal(info.cases.length,6)
  assert(info.cases.every(c=>c.pass))
  assert.equal(info.cases.reduce((n,r)=>n+r.probes,0),333)
})
