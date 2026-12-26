// Repeated remounts, real layout changes, pointer cancellation and CSS hiding.
// No points, times or wins are injected into the simulation.
import {resolve,join} from 'node:path'
import {run,store} from './browser.mjs'
import assert from 'node:assert/strict'
import {controls,state} from './actions.mjs'

const [file,output]=process.argv.slice(2)
async function counts(cdp){
  const sizes={}
  for(const expression of ['window','document','document.querySelector("canvas")','document.querySelector("nav")']){
    const {result}=await cdp.send('Runtime.evaluate',{expression})
    const {listeners}=await cdp.send('DOMDebugger.getEventListeners',{objectId:result.objectId})
    await cdp.send('Runtime.releaseObject',{objectId:result.objectId})
    sizes[expression]=listeners.map(x=>x.type).sort()
  }
  return sizes
}

await run(output,async({open,dir,info})=>{
  const {page,errors}=await open({id:'L01',code:'C',width:1280,height:720,file:resolve(file)})
  const inputs=[]
  const cdp=await page.context().newCDPSession(page)
  const {reset,event,button}=await controls(page,false,inputs)
  try{
    const size=async(width,height)=>{
      await page.setViewportSize({width,height})
      await page.waitForFunction(()=>window.observe(-2).viewReady)
      await page.waitForTimeout(120)
      return state(page)
    }
    await page.waitForTimeout(380)
    const first=await state(page)
    await event('down',first.screen['book-blue'])
    await page.waitForTimeout(740)
    assert.equal((await state(page)).gesture,'carry')
    const resized=await size(1000,720)
    assert(!resized.grab&&resized.gesture==='idle')
    await event('up')
    assert(resized.projection.width!==first.projection.width)
    const old=await size(1280,720)
    assert.deepEqual(old.projection,first.projection)
    info.resized={first,resized,old}
    for(const key of ['width','height']){
      const result=await page.evaluate(async key=>{
        const canvas=document.querySelector('canvas')
        const {tick,screen,raw}=window.observe(-2)
        const [clientX,clientY]=screen['book-red']
        canvas.style[key]='0px'
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        const hidden=window.observe(-3,-1)
        await new Promise(resolve=>setTimeout(resolve,280))
        const lastHidden=window.observe(-3,-1)
        canvas.style[key]=''
        canvas.getBoundingClientRect()
        // Synchronous stale-layout fault, followed by a trusted press after repaint.
        canvas.dispatchEvent(new PointerEvent('pointerdown',{pointerId:214,clientX,clientY,button:0,
          buttons:1,pointerType:'mouse',isPrimary:true,bubbles:true}))
        const instant=window.observe(-2)
        const stale=window.observe(-3,-1)
        return {tick,raw,hidden,lastHidden,stale,received:instant.raw.received,gesture:instant.gesture,ready:instant.viewReady}
      },key)
      info[key]=result
      assert.equal(result.lastHidden.rendered,result.hidden.rendered)
      assert.equal(result.lastHidden.tick,result.hidden.tick)
      assert.equal(result.gesture,'idle')
      assert.equal(result.ready,false)
      assert.equal(result.received,result.raw.received)
      assert.deepEqual(result.stale.screen,{})
      await page.waitForFunction(()=>window.observe(-2).viewReady)
      const restored=await state(page)
      await event('down',restored.screen['book-red'])
      assert.equal((await state(page)).last.hitId,'book-red')
      await event('up')
      await reset()
    }
    const seen={}
    for(let i=0;i<21;i++){
      const id='L0'+(i%3+1)
      if(i)await button('nav a:nth-child('+(i%3+1)+')')
      await page.waitForFunction(id=>document.body.dataset.level===id&&document.querySelector('canvas[data-ready]'),id)
      const old=await state(page)
      const landscape=await size(844,390)
      const portrait=await size(390,844)
      const back=await size(1280,720)
      assert.deepEqual(old.projection,back.projection)
      for(const s of [old,landscape,portrait,back])assert(s.viewReady&&s.projection.width>0&&s.projection.height>0)
      await button('[data-lens="B"]')
      await button('[data-lens="A"]')
      await button('[data-lens="C"]')
      await reset()
      const fresh=await state(page)
      assert.notEqual(fresh.readyAt,old.readyAt)
      assert.equal(fresh.raw,id)
      assert.deepEqual(fresh.orbit,old.orbit)
      const snapshot={id,resources:fresh.resources,handlers:await counts(cdp)}
      info.cases.push({i,...snapshot})
      if(seen[id])assert.deepEqual(snapshot,seen[id])
      else seen[id]=snapshot
      if(i%3===2)console.log('cycles',i+1)
    }
    await page.screenshot({path:join(dir,'after.png')})
    assert.deepEqual(errors,[])
  }finally{
    store(dir,'inputs.json',inputs)
    await page.close()
  }
})
