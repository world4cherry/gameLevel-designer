// A real tap on a partly occluded book, followed by turning and playing the
// same table. Select the overlap in world space, never by a successful hit.
// All input goes through the browser. This is separate from CT and AC scores.
import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {run,point,sample,store} from './browser.mjs'
import {state,controls,perform,trace} from './actions.mjs'
import {profiles} from '../../workshop/experiments/lens-comparison/cases.mjs'

const [file,destination]=process.argv.slice(2)
const matrix=[]
for(const id of ['L01','L03'])for(const [code,next,dx] of [['A','B',0],['B','C',23],['C','A',51]]){
  for(const touch of [false,true]){
    const width=touch?390:1280,height=touch?844:720
    matrix.push({key:[id,code+next,width].join('-'),id,code,next,dx,width,height,touch,dpr:touch?2:1})
  }
}
assert.equal(new Set(matrix.map(r=>r.key)).size,12)
const distance=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]))

// A point within the front part of the blue book (L01@6). At 28 degrees
// the mug blocks this point, but the centre of the book can still be seen.
// For B and C the horizontal drag aims the finite eye towards the same line.
const marker=[-2.8,.13,1.21]
async function checkOcclusion(page,log,control,snap,shot){
  const {event,swipe,button}=control
  const {touch,dx,initial}=log
  async function rotate(x,y){
    const {top,height}=initial.projection
    const start=[12,top+height*(y<0?.72:.22)]
    await event('down',start)
    await swipe(start,[12+x,start[1]+y],8,180)
    await event('up')
  }
  async function probe(label,front){
    const before=await snap(label+'-before')
    const xy=point(before.projection,marker)
    await shot(label)
    await event('down',xy)
    await event('up')
    await page.waitForFunction(t=>window.observe(-2).tick>=t+3,before.tick)
    const after=await snap(label+'-after')
    const data=await page.evaluate(({tick,seq})=>{
      const z=window.observe(tick,-1,seq)
      return {input:z.input,frames:z.frames.map(f=>({tick:f.tick,events:f.events,actions:f.inputs,
        objects:f.objects.filter(o=>['mug','book-blue'].includes(o.id))
          .map(({id,position,dragging,locked})=>({id,position,dragging,locked}))}))}
    },{tick:before.tick,seq:before.last.seq})
    log.probes.push({label,xy,...data})
    const down=data.input.filter(e=>e.type==='pointerdown'),up=data.input.filter(e=>e.type==='pointerup')
    assert.equal(down.length,1)
    assert.equal(up.length,1)
    const [press]=down
    assert.equal(press.pointerType,touch?'touch':'mouse')
    assert.equal(press.gesture,'pending')
    assert.equal(press.hitId,front)
    assert.equal(up[0].capturedId,front)
    const hits=press.ray.hits
    const expected=front==='mug'?['mug','book-blue']:['book-blue']
    assert.deepEqual(hits.slice(0,expected.length).map(r=>r.id),expected)
    for(const [i,hit] of hits.slice(0,expected.length).entries()){
      assert(hit.distance>0&&(!i||hit.distance>hits[i-1].distance))
      assert(distance(point(before.projection,hit.point),xy)<=.5)
    }
    assert(data.frames.at(-1).tick>up[0].tick)
    for(const f of data.frames){
      assert.equal(f.events,0)
      assert.deepEqual(f.actions,[])
      assert.equal(f.objects.length,2)
      for(const o of f.objects){
        assert(!o.dragging&&!o.locked)
        assert(distance(o.position,before.pos[o.id])<=.001,o.id+' moved during tap')
      }
    }
    assert.deepEqual(after.orbit,before.orbit)
    assert(!after.show&&!after.grab)
    assert.match(after.status,/0\s*\/\s*6/)
  }
  await rotate(dx,-125)
  const low=await snap('low')
  assert(Math.abs(low.orbit.pitch-28)<=.001&&Math.abs(low.orbit.yaw+.32*dx)<=.5)
  await probe('blocked','mug')
  await button('[data-yaw="0"]')
  await rotate(0,(initial.orbit.pitch-28)/.24)
  const upright=await snap('upright')
  assert(Math.abs(upright.orbit.pitch-initial.orbit.pitch)<=.25)
  assert.equal(upright.orbit.yaw,0)
  await probe('exposed','book-blue')
}

async function progress(page,log,control,snap,shot){
  const {id,code,next}=log
  const desk=id==='L01',first=desk?'pen-gold':'fly-left'
  const steps=sample(id,'solution').steps
  const index=steps.findIndex(s=>s.target===first)
  assert(index>=0)
  // Place the crayon first so the swap happens at exactly 1/6, without
  // waiting for the three books to form a row. Do not omit any authored move.
  const start=desk?index:0,end=desk?index+3:index+1
  log.first=steps.slice(start,end)
  log.rest=[...steps.slice(0,start),...steps.slice(end)]
  assert.equal(log.first.at(-1).type,desk?'up':'click')
  await perform(page,{...log,steps:log.first},control)
  const completed=async label=>{
    const z=await snap(label)
    const frame=await page.evaluate(()=>window.observe(-2).frames[0])
    const target=frame.objects.find(o=>o.id===first)
    log.progress.push({label,frame})
    assert(!z.show&&!z.grab&&!z.paused&&!frame.events)
    assert.match(z.status,desk?/1\s*\/\s*6/:/1\s*\/\s*2/)
    if(desk){
      assert(target.locked&&!target.dragging)
      assert(distance(target.position,[2.5,1.15,-2])<=.06)
    }else{
      assert(!target.alive&&frame.objects.find(o=>o.id==='fly-right').alive)
      assert.equal(z.orbit,null)
    }
    await shot(label)
    return z
  }
  const before=await completed('progress')
  assert.equal(before.framing.profile,profiles[code])
  await control.button('[data-lens="'+next+'"]')
  const after=await completed('changed')
  assert.equal(after.framing.profile,profiles[next])
  assert(after.tick>before.tick&&after.framing.uniform)
  assert.deepEqual(after.orbit,before.orbit)
  assert.notDeepEqual(after.projection.matrix,before.projection.matrix)
  await perform(page,{...log,steps:log.rest},control)
  await page.waitForSelector('dialog[open]',{timeout:5400})
  log.message=await page.locator('dialog[open]').textContent()
  assert(log.message.includes('挑战成功')&&log.message.includes(sample(id).onWin[0].message))
  const endState=await snap('won')
  assert.equal(endState.framing.profile,profiles[next])
  assert.deepEqual(endState.orbit,after.orbit)
  log.outcome=await page.evaluate(()=>{
    const {frames,raw}=window.observe(0,-1)
    return {id:raw.id,revision:raw.revision,steps:frames.map(f=>f.tick),
      actions:frames.flatMap(f=>f.inputs),events:frames.reduce((n,f)=>n+f.events,0)}
  })
  const outcome=log.outcome
  assert.equal(outcome.id,id)
  assert.equal(outcome.revision,6)
  assert.equal(outcome.events,1)
  assert(outcome.steps.length>1&&outcome.steps.every((t,i)=>t===i))
  const ids=outcome.actions.filter(a=>a.type===(desk?'grab':'eliminate')).map(a=>a.id)
  assert.deepEqual(ids,[...log.first,...log.rest].filter(s=>s.target).map(s=>s.target))
  await shot('won')
}

await run(destination,async({open,dir,info})=>{
  store(dir,'matrix.json',matrix)
  for(const row of matrix){
    const {id,key,code,touch}=row
    const {page,errors}=await open({...row,file:resolve(file)})
    const log={...row,inputs:[],actions:[],errors,states:[],probes:[],progress:[]}
    const control=await controls(page,touch,log.inputs)
    const shot=tag=>page.screenshot({path:join(dir,key+'-'+tag+'.png')})
    const snap=async label=>{
      await page.waitForTimeout(125)
      const z=await state(page)
      log.states.push({label,z})
      assert(z.viewReady&&z.framing.uniform)
      assert.equal(z.raw,id)
      if(log.initial)assert.equal(z.readyAt,log.initial.readyAt)
      return z
    }
    try{
      log.initial=await snap('initial')
      assert.equal(log.initial.framing.profile,profiles[code])
      if(id==='L01')await checkOcclusion(page,log,control,snap,shot)
      await progress(page,log,control,snap,shot)
      assert.deepEqual(errors,[])
      log.pass=true
    }catch(e){
      log.failure=e.stack
      console.log(key,e.message.slice(0,320))
      await shot('failed')
    }finally{
      await trace(page,join(dir,key+'.json.gz'))
      store(dir,key+'.json',log)
      info.cases.push({key,pass:!!log.pass,error:log.failure,errors})
      await page.close()
    }
    console.log(key,log.pass?'PASS':'FAIL')
  }
  assert.equal(info.cases.length,12)
  assert(info.cases.every(c=>c.pass))
})
