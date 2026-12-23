// Additional screen fixtures only, outside the scored matrix. No level writes or engine hooks.
// Run from workshop with node experiments/ct-extra.mjs evidence/controlled-...
import {chromium} from 'playwright'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {preview,browserReady} from '../tools/serve.mjs'

const build=process.argv[2]
assert(build,'Pass the private controlled build directory')
mkdirSync('evidence',{recursive:true})
const out=mkdtempSync('evidence/ct-extra-')
console.log(out)
const save=(name,data)=>writeFileSync(join(out,name+'.json'),JSON.stringify(data),{flag:'wx'})
const equal=assert.deepStrictEqual
const left='fly-left',right='fly-right',book='book-red'
const obj=(snap,id)=>snap.frame.objects.find(o=>o.id===id)
const f32=point=>point.map(Math.fround)
const distance=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]))
function project([x,y,z],{matrix:m,width,height,left,top}){
  const row=i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]
  return [left+width*(1+row(0)/row(3))/2,top+height*(1-row(1)/row(3))/2]
}

const jobs=[]
function add(id,level,seed,run){jobs.push({id,level,seed,run})}
add('clock','L03',42,async t=>{
  const begin=await t.read()
  equal([begin.state.tick,begin.state.units,begin.state.draw],[0,0,3])
  for(let i=0;i<3;i++)await t.command('barrier')
  const initial=await t.read()
  equal([initial.state.tick,initial.state.draw],[0,6])
  const next=t.request('advance',50)
  for(const change of [{units:-1},{units:0},{units:7.25},{seq:0},{seq:50},{tick:1},
    {received:1},{op:'hit'},{op:'setState'},{position:[1,0,1]},{epoch:'stale'}])
    await t.reject({...next,...change},'CT_'+('units'in change?'TIME':'COMMAND'))
  await t.go(50)
  await t.reject(next,'CT_COMMAND')
  for(const target of [3000,30000,180000]){
    await t.go(target)
    const s=await t.read()
    equal([s.state.tick,s.state.units],[target/50,target])
  }
  await t.archive('clock')
  const old=t.request('advance',180050)
  await t.restart()
  await t.reject({...t.request('advance',50),epoch:old.epoch},'CT_COMMAND')
  const reset=await t.read()
  equal(reset.frame.objects,begin.frame.objects)
  equal(reset.frame.randomState,begin.frame.randomState)
  await t.go(50)
  const first=await t.read()
  for(const id of [left,right])assert(distance(obj(first,id).position,obj(reset,id).position)>0)
  await t.ui('#pause')
  const frozen=await t.read()
  assert(frozen.paused&&frozen.dialog)
  const start=performance.now()
  await delay(2010)
  await t.reject(t.request('advance',100),'CT_TIME')
  equal((await t.read()).state,frozen.state)
  assert(performance.now()-start>=2000)
  await t.ui('#action')
  await t.go(100)
  equal((await t.read()).state.tick,2)
  await t.dispose()
})

for(const ms of [499,500,501])add('hold-'+ms,'L01',61501,async t=>{
  const start=await t.read()
  const down=await t.press(start,book)
  await t.reject(t.request('advance',50),'CT_UNCONFIRMED')
  await t.ack(down)
  await delay(550)
  const held=await t.read()
  equal([held.gesture,held.liftProgress,held.ring,held.dialog],['pending',0,true,false])
  await t.go(ms*3)
  const at=await t.read()
  equal([at.gesture,at.ring],ms===499?['pending',true]:['carry',false])
  if(ms>=500){
    assert(obj(at,book).position[1]<.2)
    await t.go(1950)
    equal((await t.read()).carryHeight,.65)
    // A kinematic command is consumed at the next physics step.
    await t.go(2000)
    assert(Math.abs(obj(await t.read(),book).position[1]-.65)<.001)
  }
  await t.up()
  equal((await t.read()).gesture,'idle')
})

add('jitter','L01',61501,async t=>{
  const s=await t.read()
  const [x,y]=s.draw.screen[book].map(Math.round)
  const threshold=t.touch?8:4
  await t.down([x,y])
  await t.go(1497)
  await t.move([x+threshold,y])
  equal((await t.read()).gesture,'pending')
  await t.move([x+threshold+1,y])
  equal((await t.read()).gesture,'push')
  await t.go(3000)
  equal((await t.read()).gesture,'push')
  await t.up()
  equal((await t.read()).gesture,'idle')
})

add('resize','L01',61501,async t=>{
  const start=await t.read()
  await t.down(start.draw.screen[book])
  await t.go(1497)
  await t.resize()
  await t.go(2600)
  const end=await t.read()
  equal([end.gesture,end.ring],['idle',false])
  assert.notEqual(end.draw.projection.width,start.draw.projection.width)
  await t.up()
  await t.tapTarget(await t.read(),book)
})

add('orbit','L01',61501,async t=>{
  const before=await t.read()
  await t.down([15,220])
  await t.move([85,250])
  await t.up()
  const after=await t.read()
  assert(Math.abs(after.orbit.yaw-before.orbit.yaw)>10)
  assert.notDeepEqual(after.draw.projection,before.draw.projection)
  await assert.rejects(()=>t.press(before,book),/STALE_VIEW/)
  equal((await t.read()).state,after.state)
  await t.zoom()
  const s=await t.read()
  assert(s.orbit.zoom>after.orbit.zoom)
  const point=project(obj(s,book).position,s.draw.projection)
  assert(distance(point,s.draw.screen[book])<.001)
  const hit=await t.down(point)
  equal(hit.hitId,book)
  equal(hit.ray.projection,s.draw.projection)
  await t.up()
})

add('cancel','L01',61501,async t=>{
  await t.down((await t.read()).draw.screen[book])
  await t.go(1400)
  if(t.touch)await t.cancel()
  else await t.blur()
  await t.go(2000)
  const s=await t.read()
  equal([s.gesture,s.ring,s.captured],['idle',false,false])
})

add('rail','L02',61502,async t=>{
  const s=await t.read(),key='shunt-b'
  await t.tapTarget(s,key)
  const begin=await t.read(),[x,y]=begin.draw.screen[key]
  if(t.touch){
    await t.down([x,y])
    await t.move([x+28,y])
    await t.second([x,y+80])
    await t.go(150)
    assert(distance(obj(await t.read(),key).position,obj(begin,key).position)<.001)
    equal((await t.read()).gesture,'idle')
  }
})

add('blank-repeat','L03',42,async t=>{
  const initial=await t.read(),point=initial.draw.screen[left]
  await t.down([6,315])
  await t.up()
  equal((await t.read()).draw.eliminated,0)
  await t.down(point)
  await t.go(1200)
  await t.up()
  equal((await t.read()).draw.eliminated,0)
  const old=await t.down(point)
  equal(old.hitId,null)
  await t.up()
  await t.go(1500)
  equal((await t.read()).draw.eliminated,0)
})

// First turn of the left target per seed, fixed before dispatch. No searching for a hittable frame.
for(const [seed,turn] of [[42,36],[43,20],[44,57]]){
  for(const [label,tick,first] of [['straight',6,right],['before-turn',turn-1,left],['after-turn',turn+1,left]]){
    add(seed+'-'+label,'L03',seed,async t=>{
      await t.go(tick*50)
      const sample=await t.read()
      equal([sample.draw.eliminated,sample.frame.tick],[0,tick])
      await t.tapTarget(sample,first)
      const second=first===left?right:left
      equal((await t.read()).draw.eliminated,1)
      await t.go((tick+10)*50)
      const accelerated=await t.read()
      const top=await t.maxSpeed(second,tick)
      assert(Math.abs(top-5.1)<.001,'missing last-target acceleration '+top)
      await t.tapTarget(accelerated,second)
      const both=await t.read()
      equal([both.draw.eliminated,both.frame.events],[2,0])
      await t.go((tick+11)*50)
      equal((await t.read()).frame.events,1)
      await t.go((tick+32)*50)
      const win=await t.read()
      equal([win.state.finished,win.state.tick,win.dialog],[true,tick+11,true])
    })
  }
}

add('occlusion','L03',42,async t=>{
  // A natural crossing. Hit the rear center and require both intersections in order.
  await t.go(815*50)
  const s=await t.read()
  equal([s.draw.visible[left],s.draw.visible[right]],[false,true])
  const event=await t.down(s.draw.screen[left])
  equal(event.ray.hits.slice(0,2).map(hit=>hit.id),[right,left])
  equal(event.hitId,right)
  await t.up()
  await t.go(816*50)
  const result=await t.read()
  equal([obj(result,left).alive,obj(result,right).alive,result.draw.eliminated],[true,false,1])
})

async function exercise(browser,base,mode,job){
  const touch=mode==='touch',viewport=touch?{width:390,height:844}:{width:1280,height:720}
  const context=await browser.newContext({viewport,isMobile:touch,hasTouch:touch})
  const page=await context.newPage()
  page.setDefaultTimeout(6000)
  const cdp=await page.context().newCDPSession(page)
  const name=mode+'-'+job.id
  const trace={...job,mode,viewport,build,browser:browser.version(),errors:[],samples:[],events:[],commands:[]}
  const result={name,pass:false}
  page.on('pageerror',e=>trace.errors.push(e.message))
  let state,point
  const ready=async old=>{
    await page.waitForFunction(old=>window.ct&&window.ct.state().epoch!==old&&window.observe(-2).ready,old,{timeout:18000})
    state=await page.evaluate(()=>window.ct.state())
    equal([state.seq,state.tick,state.received,state.units],[0,0,0,0])
    equal(await page.evaluate(()=>window.observe(-2).seed),job.seed)
  }
  const read=async()=>{
    const snap=await page.evaluate(()=>{
      const {draws,frames,gesture,input,orbit,paused,carryHeight,liftProgress}=window.observe(-1,-1)
      const pointer=input.at(-1)?.pointerId
      return {state:window.ct.state(),draw:draws.at(-1),frame:frames.at(-1),gesture,orbit,paused,carryHeight,liftProgress,
        captured:pointer!=null&&document.querySelector('canvas').hasPointerCapture(pointer),
        ring:!!document.getElementById('lift-ring'),dialog:!!document.querySelector('dialog[open]'),time:performance.now()}
    })
    trace.samples.push(snap)
    equal(snap.state,state)
    equal([snap.draw.tick,snap.draw.seq,snap.draw.units],[state.tick,state.draw,state.units])
    return snap
  }
  const archive=async label=>{
    const raw=await page.evaluate(()=>JSON.stringify(window.observe()))
    writeFileSync(join(out,name+'-'+label+'.json'),raw,{flag:'wx'})
  }
  const request=(op,units=state.units)=>({op,epoch:state.epoch,seq:state.seq+1,tick:state.tick,received:state.received,units})
  async function issue(command){
    const reply=await page.evaluate(cmd=>{
      const before=window.ct.state()
      try{return {before,after:window.ct.send(cmd)}}
      catch(error){return {before,after:window.ct.state(),error:error.message}}
    },command)
    trace.commands.push({command,...reply})
    equal(reply.before,state)
    return reply
  }
  async function reject(cmd,why){
    const reply=await issue(cmd)
    equal(reply.error,why)
    equal(reply.after,state)
  }
  async function command(op,units=state.units){
    const reply=await issue(request(op,units))
    assert(!reply.error,reply.error)
    equal([reply.after.seq,reply.after.epoch,reply.after.received],[state.seq+1,state.epoch,state.received])
    state=reply.after
  }
  async function go(units){
    // Keep each call bounded even on software WebGL.
    while(state.units<units)await command('advance',Math.min(units,state.units+5000))
  }
  const ui=selector=>touch?page.tap(selector):page.click(selector)
  async function dispose(){
    const cmd=request('dispose')
    const result=await page.evaluate(command=>{
      const retained=window.ct
      const after=retained.send(command)
      try{retained.send({...command,seq:command.seq+1})}
      catch(error){return {after,error:error.message,removed:!window.ct}}
    },cmd)
    trace.commands.push({command:cmd,...result})
    equal(result,{after:{...state,seq:cmd.seq},error:'CT_CLOSED',removed:true})
  }
  const send=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{
    type:'touch'+type,touchPoints:points.map(([x,y],i)=>({id:i+1,x,y}))})
  async function pointer(type,xy=point){
    const sent={type,xy,pre:state,time:performance.now()}
    trace.events.push(sent)
    point=xy
    if(touch)await send(type,['End','Cancel'].includes(type)?[]:[xy])
    else{
      if(type!=='End')await page.mouse.move(...xy)
      if(type==='Start')await page.mouse.down()
      if(type==='End')await page.mouse.up()
    }
    await page.waitForFunction(n=>window.ct.state().received>=n,state.received+1)
    const {post,event}=await page.evaluate(()=>({post:window.ct.state(),event:window.observe(-2).input.at(-1)}))
    sent.event=event
    equal(post,{...state,received:state.received+1})
    equal([event.seq,event.type,event.tick,event.units,event.pointerType],[post.received,
      {Start:'pointerdown',Move:'pointermove',End:'pointerup',Cancel:'pointercancel'}[type],state.tick,state.units,mode])
    state=post
    return event
  }
  async function ack(event){
    await command('barrier')
    const s=await read()
    equal([s.draw.received,s.draw.tick,s.draw.units],[event.seq,event.tick,event.units])
    return event
  }
  async function press(s,id){
    const current=await read()
    if(current.state.epoch!==s.state.epoch||current.state.draw!==s.state.draw||
      JSON.stringify(current.draw.projection)!==JSON.stringify(s.draw.projection))throw Error('STALE_VIEW')
    assert(s.draw.visible[id],id)
    const [x,y]=s.draw.screen[id],offset=touch?4:0
    const event=await pointer('Start',[x+offset,y])
    equal(event.hitId,id)
    equal(event.visible,true)
    equal(event.ray.projection,s.draw.projection)
    equal(f32(event.center),f32([x,y]))
    equal(f32([event.x,event.y]),f32([event.center[0]+offset,event.center[1]]))
    return event
  }
  const down=async xy=>ack(await pointer('Start',xy))
  const up=async()=>ack(await pointer('End'))
  const move=async xy=>ack(await pointer('Move',xy))
  async function tapTarget(s,id){
    const event=await press(s,id)
    await ack(event)
    const released=await up()
    equal([released.pointerId,released.units,released.capturedId],[event.pointerId,event.units,id])
  }
  // Helper fingers are handled by the gesture recognizer. Check the browser event separately.
  async function second(xy){
    await send('Start',[point,xy])
    await page.waitForFunction(()=>window.observe(-2).gesture==='idle')
    await send('Cancel')
    const next=await page.evaluate(()=>window.ct.state())
    equal(next,state)
    await command('barrier')
  }
  async function zoom(){
    if(touch){
      await down([15,215])
      await send('Start',[point,[95,215]])
      await send('Move',[point,[115,215]])
      await page.waitForFunction(()=>window.observe(-2).orbit.zoom>1)
      await send('End')
    }else{
      await page.mouse.wheel(0,-100)
      await page.waitForFunction(()=>window.observe(-2).orbit.zoom>1)
    }
    const next=await page.evaluate(()=>window.ct.state())
    equal({...next,received:state.received},state)
    if(touch)assert(next.received>state.received)
    state=next
    await command('barrier')
  }
  async function restart(){
    const old=state.epoch
    await ui('#reset')
    await ready(old)
  }
  async function resize(){
    await page.setViewportSize({...viewport,width:viewport.width-30})
    await page.waitForFunction(()=>window.observe(-2).gesture==='idle')
    await command('barrier')
  }
  async function blur(){
    // Playwright normally pins focus on every tab. Allow real focus transfer in this fixture.
    await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:false})
    const other=await context.newPage()
    try{
      await other.bringToFront()
      await page.waitForFunction(()=>window.observe(-2).gesture==='idle')
    }finally{await other.close();await page.bringToFront()}
    if(await page.evaluate(()=>window.observe(-2).paused))await ui('#action')
    await page.mouse.up()
    const post=await page.evaluate(()=>window.ct.state())
    equal({...post,received:state.received},state)
    state=post
    await command('barrier')
  }
  const cancel=async()=>ack(await pointer('Cancel'))
  const maxSpeed=async(id,from)=>page.evaluate(([id,from])=>{
    const p=window.observe(from).frames.map(f=>f.objects.find(o=>o.id===id).position)
    return Math.max(...p.slice(1).map((xyz,i)=>60*Math.hypot(...xyz.map((n,j)=>n-p[i][j]))))
  },[id,from])
  try{
    const path='/levels/'+job.level+'/6/level.json'
    const data=JSON.parse(readFileSync('../production'+path,'utf8'))
    data.seed=job.seed
    trace.fixture=data
    await page.route('**'+path,route=>route.fulfill({json:data}))
    await page.goto(base+'/?id='+job.level+'&v=6')
    await ready(null)
    await job.run({touch,read,archive,request,reject,command,go,ui,press,ack,down,up,move,tapTarget,
      second,zoom,restart,resize,blur,cancel,maxSpeed,dispose})
    await archive('raw')
    equal(trace.errors,[])
    result.pass=true
  }catch(error){
    result.error=error.stack
    await archive('failed').catch(e=>trace.errors.push(e.message))
    await page.screenshot({path:join(out,name+'-failed.png')}).catch(e=>trace.errors.push(e.message))
  }finally{
    save(name,{...trace,result})
    await context.close()
  }
  console.log(name,result.pass?'PASS':result.error)
  return result
}

const entries=JSON.parse(readFileSync('../production/levels/L03/6/art.json','utf8')).navigation
const nav={schemaVersion:1,entries,defaultKey:'L01@6'}
const server=preview(build,0,undefined,undefined,nav,'../production/levels')
const modes=['mouse','touch']
const plan=modes.flatMap(mode=>jobs.map(job=>({mode,...job})))
const results=[]
let browser
try{
  await browserReady(server)
  browser=await chromium.launch({channel:'msedge'})
  save('plan',{build,plan,nav,browser:browser.version()})
  const base='http://127.0.0.1:'+server.address().port
  for(const mode of modes)for(const job of jobs)results.push(await exercise(browser,base,mode,job))
}finally{
  save('summary',{build,expected:plan.length,passed:results.filter(r=>r.pass).length,results})
  await browser?.close()
  server.close()
}
assert.equal(results.filter(r=>r.pass).length,plan.length)
