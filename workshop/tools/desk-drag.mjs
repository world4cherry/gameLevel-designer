// Reproduce the cup-first drag with native input. Only read the observation build.
import {chromium} from 'playwright'
import {once} from 'node:events'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {preview} from './serve.mjs'

const dir='evidence/desk-drag-'+Date.now()
const phase2=!process.argv.includes('--legacy')
const vertical=phase2&&!process.argv.includes('--phase2')
const highCarry=process.argv.includes('--v6')
assert(!highCarry||vertical,'--v6 requires the vertical lift path')
const revision=highCarry?6:vertical?4:phase2?3:2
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
    const {screen,frames,width,guide,projection}=window.observe()
    const objects=frames.at(-1).objects
    return {screen,width,guide,projection,objects:Object.fromEntries(objects.map(o=>[o.id,o]))}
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
    await page.goto('http://127.0.0.1:'+server.address().port+'/?id=L01&v='+revision)
    await page.waitForSelector('canvas[data-ready]',{timeout:10000})
    const {screen,width,projection}=await read()
    const project=(x,y,z)=>{
      const {matrix:m,top=0,left=0,width:w,height:h}=projection
      const r=i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]
      return [left+w*(1+r(0)/r(3))/2,top+h*(1-r(1)/r(3))/2]
    }
    const [mx,my]=screen.mug
    await dispatch('Start',mx,my)
    if(phase2)await page.waitForTimeout(760)
    const [tx,ty]=project(2.7,vertical?.47:phase2?1.1:.47,.35)
    for(let i=1;i<=16;i++) await dispatch('Move',mx+(tx-mx)*i/16,my+(ty-my)*i/16)
    await dispatch('End')
    const ready=await read()
    assert(ready.objects.mug.locked)
    const [cx,cy]=ready.screen[id]
    const offset=id==='pen-plum'?width*.24:0
    const track=[]
    async function sample(phase){
      const {screen,objects,guide}=await read()
      assert(objects[id].dragging)
      assert.deepEqual(objects.mug.position,ready.objects.mug.position)
      track.push({phase,x,y,center:screen[id],position:objects[id].position,pointer:guide?.pointer,state:guide?.state})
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
    const gap=vertical?Math.hypot(track[0].pointer[0]-track[0].x,track[0].pointer[1]-track[0].y):
      Math.hypot(track[0].center[0]-cx,track[0].center[1]-cy)
    const slide=(track[18].center[0]-track[26].center[0])/width
    const jump=Math.max(...track.slice(19).map(({center:[a,b]},i)=>
      Math.hypot(track[18+i].center[0]-a,track[18+i].center[1]-b)/width))
    console.log(mode,id,{revision,gap,slide,jump})
    writeFileSync(dir+'/'+mode+'-'+id+'.json',JSON.stringify({revision,width,gap,slide,jump,track}))
    if(vertical){
      for(const i of [0,2])assert(Math.abs(track[0].position[i]-ready.objects[id].position[i])<.01)
      if(highCarry){
        // Revision 6 lifts above the mug to enter the holder from the top.
        // Keep the lower, blocked trajectory as a separate revision 4 check.
        const [mx,my,mz]=ready.objects.mug.position
        const over=track.filter(({position:[x,,z]})=>Math.hypot(x-mx,z-mz)<.4)
        assert(over.length>0,'path missed the mug')
        assert(over.every(s=>s.state==='clear'&&s.position[1]-.11>my+.47),'pen clipped the mug')
        assert(track[18].position[2]<mz-.55,'pen stopped before clearing the mug')
      }else assert(track.some(s=>s.state==='blocked'),'pen did not hit cup')
    }
    assert(gap<1,'pickup must preserve the pressed point')
    assert(slide>.45,'slide left while the pointer is still past the mug')
    assert(jump<.19,'no catch-up jump on clearing or reversing')
    // Stay captured. Go around the left side of the locked cup, then insert.
    const [px,py]=project(id==='pen-plum'?3:2.5,vertical?.11:1.01,-1.37)
    const targetY=py-offset*.13,targetX=px+offset
    const lastX=x,lastY=y
    for(let i=1;i<=14;i++)await dispatch('Move',lastX,lastY+(targetY-lastY)*i/14)
    for(let i=1;i<=14;i++)await dispatch('Move',lastX+(targetX-lastX)*i/14,targetY)
    await dispatch('End')
    const finish=await read()
    writeFileSync(dir+'/'+mode+'-'+id+'-finish.json',JSON.stringify(finish.objects))
    assert(finish.objects[id].locked&&finish.objects.mug.locked,'detour did not finish')
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
}finally{await browser.close();server.close()}
