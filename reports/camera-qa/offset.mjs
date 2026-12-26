// Additional private camera cases. No live clock, predicted positions or retry selection.
// Same input times as experiments/ct-extra.mjs. These results never enter the CT/RT score.
import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {writeFileSync,readFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {run,sizes,store,point,hash} from './browser.mjs'
import {profiles} from '../../workshop/experiments/lens-comparison/cases.mjs'
const [build,destination,mode]=process.argv.slice(2)
assert(mode===undefined||mode==='--small')
const small=mode==='--small'
const left='fly-left',right='fly-right'
const matrix=[]
for(const code of ['A','B','C'])for(const touch of small?[true]:[false,true]){
  const [width,height]=small?[360,800]:sizes[+touch]
  for(const [seed,turn] of [[42,36],[43,20],[44,57]]){
    for(const [operation,tick,target] of [['straight',6,right],['before',turn-1,left],['after',turn+1,left]])
      matrix.push({code,width,height,touch,seed,operation,tick,target})
  }
  matrix.push({code,width,height,touch,seed:42,operation:'repeat',tick:0,target:left})
}
assert.equal(matrix.length,small?30:60)
const equal=assert.deepStrictEqual, f32=xy=>xy.map(Math.fround)

async function exercise(page,test,log){
  const {tick,seed,touch,target,code}=test
  const client=touch?await page.context().newCDPSession(page):undefined
  await page.waitForFunction(()=>window.ct&&window.observe(-2).ready)
  const read=()=>page.evaluate(()=>{
    const {draws,frames,input,seed,framing}=window.observe(-1,-1)
    return {state:window.ct.state(),seed,profile:framing.profile,draw:draws.at(-1),
      frame:frames.at(-1),event:input.at(-1),dialog:!!document.querySelector('dialog[open]')}
  })
  const start=await read()
  const {epoch}=start.state
  equal([start.seed,start.profile,start.state.tick,start.state.seq,start.state.received],[seed,profiles[code],0,0,0])
  async function send(state,units=state.units){
    const {tick,seq,received}=state
    const cmd={op:state.units===units?'barrier':'advance',epoch,seq:seq+1,tick,received,units}
    const after=await page.evaluate(cmd=>window.ct.send(cmd),cmd)
    log.commands.push({state,cmd,after})
    equal([after.epoch,after.seq,after.received],[epoch,cmd.seq,received])
    return after
  }
  async function dispatch(down,xy,state){
    if(touch)await client.send('Input.dispatchTouchEvent',{
      type:down?'touchStart':'touchEnd',touchPoints:down?[{id:1,x:xy[0],y:xy[1]}]:[]})
    else if(down){await page.mouse.move(...xy);await page.mouse.down()}
    else await page.mouse.up()
    await page.waitForFunction(n=>window.ct.state().received>n,state.received)
    const after=await read(),e=after.event
    log.receipts.push({down,xy,state,after})
    equal(after.state,{...state,received:state.received+1})
    equal([e.seq,e.type,e.tick,e.units,e.pointerType],[state.received+1,down?'pointerdown':'pointerup',
      state.tick,state.units,touch?'touch':'mouse'])
    equal(f32([e.x,e.y]),f32(xy))
    const next=await send(after.state)
    const ack=await read()
    equal(ack.state,next)
    equal([ack.draw.received,ack.draw.tick,ack.draw.units],[e.seq,e.tick,e.units])
    return {event:e,ack}
  }
  async function tap(id,expectedTick,reuse){
    const s=await read()
    equal([s.state.epoch,s.draw.seq,s.state.tick,s.draw.tick,s.draw.units,s.frame.tick],
      [epoch,s.state.draw,expectedTick,expectedTick,expectedTick*50,expectedTick])
    const xy=reuse??s.draw.screen[id].map((v,i)=>v+(touch&&i===0?4:0))
    log.samples.push({s,xy,id})
    if(!reuse){
      assert(s.draw.visible[id])
      const position=s.frame.objects.find(o=>o.id===id).position
      const px=point(s.draw.projection,position)
      assert(Math.hypot(...px.map((v,i)=>v-s.draw.screen[id][i]))<.001)
    }
    const {event:down,ack}=await dispatch(true,xy,s.state)
    equal(down.hitId,id)
    equal(down.ray.projection,s.draw.projection)
    if(!reuse){
      assert(down.visible)
      equal(f32(down.center),f32(s.draw.screen[id]))
      equal(f32([down.x,down.y]),f32([down.center[0]+(touch?4:0),down.center[1]]))
    }
    const {event:up,ack:end}=await dispatch(false,xy,ack.state)
    equal([up.pointerId,up.capturedId],[down.pointerId,id])
    return {xy,end}
  }
  if(tick)await send(start.state,tick*50)
  const first=await tap(target,tick)
  equal([first.end.draw.eliminated,first.end.frame.events],[1,0])
  // The click has already been delivered. Check the two observed incoming
  // displacements to distinguish a real corner from a renamed straight run.
  if(test.operation==='before'||test.operation==='after'){
    const p=await page.evaluate(([tick,id])=>window.observe(tick-2).frames
      .filter(f=>f.tick<=tick).map(f=>f.objects.find(o=>o.id===id).position),[tick,target])
    equal(p.length,3)
    const [a,b]=p.slice(1).map((row,i)=>row.map((v,j)=>v-p[i][j]))
    const cosine=a.reduce((sum,v,i)=>sum+v*b[i],0)/(Math.hypot(...a)*Math.hypot(...b))
    log.turnDegrees=Math.acos(Math.max(-1,Math.min(1,cosine)))*180/Math.PI
    assert(test.operation==='after'?log.turnDegrees>45:log.turnDegrees<1,'unexpected turn at '+tick)
  }
  if(test.operation==='repeat'){
    await send(first.end.state,50)
    const second=await tap(null,1,first.xy)
    await send(second.end.state,10*50)
    const end=await read()
    equal([end.state.received,end.draw.eliminated,end.frame.events,end.dialog],[4,1,0,false])
    return
  }
  await send(first.end.state,(tick+10)*50)
  const other=target===left?right:left
  const positions=await page.evaluate(([tick,other])=>window.observe(tick).frames.map(f=>
    f.objects.find(o=>o.id===other).position),[tick,other])
  log.maxSpeed=Math.max(...positions.slice(1).map((p,i)=>60*Math.hypot(...p.map((v,j)=>v-positions[i][j]))))
  assert(Math.abs(log.maxSpeed-5.1)<.001)
  const second=await tap(other,tick+10)
  equal([second.end.draw.eliminated,second.end.frame.events],[2,0])
  await send(second.end.state,(tick+11)*50)
  const win=await read()
  equal(win.frame.events,1)
  await send(win.state,(tick+32)*50)
  const end=await read()
  equal([end.state.received,end.state.finished,end.state.tick,end.frame.events,end.dialog],[4,true,tick+11,1,true])
}
await run(destination,async({dir,open,info})=>{
  store(dir,'plan.json',{matrix,build:resolve(build),index:hash(readFileSync(join(build,'index.html')))})
  for(const test of matrix){
    const key=[test.code,test.width,test.seed,test.operation].join('-')
    const row={...test,key,pass:false}
    info.cases.push(row)
    const {page,errors}=await open({id:'L03',build,...test})
    const log={test,commands:[],receipts:[],samples:[]}
    try{
      await exercise(page,test,log)
      equal(errors,[])
      row.pass=true
    }catch(e){
      row.failure=e.stack
      console.log(key,e.message.slice(0,200))
      await page.screenshot({path:join(dir,key+'.png')})
    }finally{
      const raw=await page.evaluate(()=>window.observe())
      const bytes=gzipSync(JSON.stringify({...log,errors,raw}))
      row.sha256=hash(bytes)
      writeFileSync(join(dir,key+'.json.gz'),bytes,{flag:'wx'})
      await page.close()
    }
    if(info.cases.filter(r=>!r.pass).length>=3)break
  }
  const passed=info.cases.filter(r=>r.pass).length
  console.log('new lenses controlled L03',passed,'/',matrix.length)
  equal(passed,matrix.length)
})
