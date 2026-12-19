// Reproduce the cup-first drag with native input. Only read the observation build.
import {chromium} from 'playwright'
import {once} from 'node:events'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {preview} from './serve.mjs'

const dir='evidence/desk-drag-'+Date.now()
const phase2=!process.argv.includes('--legacy')
mkdirSync(dir,{recursive:true})
console.log(dir)
const server=preview('dist-test')
await once(server,'listening')
const browser=await chromium.launch({channel:'msedge'})
try{
 for(const touch of [false,true]){
  const viewport=touch?{width:390,height:844}:{width:1280,height:720}
  const page=await browser.newPage({viewport,isMobile:touch,hasTouch:touch})
  const cdp=await page.context().newCDPSession(page)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const read=()=>page.evaluate(()=>{
    const {screen,frames,width}=window.observe()
    const objects=frames.at(-1).objects
    return {screen,width,objects:Object.fromEntries(objects.map(o=>[o.id,o]))}
  })
  let x,y
  async function dispatch(type,px=x,py=y){
    x=px;y=py
    if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:type==='End'?[]:[{x,y}]})
    else if(type==='End')await page.mouse.up()
    else{
      await page.mouse.move(x,y)
      if(type==='Start')await page.mouse.down()
    }
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))
  }
  const mode=touch?'touch':'mouse'
  for(const id of ['pen-gold','pen-plum']){
    await page.goto('http://127.0.0.1:'+server.address().port+'/?id=L01&v='+(phase2?3:2))
    await page.waitForSelector('canvas[data-ready]',{timeout:10000})
    const {screen,width}=await read()
    const [mx,my]=screen.mug
    await dispatch('Start',mx,my)
    if(phase2)await page.waitForTimeout(760)
    for(let i=1;i<=16;i++) await dispatch('Move',mx+5.55*width*i/16,my-(2.35*12+(phase2?6.3:0))*width/Math.sqrt(244)*i/16)
    await dispatch('End')
    const ready=await read()
    assert(ready.objects.mug.locked)
    const [cx,cy]=ready.screen[id]
    const offset=id==='pen-plum'?width*.24:0
    const track=[]
    async function sample(phase){
      const {screen,objects}=await read()
      assert(objects[id].dragging)
      assert.deepEqual(objects.mug.position,ready.objects.mug.position)
      track.push({phase,x,y,center:screen[id],position:objects[id].position})
    }
    await dispatch('Start',cx+offset,cy-offset*.13)
    if(phase2)await page.waitForTimeout(760)
    await sample('grab')
    const end=ready.screen.mug[1]-.5*width
    const sy=y
    for(let i=1;i<=18;i++){
      await dispatch('Move',x,sy+(end-sy)*i/18)
      await sample('forward')
    }
    for(let i=0;i<24;i++){
      await dispatch('Move',x-width*.1,y)
      await sample('left')
    }
    for(let i=0;i<21;i++){
      await dispatch('Move',x,y+width*.1)
      await sample('back')
    }
    const gap=Math.hypot(track[0].center[0]-cx,track[0].center[1]-cy)
    const slide=(track[18].center[0]-track[26].center[0])/width
    const jump=Math.max(...track.slice(19).map(({center:[a,b]},i)=>
      Math.hypot(track[18+i].center[0]-a,track[18+i].center[1]-b)/width))
    console.log(mode,id,{gap,slide,jump})
    writeFileSync(dir+'/'+mode+'-'+id+'.json',JSON.stringify({width,gap,slide,jump,track}))
    assert(gap<1,'pickup must preserve the pressed point')
    assert(slide>.45,'slide left while the pointer is still past the mug')
    assert(jump<.19,'no catch-up jump on clearing or reversing')
    // Stay captured. Go around the left side of the locked cup, then insert.
    const targetY=viewport.height/2+(-1.37*12-(1.01-.4)*10)*width/Math.sqrt(244)-offset*.13
    const targetX=viewport.width/2+(id==='pen-plum'?3:2.5)*width+offset
    const lastX=x,lastY=y
    for(let i=1;i<=14;i++)await dispatch('Move',lastX,lastY+(targetY-lastY)*i/14)
    for(let i=1;i<=14;i++)await dispatch('Move',lastX+(targetX-lastX)*i/14,targetY)
    await dispatch('End')
    const finish=await read()
    assert(finish.objects[id].locked&&finish.objects.mug.locked,'detour did not finish')
    writeFileSync(dir+'/'+mode+'-'+id+'-finish.json',JSON.stringify(finish.objects))
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
}finally{await browser.close();server.close()}
