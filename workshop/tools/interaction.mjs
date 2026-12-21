// Run the public experiment and authored revisions using browser input only.
import {chromium} from 'playwright'
import {preview,browserReady} from './serve.mjs'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const out='evidence/interaction-'+Date.now()
const phase2=!process.argv.includes('--legacy')
const vertical=phase2&&!process.argv.includes('--phase2')
mkdirSync(out,{recursive:true})
console.log(out)
const server=preview('dist-test')
await browserReady(server)
const browser=await chromium.launch({channel:'msedge'})
try{
 for(const touch of [false,true]){
  const mode=touch?'touch':'mouse',viewport=touch?{width:390,height:844}:{width:1280,height:720}
  const page=await browser.newPage({viewport,isMobile:touch,hasTouch:touch})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const cdp=await page.context().newCDPSession(page)
  const wait=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))
  const read=()=>page.evaluate(()=>{
    const {screen,orbit,grab,guide,supports,projection,frames,audioEvents,detail,tick,gesture,liftProgress,carryHeight}=window.observe()
    const last=frames.at(-1),objects=Object.fromEntries(last.objects.map(o=>[o.id,o]))
    return {screen,orbit,grab,guide,supports,projection,objects,detail,tick,audioEvents,gesture,liftProgress,carryHeight,contacts:last.contacts,elapsed:last.elapsed,
      impacts:frames.flatMap(f=>f.impacts),pushes:frames.flatMap(f=>f.pushes),events:frames.filter(f=>f.events).map(f=>f.tick)}
  })
  const series=[]
  async function sample(label){
    await wait()
    const s=await read()
    series.push({label,...s})
    writeFileSync(out+'/'+mode+'.json',JSON.stringify(series))
    return s
  }
  async function load(id='interaction',v=vertical?3:phase2?2:1){
    await page.goto('http://127.0.0.1:'+server.address().port+'/?id='+id+'&v='+v)
    await page.waitForSelector('canvas[data-ready],dialog[open]',{timeout:12000})
    assert.equal(await page.locator('dialog[open]').count(),0,await page.innerText('body'))
    return sample(id)
  }
  let x,y
  async function send(type,a=x,b=y){
    x=a;y=b
    if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:type==='End'?[]:[{x,y}]})
    else if(type==='End')await page.mouse.up()
    else{
      await page.mouse.move(x,y)
      if(type==='Start')await page.mouse.down()
    }
  }
  const tap=selector=>touch?page.tap(selector):page.click(selector)
  const project=({projection:{matrix:m,width,height,left=0,top=0}},[a,b,c])=>{
    const r=i=>a*m[i]+b*m[i+4]+c*m[i+8]+m[i+12]
    return [left+width*(1+r(0)/r(3))/2,top+height*(1-r(1)/r(3))/2]
  }
  async function move([a,b],steps=24){
    const u=x,v=y
    for(let i=1;i<=steps;i++){
      await send('Move',u+(a-u)*i/steps,v+(b-v)*i/steps)
      await page.waitForTimeout(16)
    }
  }
  async function grab(id){
    const before=await read(),[a,b]=before.screen[id]
    await send('Start',a,b)
    if(phase2){
      await page.waitForTimeout(120)
      const pending=await read()
      assert.equal(pending.gesture,'pending')
      assert(pending.liftProgress>0&&pending.liftProgress<1)
      assert(await page.isVisible('#lift-ring'))
      if(!series.some(s=>s.label==='rotated-grab'))await page.screenshot({path:out+'/'+mode+'-pending.png'})
      await page.waitForTimeout(620)
      assert.equal(await page.locator('#lift-ring').count(),0)
    }
    const s=await sample('grab-'+id)
    assert.equal(s.grab?.id,id)
    const anchor=vertical?s.guide.pointer:s.grab.screen
    assert(Math.hypot(anchor[0]-a,anchor[1]-b)<2,'anchor '+id)
    if(vertical){
      const [u,,v]=before.objects[id].position
      const [i,,k]=s.objects[id].position
      assert(Math.hypot(i-u,k-v)<.01,'vertical '+id)
    }
  }
  const initial=await load()
  await page.screenshot({path:out+'/'+mode+'.png'})
  await send('Start',20,viewport.height*.3)
  await send('Move',22,y+1)
  assert.equal((await read()).orbit.yaw,0)
  await move([188,viewport.height*.54],10)
  await send('End')
  const rotated=await sample('rotate')
  assert(rotated.orbit.yaw<-35&&rotated.orbit.pitch>60)
  assert(Object.values(rotated.objects).every(o=>!o.dragging))
  async function pinch(from,to){
    const two=(type,d)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:d?[{x:15,y:210,id:1},{x:15+d,y:210,id:2}]:[]})
    await two('touchStart',from);await two('touchMove',to);await two('touchEnd',0)
  }
  if(touch)await pinch(70,110)
  else await page.mouse.wheel(0,-240)
  const zoomed=await sample('zoom')
  assert(zoomed.orbit.zoom>1)
  await grab('cube-1')
  await send('Move',x+7,y-4)
  const held=await sample('rotated-grab')
  assert.deepEqual(held.orbit,zoomed.orbit)
  const pointer=vertical?held.guide.pointer:held.grab.screen
  assert(Math.hypot(pointer[0]-x,pointer[1]-y)<2)
  if(phase2){
    if(touch){
      const points=(v)=>[{x,y,id:0},{x:80,y:v,id:1}]
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(360)})
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(320)})
    }else await page.mouse.wheel(0,-200)
    const adjusted=await sample('height')
    assert(adjusted.carryHeight>held.carryHeight)
    if(vertical)for(const i of [0,2])assert(Math.abs(held.objects['cube-1'].position[i]-adjusted.objects['cube-1'].position[i])<.01)
    assert.deepEqual(adjusted.orbit,zoomed.orbit)
  }
  await send('End')
  assert.equal(await page.locator('#view-reset').count(),0)
  await tap('#reset')
  await page.waitForSelector('canvas[data-ready]')
  assert.deepEqual((await sample('restart-camera')).orbit,initial.orbit)
  await tap('#sound')
  if(phase2)await send('Start',...(await read()).screen.slider)
  else await grab('slider')
  await move(project(initial,[-2.25,.275,-1.74]),36)
  if(phase2){
    assert.equal((await read()).gesture,'push')
    assert.equal(await page.locator('#lift-ring').count(),0)
  }
  await send('End')
  const pushed=await sample('push')
  assert(pushed.pushes.some(p=>p.to===(phase2?'slider':'ball'))&&pushed.objects.ball.position[0]<-2.36)
  assert(pushed.audioEvents.some(e=>e.played&&[e.from,e.to].includes('ball')))
  await tap('#sound')
  await tap('#reset')
  await page.waitForSelector('canvas[data-ready]')
  await tap('button:text("显示碰撞")')
  for(const [id,n] of [['cube-0',1],['cube-2',2]]){
    await grab(id)
    await move(vertical?initial.screen['cube-1']:project(initial,[0,phase2?2.235:(n+.5)*.86+.085,.08]),36)
    if(phase2)await page.waitForTimeout(160)
    const end=await sample('hover-'+id)
    if(vertical)assert.equal(end.guide.landing.id,n===1?'cube-1':'cube-0')
    console.log(mode,id,end.objects[id].position,end.supports[id])
    await page.screenshot({path:out+'/'+mode+'-'+id+'.png'})
    await send('End')
    await page.waitForTimeout(n===2?1650:550)
    const placed=await sample('drop-'+id)
    assert(Math.abs(placed.objects[id].position[1]-(n+.5)*.86)<.025)
    assert(placed.audioEvents.every(e=>!e.played))
    assert(placed.impacts.some(e=>e.kind==='contact'&&(e.from===id||e.to===id)))
    if(n===2)assert.equal(placed.events.length,1)
  }
  if(!touch){
    await tap('#action')
    await page.waitForSelector('canvas[data-ready]')
    await send('Start',30,360)
    await move([30,180],6)
    await send('End')
    const low=await sample('min-pitch')
    assert.equal(low.orbit.pitch,30)
    for(const [id,n] of [['cube-0',1],['cube-2',2]]){
      await grab(id)
      await move(vertical?low.screen['cube-1']:project(low,[0,phase2?2.235:(n+.5)*.86+.085,.08]),36)
      if(phase2)await page.waitForTimeout(160)
      await send('End')
      await page.waitForTimeout(n===1?550:1650)
    }
    const result=await sample('low-stack')
    assert.equal(result.events.length,1,'stack at minimum pitch')
  }
  await load('L01',vertical?4:phase2?3:2)
  // Initial rolling is measurable even without a tap. Establish the baseline
  // after five consecutive quiet physics steps, keeping the original 1 mm limit.
  await page.waitForFunction(()=>{
    const {tick}=window.observe(-1)
    if(tick<5)return false
    const frames=window.observe(tick-4).frames
    return frames.length===5&&frames.every(f=>{
      const pen=f.objects.find(o=>o.id==='pen-gold')
      return pen&&Math.hypot(...pen.velocity)<.001&&!pen.dragging
    })
  },null,{timeout:5000})
  const desk=await sample('resting-pencil')
  if(phase2)await send('Start',...desk.screen['pen-gold'])
  else await grab('pen-gold')
  await send('End')
  const tapResult=await sample('tap-pencil')
  if(phase2){
    const last=await page.evaluate(()=>window.observe(-1).input.filter(e=>e.type==='pointerdown').at(-1))
    assert.equal(last?.hitId,'pen-gold')
    assert.equal(tapResult.gesture,'idle')
    assert.equal(tapResult.pushes.length,0)
  }
  assert(Math.abs(tapResult.objects['pen-gold'].position[2]-desk.objects['pen-gold'].position[2])<.001)
  await grab('book-red')
  const [u,,v]=desk.objects['book-green'].position
  await move(vertical?desk.screen['book-green']:project(desk,[u,phase2?.65:.61,v]),36)
  await send('End')
  await page.waitForTimeout(700)
  const stacked=await sample('books')
  assert(Math.abs(stacked.objects['book-red'].position[1]-.33)<.02)
  assert(!stacked.objects['book-red'].locked)
  // Complete the real rail puzzle from an oblique view. A wide window has
  // room for the train; the zoomed phone must expand the frame during exit.
  if(vertical){
    await load('L02',6)
    await send('Start',20,viewport.height*.32)
    await move([96,viewport.height*.32+28],6)
    await send('End')
    if(touch)await pinch(100,117)
    else await page.mouse.wheel(0,-100)
    const before=await sample('rail-camera')
    assert(before.orbit.yaw<-15&&before.orbit.pitch>68&&before.orbit.zoom>1.1)
    const solution=JSON.parse(readFileSync('../production/levels/L02/6/solution.json','utf8'))
    for(const action of solution.steps){
      if(action.type==='down')await send('Start',...(await read()).screen[action.target])
      if(action.type==='move')await move(project(before,action.world),18)
      if(action.type==='up')await send('End')
      if(action.type==='wait'&&action!==solution.steps.at(-1))await page.waitForTimeout(action.durationMs)
    }
    await page.waitForFunction(()=>window.observe(-2).presentation.active,null,{timeout:5000})
    const during=await sample('rail-moving')
    await page.waitForSelector('dialog[open]',{timeout:8000})
    assert.match(await page.locator('dialog').innerText(),/挑战成功/)
    const after=await sample('rail-end')
    for(const {orbit,events} of [during,after]){
      assert.equal(orbit.yaw,before.orbit.yaw)
      assert.equal(orbit.pitch,before.orbit.pitch)
      assert.equal(events.length,1)
    }
    assert(after.orbit.zoom<=during.orbit.zoom&&during.orbit.zoom<=before.orbit.zoom)
    if(touch)assert(after.orbit.zoom<before.orbit.zoom)
    else assert.equal(after.orbit.zoom,before.orbit.zoom)
    const last=await page.evaluate(()=>window.observe(-1).presentation.history.at(-1))
    assert(last.pageShown&&last.bounds.min[0]>3.4)
    console.log(mode,'rail',before.orbit,after.orbit)
  }
  assert.deepEqual(errors,[])
  console.log(mode,'OK')
  await page.close()
 }
}finally{await browser.close();server.close()}
